import { collectDarkDeclarations, serializeDeclarations } from './declarations';
import { mayRequestResource, roleForProperty } from './properties';
import { transformValue, type TransformContext } from './transform';

export type ExternalSheetLoader = (sheet: CSSStyleSheet) => CSSStyleSheet | null;

const readRules = (sheet: CSSStyleSheet): CSSRuleList | null => {
  try {
    return sheet.cssRules;
  } catch {
    return null;
  }
};

const groupHeader = (rule: CSSRule): string | null => {
  if (rule instanceof CSSMediaRule) return `@media ${rule.media.mediaText}`;
  if (rule instanceof CSSSupportsRule) return `@supports ${rule.conditionText}`;
  if (typeof CSSContainerRule !== 'undefined' && rule instanceof CSSContainerRule) return `@container ${rule.conditionText}`;
  if (typeof CSSLayerBlockRule !== 'undefined' && rule instanceof CSSLayerBlockRule) return `@layer ${rule.name}`;
  if (rule instanceof CSSGroupingRule) {
    const text = rule.cssText;
    const brace = text.indexOf('{');
    return brace > 0 ? text.slice(0, brace).trim() : null;
  }
  return null;
};

export class RuleGenerator {
  private cache = new WeakMap<CSSRule, string>();

  constructor(
    private ctx: TransformContext,
    private loadExternal: ExternalSheetLoader,
  ) {}

  generateSheetRules(sheet: CSSStyleSheet): string[] {
    const own = sheet.disabled ? null : readRules(sheet);
    const rules = own ?? this.resolveRules(sheet);
    if (!rules) return [];
    const allowUrls = own !== null;
    const seen = new Set<CSSStyleSheet>([sheet]);
    const out: string[] = [];
    for (const rule of rules) {
      const generated = this.generateRule(rule, seen, allowUrls);
      if (generated) out.push(generated);
    }
    return out;
  }

  private resolveRules(sheet: CSSStyleSheet): CSSRuleList | null {
    if (sheet.disabled) return null;
    const rules = readRules(sheet);
    if (rules || !sheet.href) return rules;
    const external = this.loadExternal(sheet);
    return external ? readRules(external) : null;
  }

  private generateRules(rules: CSSRuleList, seen: Set<CSSStyleSheet>, allowUrls: boolean): string {
    let out = '';
    for (const rule of rules) out += this.generateRule(rule, seen, allowUrls);
    return out;
  }

  private generateRule(rule: CSSRule, seen: Set<CSSStyleSheet>, allowUrls: boolean): string {
    if (rule instanceof CSSStyleRule) return this.generateStyleRule(rule, seen, allowUrls);
    if (rule instanceof CSSImportRule) return this.generateImport(rule, seen);
    if (rule instanceof CSSKeyframesRule) return this.generateKeyframes(rule, allowUrls);
    const header = groupHeader(rule);
    if (header && 'cssRules' in rule) {
      const body = this.generateRules((rule as CSSGroupingRule).cssRules, seen, allowUrls);
      return body ? `${header}{${body}}` : '';
    }
    if ('style' in rule && !('selectorText' in rule)) {
      const style = (rule as CSSRule & { style: CSSStyleDeclaration }).style;
      return serializeDeclarations(collectDarkDeclarations(style, this.ctx, allowUrls));
    }
    return '';
  }

  private generateImport(rule: CSSImportRule, seen: Set<CSSStyleSheet>): string {
    const sheet = rule.styleSheet;
    if (!sheet || seen.has(sheet)) return '';
    seen.add(sheet);
    const rules = this.resolveRules(sheet);
    if (!rules) return '';
    let body = this.generateRules(rules, seen, false);
    if (!body) return '';
    const layer = (rule as CSSImportRule & { layerName?: string | null }).layerName;
    if (layer !== null && layer !== undefined) body = layer ? `@layer ${layer}{${body}}` : `@layer{${body}}`;
    return `@media ${rule.media.mediaText || 'all'}{${body}}`;
  }

  private generateStyleRule(rule: CSSStyleRule, seen: Set<CSSStyleSheet>, allowUrls: boolean): string {
    const nested = rule.cssRules?.length ? rule.cssRules : null;
    if (!nested) {
      const cached = this.cache.get(rule);
      if (cached !== undefined) return cached;
    }
    const declarations = serializeDeclarations(collectDarkDeclarations(rule.style, this.ctx, allowUrls));
    const children = nested ? this.generateRules(nested, seen, allowUrls) : '';
    const out = declarations || children ? `${rule.selectorText}{${declarations}${children}}` : '';
    if (!nested) this.cache.set(rule, out);
    return out;
  }

  private generateKeyframes(rule: CSSKeyframesRule, allowUrls: boolean): string {
    const cached = this.cache.get(rule);
    if (cached !== undefined) return cached;
    let hasColor = false;
    let frames = '';
    for (const frame of rule.cssRules) {
      if (!(frame instanceof CSSKeyframeRule)) continue;
      let body = '';
      for (let i = 0; i < frame.style.length; i++) {
        const name = frame.style.item(i);
        const value = frame.style.getPropertyValue(name);
        const role = roleForProperty(name);
        if (!allowUrls && mayRequestResource(name, value)) continue;
        if (role) hasColor = true;
        body += `${name}:${role ? transformValue(value, role, this.ctx) : value};`;
      }
      frames += `${frame.keyText}{${body}}`;
    }
    const out = hasColor ? `@keyframes ${CSS.escape(rule.name)}{${frames}}` : '';
    this.cache.set(rule, out);
    return out;
  }
}
