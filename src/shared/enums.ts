export enum StorageKey {
  Settings = 'settings',
}

export enum SiteMode {
  Off = 'off',
  Force = 'force',
}

export enum MessageType {
  FetchCss = 'fetch-css',
  GetStatus = 'get-status',
}

export enum CommandName {
  ToggleSite = 'toggle-site',
}

export enum ColorRole {
  Background = 'bg',
  Text = 'text',
  Border = 'border',
}

export enum PageEvent {
  SheetChanged = 'dusk:sheet-changed',
  ShadowAttached = 'dusk:shadow-attached',
}

export enum EngineState {
  Inactive = 'inactive',
  Active = 'active',
  StandingBy = 'standing-by',
}

export enum StorageArea {
  Local = 'local',
}

export enum UrlProtocol {
  Http = 'http:',
  Https = 'https:',
  File = 'file:',
}
