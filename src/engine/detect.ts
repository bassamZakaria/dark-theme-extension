import { parseColor, relativeLuminance, type Rgba } from './color';

const DARK_LUMINANCE = 0.2;
const SAMPLE_POINTS: ReadonlyArray<readonly [number, number]> = [
  [0.5, 0.5],
  [0.25, 0.3],
  [0.75, 0.3],
  [0.25, 0.75],
  [0.75, 0.75],
];

const opaqueBackground = (element: Element | null): Rgba | null => {
  for (let node = element; node; node = node.parentElement) {
    const color = parseColor(getComputedStyle(node).backgroundColor);
    if (color && color.a >= 0.5) return color;
  }
  return null;
};

const canvasColor = (doc: Document): Rgba => {
  const scheme = getComputedStyle(doc.documentElement).colorScheme;
  const dark = scheme.split(/\s+/).includes('dark') && !scheme.split(/\s+/).includes('light');
  return dark ? { r: 0, g: 0, b: 0, a: 1 } : { r: 255, g: 255, b: 255, a: 1 };
};

export const isPageDark = (doc: Document): boolean => {
  const fallback = opaqueBackground(doc.body) ?? opaqueBackground(doc.documentElement) ?? canvasColor(doc);
  const width = doc.documentElement.clientWidth;
  const height = doc.documentElement.clientHeight;
  let dark = 0;
  let total = 0;
  if (width > 0 && height > 0) {
    for (const [x, y] of SAMPLE_POINTS) {
      const element = doc.elementFromPoint(width * x, height * y);
      if (!element) continue;
      const color = opaqueBackground(element) ?? fallback;
      total++;
      if (relativeLuminance(color) < DARK_LUMINANCE) dark++;
    }
  }
  if (total === 0) return relativeLuminance(fallback) < DARK_LUMINANCE;
  return dark > total / 2;
};
