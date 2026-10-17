import { describe, expect, it } from 'vitest';
import { SiteMode } from '../src/shared/enums';
import { DEFAULT_SETTINGS, hostFromUrl, normalizeSettings, toggleSiteMode } from '../src/shared/settings';

describe('normalizeSettings', () => {
  it('falls back to defaults for missing or invalid data', () => {
    expect(normalizeSettings(undefined)).toEqual(DEFAULT_SETTINGS);
    expect(normalizeSettings({ brightness: 'x', contrast: 999, sites: { a: 'bogus', b: SiteMode.Off } })).toEqual({
      ...DEFAULT_SETTINGS,
      contrast: 150,
      sites: { b: SiteMode.Off },
    });
  });
});

describe('toggleSiteMode', () => {
  it('turns a dark site off, then back to automatic, then forces it', () => {
    const off = toggleSiteMode(DEFAULT_SETTINGS, 'a.com', true);
    expect(off.sites['a.com']).toBe(SiteMode.Off);
    const auto = toggleSiteMode(off, 'a.com', false);
    expect(auto.sites['a.com']).toBeUndefined();
    expect(toggleSiteMode(auto, 'a.com', false).sites['a.com']).toBe(SiteMode.Force);
  });
});

describe('hostFromUrl', () => {
  it('returns hostnames only for web and file pages', () => {
    expect(hostFromUrl('https://news.ycombinator.com/item?id=1')).toBe('news.ycombinator.com');
    expect(hostFromUrl('file:///Users/x/a.html')).toBe('file://');
    expect(hostFromUrl('chrome://extensions')).toBeNull();
    expect(hostFromUrl(undefined)).toBeNull();
  });
});
