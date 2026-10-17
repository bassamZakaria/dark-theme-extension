import { ColorRole } from '../shared/enums';
import { collectDarkDeclarations } from './declarations';
import { transformValue, type TransformContext } from './transform';

type Original = { value: string; priority: string };
type Tracked = { originals: Map<string, Original>; applied: Map<string, string>; derived: Set<string> };

const RELEVANT_PROPERTY = /color|background|border|outline|fill|stroke|^\s*--|decoration|caret|column-rule|emphasis/i;

const relevantStyleText = (styleAttribute: string | null): string =>
  styleAttribute
    ? styleAttribute
        .split(';')
        .filter((declaration) => RELEVANT_PROPERTY.test(declaration.split(':', 1)[0] ?? ''))
        .join(';')
    : '';

const ATTRIBUTE_COLORS: ReadonlyArray<{ attribute: string; property: string; role: ColorRole; tags?: ReadonlySet<string> }> = [
  { attribute: 'bgcolor', property: 'background-color', role: ColorRole.Background },
  { attribute: 'color', property: 'color', role: ColorRole.Text, tags: new Set(['FONT']) },
  { attribute: 'text', property: 'color', role: ColorRole.Text, tags: new Set(['BODY']) },
];

export const INLINE_SELECTOR = '[style],[bgcolor],font[color],body[text]';
export const INLINE_ATTRIBUTES = ['style', 'bgcolor', 'color', 'text'];

const signature = (element: Element): string =>
  [relevantStyleText(element.getAttribute('style')), ...INLINE_ATTRIBUTES.slice(1).map((attribute) => element.getAttribute(attribute) ?? '')].join(
    '\u0000',
  );

export class InlineStyler {
  private tracked = new Map<HTMLElement | SVGElement, Tracked>();
  private written = new WeakMap<Element, string>();
  private scratch: CSSStyleDeclaration | null = null;

  constructor(private ctx: TransformContext) {}

  setContext(ctx: TransformContext): void {
    this.ctx = ctx;
    this.written = new WeakMap();
    for (const element of [...this.tracked.keys()]) this.process(element);
  }

  processTree(root: ParentNode): void {
    if (root instanceof Element) this.process(root);
    for (const element of root.querySelectorAll(INLINE_SELECTOR)) this.process(element);
  }

  process(element: Element): void {
    if (!(element instanceof HTMLElement || element instanceof SVGElement)) return;
    const existing = this.tracked.get(element);
    const currentSignature = signature(element);
    if (this.written.get(element) === currentSignature) return;
    const relevantStyle = relevantStyleText(element.getAttribute('style'));
    const hasAttributeColor = ATTRIBUTE_COLORS.some(
      ({ attribute, tags }) => element.hasAttribute(attribute) && (!tags || tags.has(element.tagName)),
    );
    if (!existing && !hasAttributeColor && !relevantStyle) {
      this.written.set(element, currentSignature);
      return;
    }
    const state = existing ?? { originals: new Map(), applied: new Map(), derived: new Set() };
    this.refreshOriginals(element, state);
    this.apply(element, state);
    if (state.originals.size === 0 && state.derived.size === 0) this.tracked.delete(element);
    else this.tracked.set(element, state);
  }

  restoreAll(): void {
    for (const [element, state] of this.tracked) this.restore(element, state);
    this.tracked.clear();
  }

  prune(): void {
    for (const element of this.tracked.keys()) if (!element.isConnected) this.tracked.delete(element);
  }

  private refreshOriginals(element: HTMLElement | SVGElement, state: Tracked): void {
    const style = element.style;
    for (const name of state.derived) style.removeProperty(name);
    state.derived.clear();
    const seen = new Set<string>();
    const passthrough: TransformContext = { map: (color) => color, resolve: () => null };
    for (const { name } of collectDarkDeclarations(style, passthrough)) {
      if (name.startsWith('--dusk-')) continue;
      seen.add(name);
      const current = style.getPropertyValue(name);
      if (state.applied.get(name) !== current) {
        state.originals.set(name, { value: current, priority: style.getPropertyPriority(name) });
      }
    }
    for (const { attribute, property, tags } of ATTRIBUTE_COLORS) {
      if (!element.hasAttribute(attribute) || (tags && !tags.has(element.tagName))) continue;
      state.applied.set(`attr:${property}`, element.getAttribute(attribute) ?? '');
      if (!seen.has(property) && !state.originals.has(property)) state.originals.set(property, { value: '', priority: '' });
      seen.add(property);
    }
    for (const name of [...state.originals.keys()]) if (!seen.has(name)) state.originals.delete(name);
  }

  private apply(element: HTMLElement | SVGElement, state: Tracked): void {
    const style = element.style;
    this.scratch ??= document.createElement('div').style;
    const scratch = this.scratch;
    for (const [name, original] of state.originals) {
      const attributeValue = state.applied.get(`attr:${name}`);
      const source = original.value || attributeValue || '';
      if (!source) continue;
      const role = ATTRIBUTE_COLORS.find((entry) => entry.property === name)?.role;
      scratch.cssText = '';
      scratch.setProperty(name, source, original.priority);
      const [declaration] = collectDarkDeclarations(scratch, this.ctx).filter((d) => d.name === name);
      const mapped = declaration?.value ?? (role ? transformValue(source, role, this.ctx) : source);
      style.setProperty(name, mapped, original.priority);
      state.applied.set(name, style.getPropertyValue(name));
    }
    for (const declaration of collectDarkDeclarations(style, this.ctx)) {
      if (!declaration.name.startsWith('--dusk-')) continue;
      style.setProperty(declaration.name, declaration.value, declaration.priority);
      state.derived.add(declaration.name);
    }
    this.written.set(element, signature(element));
  }

  private restore(element: HTMLElement | SVGElement, state: Tracked): void {
    const style = element.style;
    for (const name of state.derived) style.removeProperty(name);
    for (const [name, original] of state.originals) {
      if (style.getPropertyValue(name) !== state.applied.get(name)) continue;
      if (original.value) style.setProperty(name, original.value, original.priority);
      else style.removeProperty(name);
    }
    this.written.delete(element);
  }
}
