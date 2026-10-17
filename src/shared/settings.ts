import { SiteMode, StorageKey, UrlProtocol } from './enums';

export type Settings = {
  enabled: boolean;
  brightness: number;
  contrast: number;
  warmth: number;
  sites: Record<string, SiteMode>;
};

export type Tuning = Pick<Settings, 'brightness' | 'contrast' | 'warmth'>;

export const DEFAULT_SETTINGS: Settings = {
  enabled: true,
  brightness: 100,
  contrast: 100,
  warmth: 0,
  sites: {},
};

export const TUNING_LIMITS = {
  brightness: { min: 50, max: 150 },
  contrast: { min: 50, max: 150 },
  warmth: { min: 0, max: 100 },
} as const;

const clamp = (value: unknown, min: number, max: number, fallback: number): number => {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, value));
};

const isSiteMode = (value: unknown): value is SiteMode =>
  Object.values(SiteMode).includes(value as SiteMode);

export const normalizeSettings = (raw: unknown): Settings => {
  const input = (raw && typeof raw === 'object' ? raw : {}) as Partial<Settings>;
  const sites: Record<string, SiteMode> = {};
  if (input.sites && typeof input.sites === 'object') {
    for (const [host, mode] of Object.entries(input.sites)) {
      if (isSiteMode(mode)) sites[host] = mode;
    }
  }
  return {
    enabled: typeof input.enabled === 'boolean' ? input.enabled : DEFAULT_SETTINGS.enabled,
    brightness: clamp(input.brightness, TUNING_LIMITS.brightness.min, TUNING_LIMITS.brightness.max, DEFAULT_SETTINGS.brightness),
    contrast: clamp(input.contrast, TUNING_LIMITS.contrast.min, TUNING_LIMITS.contrast.max, DEFAULT_SETTINGS.contrast),
    warmth: clamp(input.warmth, TUNING_LIMITS.warmth.min, TUNING_LIMITS.warmth.max, DEFAULT_SETTINGS.warmth),
    sites,
  };
};

export const loadSettings = async (): Promise<Settings> => {
  const stored = await chrome.storage.local.get(StorageKey.Settings);
  return normalizeSettings(stored[StorageKey.Settings]);
};

export const saveSettings = async (settings: Settings): Promise<void> => {
  await chrome.storage.local.set({ [StorageKey.Settings]: settings });
};

export const toggleSiteMode = (settings: Settings, host: string, currentlyDark: boolean): Settings => {
  const sites = { ...settings.sites };
  if (currentlyDark) sites[host] = SiteMode.Off;
  else if (sites[host] === SiteMode.Off) delete sites[host];
  else sites[host] = SiteMode.Force;
  return { ...settings, sites };
};

export const hostFromUrl = (url: string | undefined): string | null => {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    if (parsed.protocol === UrlProtocol.File) return `${UrlProtocol.File}//`;
    if (parsed.protocol !== UrlProtocol.Http && parsed.protocol !== UrlProtocol.Https) return null;
    return parsed.hostname;
  } catch {
    return null;
  }
};
