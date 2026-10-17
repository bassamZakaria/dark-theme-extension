import { ColorRole, EngineState, PageEvent } from '../shared/enums';
import type { Tuning } from '../shared/settings';
import { formatRgb, type Rgba } from './color';
import { isPageDark } from './detect';
import { RuleGenerator } from './generator';
import { INLINE_ATTRIBUTES, InlineStyler } from './inline';
import { BLACK, WHITE, mapColor } from './palette';
import { createCanvasResolver } from './resolver';
import { RootStyler } from './root-styler';
import { createFrameScheduler } from './schedule';
import { stripFragment } from '../shared/network';
import type { TransformContext } from './transform';

export type EngineOptions = {
  tuning: Tuning;
  force: boolean;
  isTopFrame: boolean;
  failedLinks: WeakSet<HTMLLinkElement>;
  policyBlocked: ReadonlySet<string>;
  fetchCss: (href: string) => Promise<string | null>;
  onStateChange: (state: EngineState) => void;
};

const FALLBACK_TIMEOUT_MS = 3000;
const MAX_CONCURRENT_FETCHES = 4;
const POLICY_SETTLE_MS = 50;
const MAX_FETCHES_PER_FRAME = 100;
const SELECTION: Rgba = { r: 59, g: 94, b: 145, a: 1 };
const SHEET_SELECTOR = 'style,link[rel~="stylesheet" i]';
const SHEET_ATTRIBUTES = new Set(['media', 'disabled', 'rel', 'href']);
const OBSERVER_OPTIONS: MutationObserverInit = {
  childList: true,
  subtree: true,
  characterData: true,
  attributes: true,
  attributeFilter: [...INLINE_ATTRIBUTES, ...SHEET_ATTRIBUTES],
};

const isSheetNode = (node: Node): boolean =>
  node instanceof HTMLStyleElement || (node instanceof HTMLLinkElement && /stylesheet/i.test(node.rel));

type ExternalEntry = CSSStyleSheet | 'pending' | 'failed';

export class DarkEngine {
  private state = EngineState.Active;
  private tuning: Tuning;
  private force: boolean;
  private ctx: TransformContext;
  private generator: RuleGenerator;
  private inline: InlineStyler;
  private resolve = createCanvasResolver();
  private roots = new Map<Document | ShadowRoot, RootStyler>();
  private observers = new Map<Document | ShadowRoot, MutationObserver>();
  private external = new Map<string, ExternalEntry>();
  private pendingFetches = 0;
  private activeFetches = 0;
  private startedFetches = 0;
  private fetchQueue: string[] = [];
  private nodesRemoved = false;
  private baseSheet = new CSSStyleSheet();
  private fallbackSheet = new CSSStyleSheet();
  private fallbackActive = true;
  private dirtyTrees = new Set<ParentNode>();
  private dirtyElements = new Set<Element>();
  private listeners = new AbortController();
  private scheduleFlush = createFrameScheduler(() => this.flush());
  private fallbackTimer = 0;

  constructor(private options: EngineOptions) {
    this.tuning = options.tuning;
    this.force = options.force;
    this.ctx = this.createContext();
    this.generator = this.createGenerator();
    this.inline = new InlineStyler(this.ctx);
    this.writeBaseSheets();
    this.addRoot(document, [this.baseSheet, this.fallbackSheet]);
    this.dirtyTrees.add(document);
    this.listen();
    this.flush();
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', () => this.onReady(), { once: true, signal: this.listeners.signal });
    } else {
      queueMicrotask(() => this.onReady());
    }
    this.fallbackTimer = window.setTimeout(() => this.removeFallback(), FALLBACK_TIMEOUT_MS);
  }

  get currentState(): EngineState {
    return this.state;
  }

  update(tuning: Tuning, force: boolean): void {
    const forceChanged = force !== this.force;
    this.force = force;
    if (forceChanged && force && this.state === EngineState.StandingBy) {
      this.setState(EngineState.Active);
      this.tuning = tuning;
      this.rebuild();
      return;
    }
    if (forceChanged && !force && this.state === EngineState.Active) {
      this.tuning = tuning;
      this.rebuild();
      this.detectAndApply();
      return;
    }
    if (tuning.brightness === this.tuning.brightness && tuning.contrast === this.tuning.contrast && tuning.warmth === this.tuning.warmth) return;
    this.tuning = tuning;
    if (this.state === EngineState.Active) this.rebuild();
  }

  stop(): void {
    this.listeners.abort();
    clearTimeout(this.fallbackTimer);
    for (const observer of this.observers.values()) observer.disconnect();
    this.observers.clear();
    this.detachAll();
    this.roots.clear();
    this.setState(EngineState.Inactive);
  }

  private setState(state: EngineState): void {
    if (state === this.state) return;
    this.state = state;
    this.options.onStateChange(state);
  }

  private createContext(): TransformContext {
    const cache = new Map<string, Rgba>();
    const tuning = this.tuning;
    return {
      resolve: this.resolve,
      map: (color, role) => {
        const key = `${role}|${color.r}|${color.g}|${color.b}|${color.a}`;
        let mapped = cache.get(key);
        if (!mapped) {
          mapped = mapColor(color, role, tuning);
          cache.set(key, mapped);
        }
        return mapped;
      },
    };
  }

  private createGenerator(): RuleGenerator {
    return new RuleGenerator(this.ctx, (sheet) => this.loadExternal(sheet));
  }

  private writeBaseSheets(): void {
    const background = formatRgb(mapColor(WHITE, ColorRole.Background, this.tuning));
    const text = formatRgb(mapColor(BLACK, ColorRole.Text, this.tuning));
    const selection = formatRgb(mapColor(SELECTION, ColorRole.Text, this.tuning));
    const rootBackground = this.options.isTopFrame ? `background-color:${background};` : '';
    this.baseSheet.replaceSync(
      `:root{color-scheme:dark}:where(html){${rootBackground}color:${text}}::selection{background-color:${selection};color:#fff}`,
    );
    this.fallbackSheet.replaceSync(
      this.fallbackActive && this.options.isTopFrame
        ? `html,body{background-color:${background}!important;color:${text}!important}`
        : '',
    );
  }

  private removeFallback(): void {
    if (!this.fallbackActive) return;
    this.fallbackActive = false;
    this.fallbackSheet.replaceSync('');
  }

  private rebuild(): void {
    this.ctx = this.createContext();
    this.generator = this.createGenerator();
    this.writeBaseSheets();
    this.inline.setContext(this.ctx);
    for (const styler of this.roots.values()) styler.reset();
    this.dirtyTrees.add(document);
    this.flush();
  }

  private addRoot(root: Document | ShadowRoot, extraSheets: CSSStyleSheet[] = []): void {
    if (this.roots.has(root)) return;
    const styler = new RootStyler(root, extraSheets);
    this.roots.set(root, styler);
    const observer = new MutationObserver((records) => this.onMutations(root, records));
    observer.observe(root, OBSERVER_OPTIONS);
    this.observers.set(root, observer);
    root.addEventListener('load', (event) => this.onSheetLoad(root, event), { capture: true, signal: this.listeners.signal });
    root.addEventListener(
      'error',
      (event) => {
        if (event.target instanceof HTMLLinkElement) this.options.failedLinks.add(event.target);
      },
      { capture: true, signal: this.listeners.signal },
    );
    if (root !== document) this.dirtyTrees.add(root);
    this.scheduleFlush();
  }

  private listen(): void {
    const { signal } = this.listeners;
    document.addEventListener(PageEvent.SheetChanged, () => this.markAllSheetsDirty(), { signal });
    document.addEventListener(PageEvent.ShadowAttached, (event) => this.onShadowAttached(event), { capture: true, signal });
    window.addEventListener('load', () => this.detectAndApply(), { once: true, signal });
  }

  private onSheetLoad(root: Document | ShadowRoot, event: Event): void {
    if (!isSheetNode(event.target as Node)) return;
    const styler = this.roots.get(root);
    if (styler) styler.dirty = true;
    this.scheduleFlush();
  }

  private onShadowAttached(event: Event): void {
    const host = event.composedPath()[0];
    if (!(host instanceof Element)) return;
    queueMicrotask(() => {
      const shadow = chrome.dom.openOrClosedShadowRoot(host as HTMLElement);
      if (shadow) this.addRoot(shadow);
    });
  }

  private markAllSheetsDirty(): void {
    for (const styler of this.roots.values()) styler.dirty = true;
    this.scheduleFlush();
  }

  private onMutations(root: Document | ShadowRoot, records: MutationRecord[]): void {
    const styler = this.roots.get(root);
    let sheetsChanged = false;
    for (const record of records) {
      if (record.type === 'childList') {
        for (const node of record.addedNodes) {
          if (!(node instanceof Element)) continue;
          if (isSheetNode(node) || node.querySelector(SHEET_SELECTOR)) sheetsChanged = true;
          this.dirtyTrees.add(node);
        }
        for (const node of record.removedNodes) {
          if (!(node instanceof Element)) continue;
          this.nodesRemoved = true;
          if (isSheetNode(node) || node.querySelector(SHEET_SELECTOR)) sheetsChanged = true;
        }
      } else if (record.type === 'characterData') {
        if (record.target.parentNode instanceof HTMLStyleElement) sheetsChanged = true;
      } else if (record.target instanceof Element) {
        if (isSheetNode(record.target) && SHEET_ATTRIBUTES.has(record.attributeName ?? '')) sheetsChanged = true;
        else this.dirtyElements.add(record.target);
      }
    }
    if (sheetsChanged && styler) styler.dirty = true;
    if (sheetsChanged || this.dirtyTrees.size || this.dirtyElements.size) this.scheduleFlush();
  }

  private isFetchableSource(sheet: CSSStyleSheet): boolean {
    const owner = sheet.ownerNode;
    if (sheet.parentStyleSheet || !(owner instanceof HTMLLinkElement) || this.options.failedLinks.has(owner)) return false;
    return !this.isPolicyBlocked(sheet.href ?? '');
  }

  private isPolicyBlocked(rawHref: string): boolean {
    const href = stripFragment(rawHref);
    if (!href) return true;
    const blocked = this.options.policyBlocked;
    return blocked.has(href) || blocked.has(`${new URL(href).origin}/`);
  }

  private loadExternal(sheet: CSSStyleSheet): CSSStyleSheet | null {
    const href = stripFragment(sheet.href ?? '');
    if (!href) return null;
    const entry = this.external.get(href);
    if (entry instanceof CSSStyleSheet) return entry;
    if (entry || !this.isFetchableSource(sheet) || this.startedFetches >= MAX_FETCHES_PER_FRAME) return null;
    this.external.set(href, 'pending');
    this.startedFetches++;
    this.pendingFetches++;
    this.fetchQueue.push(href);
    this.drainFetchQueue();
    return null;
  }

  private drainFetchQueue(): void {
    while (this.activeFetches < MAX_CONCURRENT_FETCHES && this.fetchQueue.length) {
      const href = this.fetchQueue.shift();
      if (href) void this.fetchExternal(href);
    }
  }

  private async fetchExternal(href: string): Promise<void> {
    this.activeFetches++;
    try {
      await new Promise((resolve) => window.setTimeout(resolve, POLICY_SETTLE_MS));
      if (this.isPolicyBlocked(href)) {
        this.external.set(href, 'failed');
        return;
      }
      const text = await this.options.fetchCss(href);
      if (text === null) {
        this.external.set(href, 'failed');
        return;
      }
      const sheet = new CSSStyleSheet({ baseURL: href });
      sheet.replaceSync(text);
      this.external.set(href, sheet);
      this.markAllSheetsDirty();
    } catch {
      this.external.set(href, 'failed');
    } finally {
      this.activeFetches--;
      this.pendingFetches--;
      this.drainFetchQueue();
      if (this.pendingFetches === 0) this.scheduleFlush();
    }
  }

  private flush(): void {
    if (this.state !== EngineState.Active) {
      this.dirtyTrees.clear();
      this.dirtyElements.clear();
      return;
    }
    if (document.readyState !== 'loading') {
      for (const tree of this.dirtyTrees) if (tree instanceof Element) this.scanShadowRoots(tree);
    }
    if (this.nodesRemoved) {
      this.nodesRemoved = false;
      this.inline.prune();
      this.pruneRoots();
    }
    for (const styler of this.roots.values()) {
      if (styler.dirty) styler.update(this.generator);
      else styler.attach();
    }
    for (const tree of this.dirtyTrees) this.inline.processTree(tree);
    for (const element of this.dirtyElements) this.inline.process(element);
    this.dirtyTrees.clear();
    this.dirtyElements.clear();
    if (this.pendingFetches === 0 && document.readyState !== 'loading') this.removeFallback();
  }

  private onReady(): void {
    this.scanShadowRoots(document);
    this.detectAndApply();
  }

  private pruneRoots(): void {
    for (const [root, styler] of this.roots) {
      if (!(root instanceof ShadowRoot) || root.host.isConnected) continue;
      styler.detach();
      this.observers.get(root)?.disconnect();
      this.observers.delete(root);
      this.roots.delete(root);
    }
  }

  private scanShadowRoots(root: Document | ShadowRoot | Element): void {
    const candidates = root instanceof Element ? [root, ...root.querySelectorAll('*')] : root.querySelectorAll('*');
    for (const element of candidates) {
      const shadow = chrome.dom.openOrClosedShadowRoot(element as HTMLElement);
      if (shadow && !this.roots.has(shadow)) {
        this.addRoot(shadow);
        this.scanShadowRoots(shadow);
      }
    }
  }

  private detectAndApply(): void {
    if (this.listeners.signal.aborted) return;
    if (this.force) {
      this.setState(EngineState.Active);
      this.flush();
      return;
    }
    const dark = this.withOriginalStyles(() => isPageDark(document));
    if (dark) {
      this.detachAll();
      this.setState(EngineState.StandingBy);
      return;
    }
    if (this.state === EngineState.StandingBy) {
      this.setState(EngineState.Active);
      for (const styler of this.roots.values()) styler.reset();
      this.dirtyTrees.add(document);
    }
    this.flush();
  }

  private withOriginalStyles<T>(measure: () => T): T {
    const stylers = [...this.roots.values()];
    for (const styler of stylers) styler.setDisabled(true);
    this.inline.restoreAll();
    try {
      return measure();
    } finally {
      for (const styler of stylers) styler.setDisabled(false);
      this.dirtyTrees.add(document);
    }
  }

  private detachAll(): void {
    for (const styler of this.roots.values()) {
      styler.detach();
      styler.reset();
    }
    this.inline.restoreAll();
  }
}
