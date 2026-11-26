import type { ChatLanguage } from './chat';

/** Stored in LocalStorage only. */
export interface Settings {
  language: ChatLanguage;
  /** 3-30, default 5 */
  sosCountdownSeconds: number;
  testModeEnabled: boolean;
  checkInIntervalMinutes: number;
  /** default false */
  saveConversations: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  language: 'en',
  sosCountdownSeconds: 5,
  testModeEnabled: false,
  checkInIntervalMinutes: 15,
  saveConversations: false,
};
