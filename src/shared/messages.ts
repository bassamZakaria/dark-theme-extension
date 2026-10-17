import type { EngineState, MessageType } from './enums';

export type FetchCssRequest = { type: MessageType.FetchCss; url: string };
export type FetchCssResponse = { ok: true; text: string } | { ok: false };
export type StatusRequest = { type: MessageType.GetStatus };
export type StatusResponse = { state: EngineState; host: string | null };
