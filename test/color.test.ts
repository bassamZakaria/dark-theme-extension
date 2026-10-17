import { describe, expect, it } from 'vitest';
import { formatRgb, parseColor, relativeLuminance } from '../src/engine/color';

describe('parseColor', () => {
  it.each([
    ['#fff', { r: 255, g: 255, b: 255, a: 1 }],
    ['#000000', { r: 0, g: 0, b: 0, a: 1 }],
    ['#ff000080', { r: 255, g: 0, b: 0, a: 128 / 255 }],
    ['rgb(10, 20, 30)', { r: 10, g: 20, b: 30, a: 1 }],
    ['rgba(10,20,30,.5)', { r: 10, g: 20, b: 30, a: 0.5 }],
    ['rgb(10 20 30 / 25%)', { r: 10, g: 20, b: 30, a: 0.25 }],
    ['White', { r: 255, g: 255, b: 255, a: 1 }],
    ['transparent', { r: 0, g: 0, b: 0, a: 0 }],
  ])('parses %s', (input, expected) => {
    const color = parseColor(input);
    expect(color).not.toBeNull();
    expect(color?.r).toBeCloseTo(expected.r);
    expect(color?.g).toBeCloseTo(expected.g);
    expect(color?.b).toBeCloseTo(expected.b);
    expect(color?.a).toBeCloseTo(expected.a);
  });

  it('parses hsl', () => {
    expect(parseColor('hsl(0, 100%, 50%)')).toMatchObject({ r: 255, g: 0, b: 0 });
    expect(parseColor('hsl(120deg 100% 25% / 0.5)')).toMatchObject({ r: 0, g: 127.5, b: 0, a: 0.5 });
  });

  it('returns null for unsupported or variable-based values', () => {
    expect(parseColor('oklch(0.7 0.1 200)')).toBeNull();
    expect(parseColor('rgb(var(--x))')).toBeNull();
    expect(parseColor('#12')).toBeNull();
    expect(parseColor('currentcolor')).toBeNull();
  });
});

describe('formatRgb and luminance', () => {
  it('formats opaque and translucent colors', () => {
    expect(formatRgb({ r: 1.4, g: 2.6, b: 3, a: 1 })).toBe('rgb(1, 3, 3)');
    expect(formatRgb({ r: 0, g: 0, b: 0, a: 0.12345 })).toBe('rgba(0, 0, 0, 0.123)');
  });

  it('computes relative luminance', () => {
    expect(relativeLuminance({ r: 255, g: 255, b: 255, a: 1 })).toBeCloseTo(1);
    expect(relativeLuminance({ r: 0, g: 0, b: 0, a: 1 })).toBe(0);
  });
});
