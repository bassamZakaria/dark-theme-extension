import { describe, expect, it } from 'vitest';
import { ColorRole } from '../src/shared/enums';
import { formatRgb, type Rgba } from '../src/engine/color';
import { deriveCustomProperty, transformValue, type TransformContext } from '../src/engine/transform';

const invert = (color: Rgba): Rgba => ({ r: 255 - color.r, g: 255 - color.g, b: 255 - color.b, a: color.a });
const ctx: TransformContext = { map: invert, resolve: (token) => (token.startsWith('oklch') ? { r: 10, g: 10, b: 10, a: 1 } : null) };
const t = (value: string, role = ColorRole.Background): string => transformValue(value, role, ctx);

describe('transformValue', () => {
  it('maps hex, rgb, hsl and named colors', () => {
    expect(t('#fff')).toBe('rgb(0, 0, 0)');
    expect(t('rgba(255, 255, 255, .5)')).toBe('rgba(0, 0, 0, 0.5)');
    expect(t('white')).toBe('rgb(0, 0, 0)');
    expect(t('hsl(0 0% 100%)')).toBe('rgb(0, 0, 0)');
  });

  it('maps every color inside shorthands and gradients', () => {
    expect(t('1px solid #000')).toBe('1px solid rgb(255, 255, 255)');
    expect(t('linear-gradient(to right, #fff 0%, black 100%)')).toBe(
      'linear-gradient(to right, rgb(0, 0, 0) 0%, rgb(255, 255, 255) 100%)',
    );
  });

  it('does not touch urls, keywords or identifiers that contain color names', () => {
    expect(t('url("bg-white.png") no-repeat')).toBe('url("bg-white.png") no-repeat');
    expect(t('url(#red)')).toBe('url(#red)');
    expect(t('inherit')).toBe('inherit');
    expect(t('currentColor')).toBe('currentColor');
    expect(t('--whitesmoke-ish solid')).toBe('--whitesmoke-ish solid');
    expect(t('redish')).toBe('redish');
    expect(t('image-set("a.png" 1x)')).toBe('image-set("a.png" 1x)');
  });

  it('rewrites variables to role-specific derived variables with the original as fallback', () => {
    expect(t('var(--bg)')).toBe('var(--dusk-bg--bg, var(--bg))');
    expect(t('var(--fg, #000)', ColorRole.Text)).toBe('var(--dusk-text--fg, var(--fg, rgb(255, 255, 255)))');
    expect(t('1px solid var(--line)', ColorRole.Border)).toBe('1px solid var(--dusk-border--line, var(--line))');
  });

  it('handles rgb triplet variables and variable alpha', () => {
    expect(t('rgb(var(--tw-bg) / 0.5)')).toBe('rgb(var(--dusk-bg-rgb--tw-bg, var(--tw-bg)) / 0.5)');
    expect(t('rgb(255 255 255 / var(--tw-bg-opacity))')).toBe('rgb(0 0 0 / var(--tw-bg-opacity))');
    expect(t('rgba(255, 255, 255, var(--o))')).toBe('rgba(0, 0, 0, var(--o))');
  });

  it('uses the resolver for modern color syntaxes and leaves unknowns intact', () => {
    expect(t('oklch(0.2 0 0)')).toBe(formatRgb(invert({ r: 10, g: 10, b: 10, a: 1 })));
    expect(t('lab(50 10 10)')).toBe('lab(50 10 10)');
  });

  it('recurses into color-mix and light-dark', () => {
    expect(t('color-mix(in srgb, #fff 50%, var(--x))')).toBe(
      'color-mix(in srgb, rgb(0, 0, 0) 50%, var(--dusk-bg--x, var(--x)))',
    );
  });
});

describe('deriveCustomProperty', () => {
  const byName = (name: string, value: string) =>
    Object.fromEntries(deriveCustomProperty(name, value, ctx).map((d) => [d.name, d.value]));

  it('derives a remapped variable per role for color values', () => {
    const derived = byName('--bg', '#fff');
    expect(derived['--dusk-bg--bg']).toBe('rgb(0, 0, 0)');
    expect(derived['--dusk-text--bg']).toBe('rgb(0, 0, 0)');
    expect(derived['--dusk-border--bg']).toBe('rgb(0, 0, 0)');
  });

  it('derives rgb triplets for channel variables, keeping the separator', () => {
    expect(byName('--c', '255 255 255')['--dusk-bg-rgb--c']).toBe('0 0 0');
    expect(byName('--c', '255, 0, 0')['--dusk-bg-rgb--c']).toBe('0, 255, 255');
  });

  it('derives references to other variables', () => {
    expect(byName('--a', 'var(--b)')['--dusk-bg--a']).toBe('var(--dusk-bg--b, var(--b))');
  });

  it('always derives, passing non-color values through so overrides beat inherited derived values', () => {
    const derived = byName('--accent', 'transparent');
    expect(derived['--dusk-bg--accent']).toBe('transparent');
    expect(derived['--dusk-bg-rgb--accent']).toBe('transparent');
    expect(byName('--line', 'currentColor')['--dusk-border--line']).toBe('currentColor');
    expect(Object.keys(byName('--gap', '16px'))).toHaveLength(6);
  });
});
