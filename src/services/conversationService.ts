import { apiDelete, apiGet, apiPatch, type ApiClientResult } from './apiClient';
import { getConsents, setConsent } from './accountService';

export interface ConversationSummary {
  id: string;
  title: string;
  createdAt: string;
}
export interface StoredMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  source: string;
  createdAt: string;
}

export const listConversations = (): Promise<ApiClientResult<{ conversations: ConversationSummary[] }>> => apiGet('/api/conversations');
export const getConversationMessages = (
  id: string,
  offset = 0,
): Promise<ApiClientResult<{ messages: StoredMessage[]; total: number; nextOffset: number | null }>> =>
  apiGet(`/api/conversations/${encodeURIComponent(id)}/messages?limit=100&offset=${offset}`);
export const renameConversation = (id: string, title: string): Promise<ApiClientResult<{ conversation: ConversationSummary }>> =>
  apiPatch(`/api/conversations/${encodeURIComponent(id)}`, { title });
export const deleteConversation = (id: string): Promise<ApiClientResult<void>> => apiDelete(`/api/conversations/${encodeURIComponent(id)}`);
export const deleteAllConversations = (): Promise<ApiClientResult<{ deleted: number }>> => apiDelete('/api/conversations');

/** True only when the signed-in user's newest conversation_history consent is granted (default: off). */
export async function hasHistoryConsent(): Promise<boolean> {
  const res = await getConsents();
  return res.ok && res.data.consents.some((c) => c.purpose === 'conversation_history' && c.state === 'granted');
}
export async function setHistoryConsent(granted: boolean): Promise<boolean> {
  return (await setConsent('conversation_history', granted)).ok;
}
