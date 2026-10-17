import { collectDarkDeclarations, serializeDeclarations } from './declarations';
import { roleForProperty } from './properties';
import { transformValue, type TransformContext } from './transform';

export type ExternalSheetLoader = (href: string) => CSSStyleSheet | null;

const readRules = (sheet: CSSStyleSheet): CSSRuleList | null => {
  try {
    return sheet.cssRules;
  } catch {
    return null;
  }
};

const wrapMedia = (mediaText: string, body: string): string =>
  mediaText && mediaText !== 'all' ? `@media ${mediaText}{${body}}` : body;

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

  generateSheet(sheet: CSSStyleSheet, seen = new Set<CSSStyleSheet>()): string {
    if (seen.has(sheet) || sheet.disabled) return '';
    seen.add(sheet);
    let rules = readRules(sheet);
    if (!rules && sheet.href) {
      const external = this.loadExternal(sheet.href);
      rules = external ? readRules(external) : null;
    }
    if (!rules) return '';
    return wrapMedia(sheet.media.mediaText, this.generateRules(rules, seen));
  }

  private generateRules(rules: CSSRuleList, seen: Set<CSSStyleSheet>): string {
    let out = '';
    for (const rule of rules) out += this.generateRule(rule, seen);
    return out;
  }

  private generateRule(rule: CSSRule, seen: Set<CSSStyleSheet>): string {
    if (rule instanceof CSSStyleRule) return this.generateStyleRule(rule, seen);
    if (rule instanceof CSSImportRule) {
      if (!rule.styleSheet) return '';
      return wrapMedia(rule.media.mediaText, this.generateSheet(rule.styleSheet, seen));
    }
    if (rule instanceof CSSKeyframesRule) return this.generateKeyframes(rule);
    const header = groupHeader(rule);
    if (header && 'cssRules' in rule) {
      const body = this.generateRules((rule as CSSGroupingRule).cssRules, seen);
      return body ? `${header}{${body}}` : '';
    }
    if ('style' in rule && !('selectorText' in rule)) {
      return serializeDeclarations(collectDarkDeclarations((rule as CSSRule & { style: CSSStyleDeclaration }).style, this.ctx));
    }
    return '';
  }

  private generateStyleRule(rule: CSSStyleRule, seen: Set<CSSStyleSheet>): string {
    const nested = rule.cssRules?.length ? rule.cssRules : null;
    if (!nested) {
      const cached = this.cache.get(rule);
      if (cached !== undefined) return cached;
    }
    const declarations = serializeDeclarations(collectDarkDeclarations(rule.style, this.ctx));
    const children = nested ? this.generateRules(nested, seen) : '';
    const out = declarations || children ? `${rule.selectorText}{${declarations}${children}}` : '';
    if (!nested) this.cache.set(rule, out);
    return out;
  }

  private generateKeyframes(rule: CSSKeyframesRule): string {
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
