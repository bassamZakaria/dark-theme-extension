import { describe, expect, it } from 'vitest';
import { collectDarkDeclarations } from '../src/engine/declarations';
import type { TransformContext } from '../src/engine/transform';

const fakeStyle = (declarations: Record<string, string>): CSSStyleDeclaration => {
  const names = Object.keys(declarations);
  return {
    length: names.length,
    item: (index: number) => names[index] ?? '',
    getPropertyValue: (name: string) => declarations[name] ?? '',
    getPropertyPriority: () => '',
  } as unknown as CSSStyleDeclaration;
};

const ctx: TransformContext = { map: (color) => ({ ...color, r: 255 - color.r }), resolve: () => null };
const names = (declarations: Record<string, string>, allowUrls: boolean): string[] =>
  collectDarkDeclarations(fakeStyle(declarations), ctx, allowUrls).map((d) => `${d.name}:${d.value}`);

describe('collectDarkDeclarations for fetched stylesheets', () => {
  it('drops custom properties that reference resources', () => {
    const out = names({ '--x': 'url(https://evil.example/leak)', '--y': '#fff' }, false);
    expect(out.some((d) => d.includes('url('))).toBe(false);
    expect(out.some((d) => d.startsWith('--dusk-bg--y:'))).toBe(true);
  });

  it('drops background shorthands and images that go through variables', () => {
    expect(names({ background: 'var(--x)' }, false)).toEqual([]);
    expect(names({ 'background-image': 'linear-gradient(#fff, #000), var(--x)' }, false)).toEqual([]);
  });

  it('drops fill and stroke resource references', () => {
    expect(names({ fill: 'url(https://evil.example/x.svg#g)', stroke: 'var(--x)' }, false)).toEqual([]);
  });

  it('keeps plain colors and gradients', () => {
    expect(names({ 'background-color': '#fff', 'background-image': 'linear-gradient(#fff, #000)' }, false)).toHaveLength(2);
  });

  it('still copies resource references from the page’s own stylesheets', () => {
    expect(names({ 'background-image': 'url(a.png)', fill: 'var(--icon)' }, true)).toHaveLength(2);
  });
});
