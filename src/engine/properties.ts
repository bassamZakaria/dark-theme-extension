import { ColorRole } from '../shared/enums';

export type Shorthand = { name: string; role: ColorRole; longhands: readonly string[] };

const PHYSICAL_BORDER_COLORS = ['border-top-color', 'border-right-color', 'border-bottom-color', 'border-left-color'] as const;
const LOGICAL_BORDER_COLORS = [
  'border-block-start-color',
  'border-block-end-color',
  'border-inline-start-color',
  'border-inline-end-color',
] as const;

export const BACKGROUND_SHORTHAND = 'background';
export const BACKGROUND_COLOR = 'background-color';
export const BACKGROUND_IMAGE = 'background-image';

export const SHORTHANDS: readonly Shorthand[] = [
  { name: BACKGROUND_SHORTHAND, role: ColorRole.Background, longhands: [BACKGROUND_COLOR, BACKGROUND_IMAGE] },
  { name: 'border', role: ColorRole.Border, longhands: PHYSICAL_BORDER_COLORS },
  { name: 'border-color', role: ColorRole.Border, longhands: PHYSICAL_BORDER_COLORS },
  { name: 'border-top', role: ColorRole.Border, longhands: ['border-top-color'] },
  { name: 'border-right', role: ColorRole.Border, longhands: ['border-right-color'] },
  { name: 'border-bottom', role: ColorRole.Border, longhands: ['border-bottom-color'] },
  { name: 'border-left', role: ColorRole.Border, longhands: ['border-left-color'] },
  { name: 'border-block', role: ColorRole.Border, longhands: LOGICAL_BORDER_COLORS.slice(0, 2) },
  { name: 'border-inline', role: ColorRole.Border, longhands: LOGICAL_BORDER_COLORS.slice(2) },
  { name: 'border-block-color', role: ColorRole.Border, longhands: LOGICAL_BORDER_COLORS.slice(0, 2) },
  { name: 'border-inline-color', role: ColorRole.Border, longhands: LOGICAL_BORDER_COLORS.slice(2) },
  { name: 'border-block-start', role: ColorRole.Border, longhands: ['border-block-start-color'] },
  { name: 'border-block-end', role: ColorRole.Border, longhands: ['border-block-end-color'] },
  { name: 'border-inline-start', role: ColorRole.Border, longhands: ['border-inline-start-color'] },
  { name: 'border-inline-end', role: ColorRole.Border, longhands: ['border-inline-end-color'] },
  { name: 'outline', role: ColorRole.Border, longhands: ['outline-color'] },
  { name: 'column-rule', role: ColorRole.Border, longhands: ['column-rule-color'] },
  { name: 'text-decoration', role: ColorRole.Text, longhands: ['text-decoration-color'] },
];

export const LONGHANDS: ReadonlyMap<string, ColorRole> = new Map<string, ColorRole>([
  [BACKGROUND_COLOR, ColorRole.Background],
  [BACKGROUND_IMAGE, ColorRole.Background],
  ['color', ColorRole.Text],
  ['fill', ColorRole.Text],
  ['stroke', ColorRole.Text],
  ['caret-color', ColorRole.Text],
  ['text-decoration-color', ColorRole.Text],
  ['text-emphasis-color', ColorRole.Text],
  ['-webkit-text-fill-color', ColorRole.Text],
  ['-webkit-text-stroke-color', ColorRole.Text],
  ['outline-color', ColorRole.Border],
  ['column-rule-color', ColorRole.Border],
  ['accent-color', ColorRole.Border],
  ...PHYSICAL_BORDER_COLORS.map((name): [string, ColorRole] => [name, ColorRole.Border]),
  ...LOGICAL_BORDER_COLORS.map((name): [string, ColorRole] => [name, ColorRole.Border]),
]);

export const roleForProperty = (name: string): ColorRole | undefined =>
  LONGHANDS.get(name) ?? SHORTHANDS.find((shorthand) => shorthand.name === name)?.role;

export const IMAGE_REFERENCE = /url\(|image-set\(|image\(|element\(|cross-fade\(|src\(/i;

export const URL_CAPABLE_PROPERTIES: ReadonlySet<string> = new Set([BACKGROUND_SHORTHAND, BACKGROUND_IMAGE, 'fill', 'stroke']);

export const mayRequestResource = (name: string, value: string): boolean =>
  IMAGE_REFERENCE.test(value) || (URL_CAPABLE_PROPERTIES.has(name) && value.includes('var('));
