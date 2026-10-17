import type { RuleGenerator } from './generator';

type Mirror = { sheet: CSSStyleSheet; rules: string[]; incremental: boolean };

const MAX_INCREMENTAL_CHANGES = 200;

const baseUrlOf = (source: CSSStyleSheet): string =>
  source.href ?? (source.ownerNode as Node | null)?.baseURI ?? document.baseURI;

const syncMirror = (mirror: Mirror, next: string[]): void => {
  const previous = mirror.rules;
  mirror.rules = next;
  let start = 0;
  while (start < previous.length && start < next.length && previous[start] === next[start]) start++;
  let endPrevious = previous.length;
  let endNext = next.length;
  while (endPrevious > start && endNext > start && previous[endPrevious - 1] === next[endNext - 1]) {
    endPrevious--;
    endNext--;
  }
  if (start === endPrevious && start === endNext) return;
  const changes = endPrevious - start + (endNext - start);
  if (mirror.incremental && previous.length > 0 && changes <= MAX_INCREMENTAL_CHANGES) {
    try {
      for (let i = endPrevious - 1; i >= start; i--) mirror.sheet.deleteRule(i);
      for (let i = start; i < endNext; i++) mirror.sheet.insertRule(next[i] ?? '', i);
      if (mirror.sheet.cssRules.length === next.length) return;
    } catch {
      mirror.incremental = false;
    }
  }
  mirror.sheet.replaceSync(next.join(''));
  mirror.incremental = mirror.sheet.cssRules.length === next.length;
};

export class RootStyler {
  dirty = true;
  private mirrors = new Map<CSSStyleSheet, Mirror>();
  private ordered: CSSStyleSheet[] = [];
  private mirrorSheets = new WeakSet<CSSStyleSheet>();

  constructor(
    readonly root: Document | ShadowRoot,
    private extraSheets: readonly CSSStyleSheet[],
  ) {}

  private get ownSheets(): CSSStyleSheet[] {
    return [...this.extraSheets, ...this.ordered];
  }

  private isOwn(sheet: CSSStyleSheet): boolean {
    return this.mirrorSheets.has(sheet) || this.extraSheets.includes(sheet);
  }

  attach(): void {
    const ours = this.ownSheets;
    const current = this.root.adoptedStyleSheets;
    const tail = current.slice(current.length - ours.length);
    const others = current.filter((sheet) => !this.isOwn(sheet));
    if (others.length + ours.length === current.length && tail.every((sheet, index) => sheet === ours[index])) return;
    this.root.adoptedStyleSheets = [...others, ...ours];
  }

  detach(): void {
    const current = this.root.adoptedStyleSheets;
    if (current.some((sheet) => this.isOwn(sheet))) {
      this.root.adoptedStyleSheets = current.filter((sheet) => !this.isOwn(sheet));
    }
  }

  setDisabled(disabled: boolean): void {
    for (const sheet of this.ownSheets) sheet.disabled = disabled;
  }

  update(generator: RuleGenerator): void {
    this.dirty = false;
    const sources = [
      ...this.root.styleSheets,
      ...this.root.adoptedStyleSheets.filter((sheet) => !this.isOwn(sheet)),
    ];
    const next = new Map<CSSStyleSheet, Mirror>();
    const ordered: CSSStyleSheet[] = [];
    for (const source of sources) {
      const rules = generator.generateSheetRules(source);
      if (rules.length === 0) continue;
      let mirror = this.mirrors.get(source);
      if (!mirror) {
        const sheet = new CSSStyleSheet({ baseURL: baseUrlOf(source) });
        this.mirrorSheets.add(sheet);
        mirror = { sheet, rules: [], incremental: true };
      }
      const media = source.media.mediaText;
      if (mirror.sheet.media.mediaText !== media) mirror.sheet.media.mediaText = media;
      syncMirror(mirror, rules);
      next.set(source, mirror);
      ordered.push(mirror.sheet);
    }
    this.mirrors = next;
    this.ordered = ordered;
    this.attach();
  }

  reset(): void {
    this.mirrors.clear();
    this.dirty = true;
  }
}
