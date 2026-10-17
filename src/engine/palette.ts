import { ColorRole } from '../shared/enums';
import type { Tuning } from '../shared/settings';
import { hslToRgb, rgbToHsl, type Rgba } from './color';

const BG_FLOOR = 0.1;
const BG_KEEP_BELOW = 0.3;
const TEXT_CEILING = 0.88;
const TEXT_KEEP_ABOVE = 0.65;
const BORDER_FLOOR = 0.18;
const BORDER_RANGE = 0.32;
const TINT_ALPHA = 0.25;
const MAX_BG_SATURATION = 0.7;
const PAPER_LIGHTNESS = 0.8;
const PAPER_SATURATION_SCALE = 0.3;

const mapBackgroundLightness = (l: number): number =>
  l <= BG_KEEP_BELOW ? l : BG_FLOOR + ((1 - l) / (1 - BG_KEEP_BELOW)) * (BG_KEEP_BELOW - BG_FLOOR);

const mapTextLightness = (l: number): number =>
  l >= TEXT_KEEP_ABOVE ? l : TEXT_CEILING - (l / TEXT_KEEP_ABOVE) * (TEXT_CEILING - TEXT_KEEP_ABOVE);

const backgroundSaturation = (s: number, l: number): number =>
  Math.min(l > PAPER_LIGHTNESS ? s * PAPER_SATURATION_SCALE : s, MAX_BG_SATURATION);

const mapBorderLightness = (l: number): number => BORDER_FLOOR + (1 - l) * BORDER_RANGE;

const shiftLightness = (color: Rgba, role: ColorRole): Rgba => {
  const hsl = rgbToHsl(color);
  switch (role) {
    case ColorRole.Background:
      if (hsl.a < TINT_ALPHA) return hslToRgb({ ...hsl, l: 1 - hsl.l });
      return hslToRgb({ ...hsl, s: backgroundSaturation(hsl.s, hsl.l), l: mapBackgroundLightness(hsl.l) });
    case ColorRole.Text:
      return hslToRgb({ ...hsl, l: mapTextLightness(hsl.l) });
    case ColorRole.Border:
      return hslToRgb({ ...hsl, l: mapBorderLightness(hsl.l) });
  }
};

const SEPIA = [
  [0.393, 0.769, 0.189],
  [0.349, 0.686, 0.168],
  [0.272, 0.534, 0.131],
] as const;

const applyTuning = (color: Rgba, { brightness, contrast, warmth }: Tuning): Rgba => {
  const b = brightness / 100;
  const c = contrast / 100;
  const w = warmth / 100;
  const tune = (channel: number): number => Math.min(1, Math.max(0, ((channel / 255) * b - 0.5) * c + 0.5));
  const r = tune(color.r);
  const g = tune(color.g);
  const bl = tune(color.b);
  const warm = SEPIA.map(([kr, kg, kb]) => Math.min(1, kr * r + kg * g + kb * bl));
  const mix = (base: number, index: number): number => (base * (1 - w) + (warm[index] ?? base) * w) * 255;
  return { r: mix(r, 0), g: mix(g, 1), b: mix(bl, 2), a: color.a };
};

export const isNeutralTuning = ({ brightness, contrast, warmth }: Tuning): boolean =>
  brightness === 100 && contrast === 100 && warmth === 0;

export const mapColor = (color: Rgba, role: ColorRole, tuning: Tuning): Rgba => {
  if (color.a === 0) return color;
  const shifted = shiftLightness(color, role);
  return isNeutralTuning(tuning) ? shifted : applyTuning(shifted, tuning);
};

export const WHITE: Rgba = { r: 255, g: 255, b: 255, a: 1 };
export const BLACK: Rgba = { r: 0, g: 0, b: 0, a: 1 };
