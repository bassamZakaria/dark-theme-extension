import { BACKGROUND_COLOR, BACKGROUND_IMAGE, BACKGROUND_SHORTHAND, IMAGE_REFERENCE, LONGHANDS, SHORTHANDS } from './properties';
import { deriveCustomProperty, transformValue, type TransformContext } from './transform';

export type Declaration = { name: string; value: string; priority: string };

export const collectDarkDeclarations = (style: CSSStyleDeclaration, ctx: TransformContext): Declaration[] => {
  const result: Declaration[] = [];
  const done = new Set<string>();
  for (const shorthand of SHORTHANDS) {
    const value = style.getPropertyValue(shorthand.name);
    if (!value) continue;
    if (shorthand.name === BACKGROUND_SHORTHAND && IMAGE_REFERENCE.test(value)) {
      done.add(BACKGROUND_IMAGE);
      continue;
    }
    result.push({
      name: shorthand.name,
      value: transformValue(value, shorthand.role, ctx),
      priority: style.getPropertyPriority(shorthand.name),
    });
    for (const longhand of shorthand.longhands) done.add(longhand);
  }
  for (const [name, role] of LONGHANDS) {
    if (done.has(name)) continue;
    const value = style.getPropertyValue(name);
    if (!value) continue;
    if (name === BACKGROUND_IMAGE && IMAGE_REFERENCE.test(value)) continue;
    if (name === BACKGROUND_COLOR || name === BACKGROUND_IMAGE) done.add(name);
    result.push({ name, value: transformValue(value, role, ctx), priority: style.getPropertyPriority(name) });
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
