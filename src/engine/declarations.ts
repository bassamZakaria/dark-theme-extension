import { BACKGROUND_IMAGE, IMAGE_REFERENCE, LONGHANDS, SHORTHANDS } from './properties';
import { deriveCustomProperty, transformValue, type TransformContext } from './transform';

export type Declaration = { name: string; value: string; priority: string };

export const collectDarkDeclarations = (style: CSSStyleDeclaration, ctx: TransformContext, allowUrls = true): Declaration[] => {
  const result: Declaration[] = [];
  const done = new Set<string>();
  for (const [name, role] of LONGHANDS) {
    const value = style.getPropertyValue(name);
    if (!value) continue;
    done.add(name);
    if (name === BACKGROUND_IMAGE && !allowUrls && (IMAGE_REFERENCE.test(value) || !value.includes('gradient('))) continue;
    result.push({ name, value: transformValue(value, role, ctx), priority: style.getPropertyPriority(name) });
  }
  for (const shorthand of SHORTHANDS) {
    if (shorthand.longhands.some((longhand) => done.has(longhand))) continue;
    const value = style.getPropertyValue(shorthand.name);
    if (!value || !value.includes('var(')) continue;
    for (const longhand of shorthand.longhands) done.add(longhand);
    if (!allowUrls && IMAGE_REFERENCE.test(value)) continue;
    result.push({
      name: shorthand.name,
      value: transformValue(value, shorthand.role, ctx),
      priority: style.getPropertyPriority(shorthand.name),
    });
  }
  for (let i = 0; i < style.length; i++) {
    const name = style.item(i);
    if (!name.startsWith('--') || name.startsWith('--dusk-')) continue;
    const priority = style.getPropertyPriority(name);
    for (const derived of deriveCustomProperty(name, style.getPropertyValue(name), ctx)) {
      result.push({ ...derived, priority });
    }
  }
  return result;
};

export const serializeDeclarations = (declarations: readonly Declaration[]): string =>
  declarations.map(({ name, value, priority }) => `${name}:${value}${priority ? ' !important' : ''};`).join('');
