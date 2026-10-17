import { CommandName, EngineState, MessageType, SiteMode, StorageKey } from '../shared/enums';
import type { FetchCssRequest, FetchCssResponse, StatusResponse } from '../shared/messages';
import { DEFAULT_SETTINGS, hostFromUrl, loadSettings, saveSettings, toggleSiteMode } from '../shared/settings';

const MAX_CSS_BYTES = 5 * 1024 * 1024;
const FETCH_TIMEOUT_MS = 10_000;

chrome.runtime.onInstalled.addListener(async () => {
  const stored = await chrome.storage.local.get(StorageKey.Settings);
  if (!stored[StorageKey.Settings]) await saveSettings(DEFAULT_SETTINGS);
});

const isFetchCssRequest = (message: unknown): message is FetchCssRequest =>
  typeof message === 'object' &&
  message !== null &&
  (message as FetchCssRequest).type === MessageType.FetchCss &&
  typeof (message as FetchCssRequest).url === 'string';

const fetchStylesheet = async (url: string): Promise<FetchCssResponse> => {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return { ok: false };
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return { ok: false };
  try {
    const response = await fetch(parsed, {
      credentials: 'omit',
      cache: 'force-cache',
      referrerPolicy: 'no-referrer',
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
    const type = response.headers.get('content-type') ?? '';
    const length = Number(response.headers.get('content-length') ?? 0);
    if (!response.ok || !/text\/css/i.test(type) || length > MAX_CSS_BYTES) return { ok: false };
    const text = await response.text();
    return text.length > MAX_CSS_BYTES ? { ok: false } : { ok: true, text };
  } catch {
    return { ok: false };
  }
};

chrome.runtime.onMessage.addListener((message: unknown, sender, sendResponse) => {
  if (sender.id !== chrome.runtime.id || !sender.tab || !isFetchCssRequest(message)) return false;
  void fetchStylesheet(message.url).then(sendResponse);
  return true;
});

const getTabState = async (tabId: number): Promise<EngineState> => {
  try {
    const status = (await chrome.tabs.sendMessage(tabId, { type: MessageType.GetStatus }, { frameId: 0 })) as StatusResponse | undefined;
    return status?.state ?? EngineState.Inactive;
  } catch {
    return EngineState.Inactive;
  }
};

chrome.commands.onCommand.addListener(async (command, tab) => {
  if (command !== CommandName.ToggleSite || !tab?.id) return;
  const host = hostFromUrl(tab.url);
  if (!host) return;
  const settings = await loadSettings();
  if (!settings.enabled) {
    const sites = { ...settings.sites };
    if (sites[host] === SiteMode.Off) delete sites[host];
    await saveSettings({ ...settings, enabled: true, sites });
    return;
  }
  const state = await getTabState(tab.id);
  await saveSettings(toggleSiteMode(settings, host, state === EngineState.Active));
});
