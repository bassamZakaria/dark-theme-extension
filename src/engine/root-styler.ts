import type { RuleGenerator } from './generator';

export class RootStyler {
  readonly sheet = new CSSStyleSheet();
  dirty = true;
  private text = '';

  constructor(
    readonly root: Document | ShadowRoot,
    private extraSheets: readonly CSSStyleSheet[],
  ) {}

  private get ownSheets(): CSSStyleSheet[] {
    return [...this.extraSheets, this.sheet];
  }

  attach(): void {
    const ours = this.ownSheets;
    const current = this.root.adoptedStyleSheets;
    const tail = current.slice(current.length - ours.length);
    if (tail.length === ours.length && tail.every((sheet, index) => sheet === ours[index])) return;
    this.root.adoptedStyleSheets = [...current.filter((sheet) => !ours.includes(sheet)), ...ours];
  }

  detach(): void {
    const ours = this.ownSheets;
    const current = this.root.adoptedStyleSheets;
    if (current.some((sheet) => ours.includes(sheet))) {
      this.root.adoptedStyleSheets = current.filter((sheet) => !ours.includes(sheet));
    }
  }

  setDisabled(disabled: boolean): void {
    for (const sheet of this.ownSheets) sheet.disabled = disabled;
  }

  update(generator: RuleGenerator): void {
    this.dirty = false;
    const ours = new Set(this.ownSheets);
    let text = '';
    for (const sheet of this.root.styleSheets) text += generator.generateSheet(sheet);
    for (const sheet of this.root.adoptedStyleSheets) if (!ours.has(sheet)) text += generator.generateSheet(sheet);
    if (text !== this.text) {
      this.text = text;
      this.sheet.replaceSync(text);
    }
    this.attach();
  }

  reset(): void {
    this.text = '';
    this.dirty = true;
  }
}
