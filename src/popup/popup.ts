import { CommandName, EngineState, MessageType, SiteMode, StorageKey } from '../shared/enums';
import type { StatusResponse } from '../shared/messages';
import { DEFAULT_SETTINGS, hostFromUrl, loadSettings, normalizeSettings, saveSettings, type Settings } from '../shared/settings';

enum TuningField {
  Brightness = 'brightness',
  Contrast = 'contrast',
  Warmth = 'warmth',
}

const byId = <T extends HTMLElement>(id: string): T => {
  const element = document.getElementById(id);
  if (!element) throw new Error(`Missing #${id}`);
  return element as T;
};

const enabledInput = byId<HTMLInputElement>('enabled');
const hostLabel = byId<HTMLParagraphElement>('host');
const statusLabel = byId<HTMLParagraphElement>('status');
const siteButton = byId<HTMLButtonElement>('site-toggle');
const tuningFieldset = byId<HTMLFieldSetElement>('tuning');
const resetButton = byId<HTMLButtonElement>('reset');
const shortcutLabel = byId<HTMLSpanElement>('shortcut');

let settings: Settings = DEFAULT_SETTINGS;
let host: string | null = null;
let tabId: number | undefined;
let pageState = EngineState.Inactive;

const STATUS_TEXT: Record<EngineState, string> = {
  [EngineState.Active]: 'Dark theme is on for this site.',
  [EngineState.StandingBy]: 'This site is already dark, so Dusk is leaving it alone.',
  [EngineState.Inactive]: 'Dark theme is off for this site.',
};

const readPageState = async (): Promise<EngineState> => {
  if (tabId === undefined) return EngineState.Inactive;
  try {
    const status = (await chrome.tabs.sendMessage(tabId, { type: MessageType.GetStatus }, { frameId: 0 })) as StatusResponse | undefined;
    return status?.state ?? EngineState.Inactive;
  } catch {
    return EngineState.Inactive;
  }
};

const siteButtonLabel = (): string | null => {
  if (!host || !settings.enabled) return null;
  if (pageState === EngineState.Active) return 'Turn off for this site';
  if (pageState === EngineState.StandingBy) return 'Force dark theme anyway';
  if (settings.sites[host] === SiteMode.Off) return 'Turn on for this site';
  return null;
};

const render = (): void => {
  enabledInput.checked = settings.enabled;
  tuningFieldset.disabled = !settings.enabled;
  for (const field of Object.values(TuningField)) {
    byId<HTMLInputElement>(field).value = String(settings[field]);
    byId<HTMLOutputElement>(`${field}-value`).value = `${settings[field]}%`;
  }
  if (!host) {
    hostLabel.textContent = 'This page';
    statusLabel.textContent = 'Chrome doesn’t let extensions change this kind of page.';
  } else {
    hostLabel.textContent = host;
    statusLabel.textContent = settings.enabled ? STATUS_TEXT[pageState] : 'Dusk is turned off everywhere.';
  }
  const label = siteButtonLabel();
  siteButton.hidden = label === null;
  siteButton.textContent = label ?? '';
};

const SAVE_DELAY_MS = 120;
let saveTimer = 0;

const update = (next: Settings, delay = 0): void => {
  settings = next;
  render();
  clearTimeout(saveTimer);
  saveTimer = window.setTimeout(() => void saveSettings(settings), delay);
};

const refreshState = async (): Promise<void> => {
  pageState = await readPageState();
  render();
};

enabledInput.addEventListener('change', () => {
  update({ ...settings, enabled: enabledInput.checked });
});

siteButton.addEventListener('click', () => {
  if (!host) return;
  const sites = { ...settings.sites };
  if (pageState === EngineState.Active) sites[host] = SiteMode.Off;
  else if (pageState === EngineState.StandingBy) sites[host] = SiteMode.Force;
  else delete sites[host];
  update({ ...settings, sites });
});

for (const field of Object.values(TuningField)) {
  byId<HTMLInputElement>(field).addEventListener('input', (event) => {
    const value = Number((event.target as HTMLInputElement).value);
    update(normalizeSettings({ ...settings, [field]: value }), SAVE_DELAY_MS);
  });
}

resetButton.addEventListener('click', () => {
  update({
    ...settings,
    brightness: DEFAULT_SETTINGS.brightness,
    contrast: DEFAULT_SETTINGS.contrast,
    warmth: DEFAULT_SETTINGS.warmth,
  });
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local' || !changes[StorageKey.Settings]) return;
  settings = normalizeSettings(changes[StorageKey.Settings].newValue);
  window.setTimeout(() => void refreshState(), 150);
});

const init = async (): Promise<void> => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  tabId = tab?.id;
  host = hostFromUrl(tab?.url);
  settings = await loadSettings();
  const commands = await chrome.commands.getAll();
  const shortcut = commands.find((command) => command.name === CommandName.ToggleSite)?.shortcut;
  shortcutLabel.textContent = shortcut ? `Shortcut: ${shortcut} toggles this site` : '';
  await refreshState();
};

void init();
