import { NAMED_COLORS } from './named-colors';

export type Rgba = { r: number; g: number; b: number; a: number };
export type Hsla = { h: number; s: number; l: number; a: number };

const clamp01 = (value: number): number => Math.min(1, Math.max(0, value));

const parseChannel = (token: string, scale: number): number | null => {
  const trimmed = token.trim();
  if (trimmed === 'none') return 0;
  const number = Number.parseFloat(trimmed);
  if (!Number.isFinite(number)) return null;
  return trimmed.endsWith('%') ? (number / 100) * scale : number;
};

const parseAlpha = (token: string | undefined): number | null => {
  if (token === undefined) return 1;
  const value = parseChannel(token, 1);
  return value === null ? null : clamp01(value);
};

const parseHue = (token: string): number | null => {
  const trimmed = token.trim().toLowerCase();
  const number = Number.parseFloat(trimmed);
  if (!Number.isFinite(number)) return trimmed === 'none' ? 0 : null;
  if (trimmed.endsWith('turn')) return number * 360;
  if (trimmed.endsWith('grad')) return number * 0.9;
  if (trimmed.endsWith('rad')) return (number * 180) / Math.PI;
  return number;
};

export const splitColorArgs = (inner: string): { channels: string[]; alpha?: string } => {
  const [main = '', alpha] = inner.split('/');
  if (main.includes(',')) {
    const parts = main.split(',').map((part) => part.trim());
    return { channels: parts.slice(0, 3), alpha: parts[3] ?? alpha?.trim() };
  }
  return { channels: main.trim().split(/\s+/), alpha: alpha?.trim() };
};

export const hslToRgb = ({ h, s, l, a }: Hsla): Rgba => {
  const hue = (((h % 360) + 360) % 360) / 360;
  if (s === 0) return { r: l * 255, g: l * 255, b: l * 255, a };
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const channel = (offset: number): number => {
    let t = hue + offset;
    if (t < 0) t += 1;
    if (t > 1) t -= 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  };
  return { r: channel(1 / 3) * 255, g: channel(0) * 255, b: channel(-1 / 3) * 255, a };
};

export const rgbToHsl = ({ r, g, b, a }: Rgba): Hsla => {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  if (max === min) return { h: 0, s: 0, l, a };
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h: number;
  if (max === rn) h = (gn - bn) / d + (gn < bn ? 6 : 0);
  else if (max === gn) h = (bn - rn) / d + 2;
  else h = (rn - gn) / d + 4;
  return { h: h * 60, s, l, a };
};

const parseHex = (hex: string): Rgba | null => {
  if (!/^[0-9a-f]+$/i.test(hex)) return null;
  const expand = hex.length <= 4 ? hex.split('').map((c) => c + c).join('') : hex;
  if (expand.length !== 6 && expand.length !== 8) return null;
  const value = (offset: number): number => Number.parseInt(expand.slice(offset, offset + 2), 16);
  return { r: value(0), g: value(2), b: value(4), a: expand.length === 8 ? value(6) / 255 : 1 };
};

const parseFunction = (name: string, inner: string): Rgba | null => {
  const { channels, alpha } = splitColorArgs(inner);
  if (channels.length !== 3) return null;
  const a = parseAlpha(alpha);
  if (a === null) return null;
  if (name === 'rgb' || name === 'rgba') {
    const [r, g, b] = channels.map((channel) => parseChannel(channel, 255));
    if (r == null || g == null || b == null) return null;
    return { r: Math.min(255, Math.max(0, r)), g: Math.min(255, Math.max(0, g)), b: Math.min(255, Math.max(0, b)), a };
  }
  if (name === 'hsl' || name === 'hsla') {
    const h = parseHue(channels[0] ?? '');
    const s = parseChannel(channels[1] ?? '', 1);
    const l = parseChannel(channels[2] ?? '', 1);
    if (h === null || s === null || l === null) return null;
    const sNorm = (channels[1] ?? '').includes('%') ? s : s / 100;
    const lNorm = (channels[2] ?? '').includes('%') ? l : l / 100;
    return hslToRgb({ h, s: clamp01(sNorm), l: clamp01(lNorm), a });
  }
  return null;
};

export const parseColor = (input: string): Rgba | null => {
  const value = input.trim().toLowerCase();
  if (value.startsWith('#')) return parseHex(value.slice(1));
  const named = NAMED_COLORS[value];
  if (named !== undefined) return { r: (named >> 16) & 255, g: (named >> 8) & 255, b: named & 255, a: 1 };
  if (value === 'transparent') return { r: 0, g: 0, b: 0, a: 0 };
  const match = /^([a-z]+)\((.*)\)$/s.exec(value);
  if (!match || match[2]?.includes('var(')) return null;
  return parseFunction(match[1] ?? '', match[2] ?? '');
};

export const relativeLuminance = ({ r, g, b }: Rgba): number => {
  const linear = (channel: number): number => {
    const c = channel / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
};

const round = (value: number): number => Math.round(value);
const roundAlpha = (value: number): number => Math.round(value * 1000) / 1000;

export const formatRgb = ({ r, g, b, a }: Rgba): string =>
  a >= 1 ? `rgb(${round(r)}, ${round(g)}, ${round(b)})` : `rgba(${round(r)}, ${round(g)}, ${round(b)}, ${roundAlpha(a)})`;
