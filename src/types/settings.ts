import type { ChatLanguage } from './chat';

/** Stored in LocalStorage only. */
export interface Settings {
  language: ChatLanguage;
  /** Optional pocket-tap protection before an SOS is sent: 0 (Off, default), 3, 5 or 10 seconds. */
  sosCountdown: 0 | 3 | 5 | 10;
  testModeEnabled: boolean;
  checkInIntervalMinutes: number;
  /** default false */
  saveConversations: boolean;
  /** Name used in SOS messages so contacts know who is asking. Empty = generic. */
  sosName: string;
}

export const DEFAULT_SETTINGS: Settings = {
  language: 'en',
  sosCountdown: 0,
  testModeEnabled: false,
  checkInIntervalMinutes: 15,
  saveConversations: false,
  sosName: '',
};
