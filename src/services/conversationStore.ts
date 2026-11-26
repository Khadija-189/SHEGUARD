import { getItem, getSettings, removeItem, saveSettings, setItem } from '../store/localStorage';
import type { UiMessage } from '../components/girlAi/ChatWindow';

export const CONVERSATION_KEY = 'sheguard.conversation';

export function isSavingEnabled(): boolean {
  return getSettings().saveConversations === true;
}

export function setSavingEnabled(on: boolean): void {
  saveSettings({ saveConversations: on });
  if (!on) removeItem(CONVERSATION_KEY);
}

/** Persists only when saveConversations is true; otherwise clears nothing and stores nothing. */
export function persistConversation(messages: UiMessage[]): void {
  if (!isSavingEnabled()) return;
  if (messages.length === 0) removeItem(CONVERSATION_KEY);
  else setItem(CONVERSATION_KEY, messages);
}

export function loadConversation(): UiMessage[] {
  if (!isSavingEnabled()) return [];
  return getItem<UiMessage[]>(CONVERSATION_KEY, []);
}
