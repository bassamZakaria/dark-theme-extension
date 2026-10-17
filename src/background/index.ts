import { CommandName, EngineState, MessageType, SiteMode, StorageKey } from '../shared/enums';
import type { FetchCssRequest, FetchCssResponse, StatusResponse } from '../shared/messages';
import { isStylesheetFetchAllowed } from '../shared/network';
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

const readCapped = async (response: Response): Promise<string | null> => {
  const reader = response.body?.getReader();
  if (!reader) return null;
  const decoder = new TextDecoder();
  let total = 0;
  let text = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return text + decoder.decode();
    total += value.byteLength;
    if (total > MAX_CSS_BYTES) {
      await reader.cancel();
      return null;
    }
    text += decoder.decode(value, { stream: true });
  }
};

const fetchStylesheet = async (url: string, frameUrl: string | undefined): Promise<FetchCssResponse> => {
  if (!isStylesheetFetchAllowed(url, frameUrl)) return { ok: false };
  try {
    const response = await fetch(url, {
      credentials: 'omit',
      cache: 'no-store',
      referrerPolicy: 'no-referrer',
      redirect: 'error',
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
    const type = response.headers.get('content-type') ?? '';
    if (!response.ok || !/text\/css/i.test(type)) return { ok: false };
    const text = await readCapped(response);
    return text === null ? { ok: false } : { ok: true, text };
  } catch {
    return { ok: false };
  }
};

chrome.runtime.onMessage.addListener((message: unknown, sender, sendResponse) => {
  if (sender.id !== chrome.runtime.id || !sender.tab || !isFetchCssRequest(message)) return false;
  void (async () => sendResponse(await fetchStylesheet(message.url, sender.origin ?? sender.url)))();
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
