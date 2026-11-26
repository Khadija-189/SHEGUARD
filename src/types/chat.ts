export type ChatLanguage = 'en' | 'ur' | 'ur-roman';

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  language: ChatLanguage;
  source: 'proxy' | 'local-demo';
  createdAt: string;
}
