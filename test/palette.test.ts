import { describe, expect, it } from 'vitest';
import { ColorRole } from '../src/shared/enums';
import { DEFAULT_SETTINGS } from '../src/shared/settings';
import { parseColor, relativeLuminance, rgbToHsl, type Rgba } from '../src/engine/color';
import { BLACK, WHITE, mapColor } from '../src/engine/palette';

const tuning = DEFAULT_SETTINGS;
const lum = (color: Rgba): number => relativeLuminance(color);
const contrastRatio = (a: Rgba, b: Rgba): number => {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
};

describe('mapColor', () => {
  it('turns a white background dark and black text light', () => {
    const bg = mapColor(WHITE, ColorRole.Background, tuning);
    const text = mapColor(BLACK, ColorRole.Text, tuning);
    expect(lum(bg)).toBeLessThan(0.02);
    expect(lum(text)).toBeGreaterThan(0.6);
    expect(contrastRatio(bg, text)).toBeGreaterThan(10);
  });

  it('keeps already dark backgrounds and light text', () => {
    const darkBg = parseColor('#1e1e1e')!;
    expect(mapColor(darkBg, ColorRole.Background, tuning)).toEqual(darkBg);
    const lightText = parseColor('#eeeeee')!;
    const mapped = mapColor(lightText, ColorRole.Text, tuning);
    expect(mapped.r).toBeCloseTo(lightText.r);
  });

  it('preserves hue of colored backgrounds and text', () => {
    const blue = parseColor('#0070f3')!;
    const bg = rgbToHsl(mapColor(blue, ColorRole.Background, tuning));
    const text = rgbToHsl(mapColor(blue, ColorRole.Text, tuning));
    expect(bg.h).toBeCloseTo(rgbToHsl(blue).h, 0);
    expect(text.h).toBeCloseTo(rgbToHsl(blue).h, 0);
    expect(bg.l).toBeLessThan(0.3);
    expect(text.l).toBeGreaterThan(0.65);
  });

  it('keeps colored text readable on the mapped page background', () => {
    const page = mapColor(WHITE, ColorRole.Background, tuning);
    for (const hex of ['#1a0dab', '#d93025', '#188038', '#666666', '#000000']) {
      const text = mapColor(parseColor(hex)!, ColorRole.Text, tuning);
      expect(contrastRatio(page, text)).toBeGreaterThan(4.5);
    }
  });

  it('keeps tinted paper backgrounds near-neutral', () => {
    const paper = mapColor(parseColor('#f6f6ef')!, ColorRole.Background, tuning);
    expect(Math.max(paper.r, paper.g, paper.b) - Math.min(paper.r, paper.g, paper.b)).toBeLessThan(6);
  });

  it('turns faint dark tints into faint light tints', () => {
    const tint = mapColor({ r: 0, g: 0, b: 0, a: 0.05 }, ColorRole.Background, tuning);
    expect(tint.a).toBe(0.05);
    expect(tint.r).toBeGreaterThan(200);
  });

  it('leaves transparent untouched and keeps alpha', () => {
    expect(mapColor({ r: 255, g: 255, b: 255, a: 0 }, ColorRole.Background, tuning).a).toBe(0);
    expect(mapColor({ r: 255, g: 255, b: 255, a: 0.8 }, ColorRole.Background, tuning).a).toBe(0.8);
  });

  it('maps borders to a visible mid-dark range', () => {
    const border = rgbToHsl(mapColor(parseColor('#dddddd')!, ColorRole.Border, tuning));
    expect(border.l).toBeGreaterThan(0.15);
    expect(border.l).toBeLessThan(0.3);
  });

  it('applies brightness and warmth to mapped colors', () => {
    const base = mapColor(BLACK, ColorRole.Text, tuning);
    const dimmer = mapColor(BLACK, ColorRole.Text, { ...tuning, brightness: 70 });
    const warmer = mapColor(BLACK, ColorRole.Text, { ...tuning, warmth: 100 });
    expect(lum(dimmer)).toBeLessThan(lum(base));
    expect(warmer.r).toBeGreaterThan(warmer.b);
  });
});
