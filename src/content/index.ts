import { EngineState, MessageType, SiteMode, StorageArea, StorageKey } from '../shared/enums';
import type { FetchCssResponse, StatusResponse } from '../shared/messages';
import { stripFragment } from '../shared/network';
import { hostFromUrl, loadSettings, normalizeSettings, type Settings } from '../shared/settings';
import { DarkEngine } from '../engine/engine';

const isTopFrame = window === window.top;

const resolveHost = (): string | null => {
  if (isTopFrame) return hostFromUrl(location.href);
  const origins = location.ancestorOrigins;
  return hostFromUrl(origins.length ? origins[origins.length - 1] : location.href);
};

const host = resolveHost();
const failedLinks = new WeakSet<HTMLLinkElement>();
const policyBlocked = new Set<string>();

document.addEventListener(
  'securitypolicyviolation',
  (event) => {
    if (event.disposition !== 'enforce' || !event.effectiveDirective.startsWith('style-src')) return;
    const blocked = stripFragment(event.blockedURI);
    if (blocked) policyBlocked.add(blocked);
  },
  { capture: true },
);

document.addEventListener(
  'error',
  (event) => {
    if (event.target instanceof HTMLLinkElement) failedLinks.add(event.target);
  },
  { capture: true },
);
let engine: DarkEngine | null = null;
let state = EngineState.Inactive;

const fetchCss = async (href: string): Promise<string | null> => {
  const response = (await chrome.runtime.sendMessage({ type: MessageType.FetchCss, url: href })) as FetchCssResponse | undefined;
  return response?.ok ? response.text : null;
};

const apply = (settings: Settings): void => {
  const mode = host ? settings.sites[host] : undefined;
  const shouldRun = settings.enabled && mode !== SiteMode.Off;
  if (!shouldRun) {
    engine?.stop();
    engine = null;
    state = EngineState.Inactive;
    return;
  }
  const tuning = { brightness: settings.brightness, contrast: settings.contrast, warmth: settings.warmth };
  const force = mode === SiteMode.Force;
  if (engine) {
    engine.update(tuning, force);
    return;
  }
  state = EngineState.Active;
  engine = new DarkEngine({
    tuning,
    force,
    isTopFrame,
    failedLinks,
    policyBlocked,
    fetchCss,
    onStateChange: (next) => {
      state = next;
    },
  });
};

if (document.documentElement instanceof HTMLHtmlElement) {
  void (async () => {
    try {
      apply(await loadSettings());
    } catch {
      apply(normalizeSettings(undefined));
    }
  })();

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== StorageArea.Local || !changes[StorageKey.Settings]) return;
    apply(normalizeSettings(changes[StorageKey.Settings].newValue));
  });

  if (isTopFrame) {
    chrome.runtime.onMessage.addListener((message: { type?: MessageType }, _sender, sendResponse) => {
      if (message?.type !== MessageType.GetStatus) return false;
      const response: StatusResponse = { state, host };
      sendResponse(response);
      return false;
    });
  }
}
