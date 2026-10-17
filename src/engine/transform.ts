import { ColorRole } from '../shared/enums';
import { formatRgb, parseColor, splitColorArgs, type Rgba } from './color';
import { NAMED_COLORS } from './named-colors';

export type ColorMapper = (color: Rgba, role: ColorRole) => Rgba;
export type ColorResolver = (token: string) => Rgba | null;

export type TransformContext = {
  map: ColorMapper;
  resolve: ColorResolver;
};

const COLOR_FUNCTIONS = new Set(['rgb', 'rgba', 'hsl', 'hsla', 'hwb', 'lab', 'lch', 'oklab', 'oklch', 'color']);
const RAW_FUNCTIONS = new Set(['url', 'image-set', '-webkit-image-set', 'image', 'element', 'env', 'attr']);
const RGB_TRIPLET = /^\s*(\d+(?:\.\d+)?)(\s*,\s*|\s+)(\d+(?:\.\d+)?)\2(\d+(?:\.\d+)?)\s*$/;
const SINGLE_VAR = /^\s*var\(\s*(--[\w-]+)\s*\)(.*)$/s;
const NUMERIC_CHANNELS = /^\s*([\d.]+%?)(\s*,\s*|\s+)([\d.]+%?)\2([\d.]+%?)\s*([,/].*)?$/s;

export const derivedVarName = (name: string, role: ColorRole): string => `--dusk-${role}${name}`;
export const derivedRgbVarName = (name: string, role: ColorRole): string => `--dusk-${role}-rgb${name}`;

const findClosingParen = (value: string, open: number): number => {
  let depth = 0;
  let quote: string | null = null;
  for (let i = open; i < value.length; i++) {
    const char = value[i];
    if (quote) {
      if (char === '\\') i++;
      else if (char === quote) quote = null;
      continue;
    }
    if (char === '"' || char === "'") quote = char;
    else if (char === '(') depth++;
    else if (char === ')' && --depth === 0) return i;
  }
  return value.length - 1;
};

const splitTopLevelComma = (value: string): [string, string | undefined] => {
  let depth = 0;
  for (let i = 0; i < value.length; i++) {
    const char = value[i];
    if (char === '(') depth++;
    else if (char === ')') depth--;
    else if (char === ',' && depth === 0) return [value.slice(0, i), value.slice(i + 1)];
  }
  return [value, undefined];
};

const transformVar = (inner: string, role: ColorRole, ctx: TransformContext): string => {
  const [name = '', fallback] = splitTopLevelComma(inner);
  const varName = name.trim();
  if (!varName.startsWith('--')) return `var(${inner})`;
  const original = fallback === undefined ? `var(${varName})` : `var(${varName},${transformValue(fallback, role, ctx)})`;
  return `var(${derivedVarName(varName, role)}, ${original})`;
};

const mapToString = (color: Rgba, role: ColorRole, ctx: TransformContext): string => formatRgb(ctx.map(color, role));

const transformColorFunction = (name: string, inner: string, raw: string, role: ColorRole, ctx: TransformContext): string => {
  if (!inner.includes('var(')) {
    const color = parseColor(raw) ?? ctx.resolve(raw);
    return color ? mapToString(color, role, ctx) : raw;
  }
  if (name !== 'rgb' && name !== 'rgba') return raw;
  const single = SINGLE_VAR.exec(inner);
  if (single) {
    const varName = single[1] ?? '';
    return `${name}(var(${derivedRgbVarName(varName, role)}, var(${varName}))${single[2] ?? ''})`;
  }
  const numeric = NUMERIC_CHANNELS.exec(inner);
  if (!numeric) return raw;
  const color = parseColor(`rgb(${numeric[1]} ${numeric[3]} ${numeric[4]})`);
  if (!color) return raw;
  const mapped = ctx.map(color, role);
  const channels = [mapped.r, mapped.g, mapped.b].map(Math.round);
  const rest = numeric[5]?.trim();
  if (!rest) return `rgb(${channels.join(' ')})`;
  if (rest.startsWith(',')) return `rgba(${channels.join(', ')}${rest})`;
  return `rgb(${channels.join(' ')} ${rest})`;
};

const isIdentChar = (char: string | undefined): boolean => char !== undefined && /[\w-]/.test(char);

export const transformValue = (value: string, role: ColorRole, ctx: TransformContext): string => {
  let out = '';
  let i = 0;
  while (i < value.length) {
    const char = value[i] ?? '';
    if (char === '"' || char === "'") {
      let end = i + 1;
      while (end < value.length && value[end] !== char) end += value[end] === '\\' ? 2 : 1;
      out += value.slice(i, end + 1);
      i = end + 1;
      continue;
    }
    if (char === '#' && !isIdentChar(value[i - 1])) {
      let end = i + 1;
      while (end < value.length && /[0-9a-f]/i.test(value[end] ?? '')) end++;
      const raw = value.slice(i, end);
      const color = isIdentChar(value[end]) ? null : parseColor(raw);
      out += color ? mapToString(color, role, ctx) : raw;
      i = end;
      continue;
    }
    if (/[a-z_-]/i.test(char) && !isIdentChar(value[i - 1])) {
      let end = i;
      while (isIdentChar(value[end])) end++;
      const ident = value.slice(i, end);
      const lower = ident.toLowerCase();
      if (value[end] === '(') {
        const close = findClosingParen(value, end);
        const inner = value.slice(end + 1, close);
        const raw = value.slice(i, close + 1);
        if (lower === 'var') out += transformVar(inner, role, ctx);
        else if (COLOR_FUNCTIONS.has(lower)) out += transformColorFunction(lower, inner, raw, role, ctx);
        else if (RAW_FUNCTIONS.has(lower)) out += raw;
        else out += `${ident}(${transformValue(inner, role, ctx)})`;
        i = close + 1;
        continue;
      }
      const named = NAMED_COLORS[lower] !== undefined ? parseColor(lower) : null;
      out += named ? mapToString(named, role, ctx) : ident;
      i = end;
      continue;
    }
    out += char;
    i++;
  }
  return out;
};

export const hasColorContent = (value: string): boolean => {
  const probe: TransformContext = { map: (color) => ({ ...color, r: (color.r + 1) % 256 }), resolve: () => null };
  return transformValue(value, ColorRole.Text, probe) !== value;
};

export type DerivedDeclaration = { name: string; value: string };

export const deriveCustomProperty = (name: string, value: string, ctx: TransformContext): DerivedDeclaration[] => {
  const result: DerivedDeclaration[] = [];
  const triplet = RGB_TRIPLET.exec(value);
  for (const role of Object.values(ColorRole)) {
    if (triplet) {
      const color: Rgba = { r: Number(triplet[1]), g: Number(triplet[3]), b: Number(triplet[4]), a: 1 };
      if (color.r <= 255 && color.g <= 255 && color.b <= 255) {
        const mapped = ctx.map(color, role);
        const separator = triplet[2] ?? ' ';
        result.push({ name: derivedRgbVarName(name, role), value: [mapped.r, mapped.g, mapped.b].map(Math.round).join(separator) });
      }
      continue;
    }
    const transformed = transformValue(value, role, ctx);
    if (transformed !== value) result.push({ name: derivedVarName(name, role), value: transformed });
  }
  return result;
};
