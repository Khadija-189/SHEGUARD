import { useEffect, useRef, useState, type FormEvent } from 'react';
import ChatWindow, { type UiMessage } from '../components/girlAi/ChatWindow';
import TopicSuggestions from '../components/girlAi/TopicSuggestions';
import HelpMeDecideModal from '../components/girlAi/HelpMeDecideModal';
import { isProxyAvailable, sendMessage } from '../services/girlAiService';
import { LOCAL_DEMO_LABEL } from '../services/localDemoReplies';
import { ensureSeeded, listServiceEntries } from '../services/resourceAdminService';
import type { ChatMessage } from '../types';
import {
  isSavingEnabled,
  loadConversation,
  persistConversation,
  setSavingEnabled,
} from '../services/conversationStore';

const PROXY_LABEL = 'AI via proxy';
const newId = () => `${Date.now()}-${Math.random().toString(36).slice(2)}`;

export default function GirlAiPage() {
  const [messages, setMessages] = useState<UiMessage[]>(() => loadConversation());
  const [saving, setSaving] = useState(isSavingEnabled());
  const [input, setInput] = useState('');
  const [typing, setTyping] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [proxy, setProxy] = useState(false);
  const busy = useRef(false);

  useEffect(() => {
    let alive = true;
    void isProxyAvailable().then((ok) => alive && setProxy(ok));
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    persistConversation(messages);
  }, [messages]);

  useEffect(() => {
    const sync = () => setSaving(isSavingEnabled());
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, []);

  function toggleSaving(on: boolean) {
    setSavingEnabled(on);
    setSaving(on);
    if (on) persistConversation(messages);
  }

  async function send(text: string) {
    const trimmed = text.trim();
    if (!trimmed || busy.current) return;
    busy.current = true;
    const userMsg: UiMessage = {
      id: newId(),
      role: 'user',
      content: trimmed,
      language: 'en',
      source: 'local-demo',
      createdAt: new Date().toISOString(),
    };
    const history = messages.map((m) => ({ role: m.role, content: m.content }));
    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setTyping(true);
    try {
      let crisis: Array<{ name: string; number: string }> = [];
      try {
        await ensureSeeded();
        crisis = (await listServiceEntries())
          .filter((e) => e.verificationStatus === 'verified')
          .map((e) => ({ name: e.name, number: e.number }));
      } catch {
        crisis = [];
      }
      const reply = await sendMessage(trimmed, history, crisis);
      const assistant: UiMessage = {
        id: newId(),
        role: 'assistant',
        content: reply.content,
        language: reply.language,
        source: reply.source,
        createdAt: new Date().toISOString(),
        showEmergencyActions: reply.flags.danger || reply.flags.selfHarm || reply.flags.abuse,
      };
      setMessages((prev) => [...prev, assistant]);
      setProxy(reply.source === 'proxy');
    } finally {
      setTyping(false);
      busy.current = false;
    }
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    void send(input);
  }

  return (
    <main className="space-y-4">
      <h1 className="text-2xl font-bold">Girl AI — Your Personal Support Companion</h1>
      <p>A safe space to talk, understand and find support.</p>
      <p role="status" data-testid="mode-label" className="text-sm font-semibold">
        Mode: {proxy ? PROXY_LABEL : LOCAL_DEMO_LABEL}
      </p>
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          data-testid="save-conversations-toggle"
          checked={saving}
          onChange={(e) => toggleSaving(e.target.checked)}
        />
        Save conversations on this device (off by default)
      </label>
      <TopicSuggestions onPick={(t) => void send(t)} disabled={typing} />
      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => setModalOpen(true)}
          className="rounded-lg bg-pink-600 px-4 py-2 font-bold text-white"
        >
          I Don't Know What To Do
        </button>
        <button
          type="button"
          onClick={() => setMessages([])}
          className="rounded-lg border border-plum-700 px-4 py-2"
        >
          Clear chat
        </button>
      </div>
      <ChatWindow messages={messages as (UiMessage & ChatMessage)[]} typing={typing} />
      <form onSubmit={onSubmit} className="flex gap-2">
        <label htmlFor="girl-ai-input" className="sr-only">
          Your message
        </label>
        <input
          id="girl-ai-input"
          value={input}
          maxLength={2000}
          onChange={(e) => setInput(e.target.value)}
          className="flex-1 rounded-lg border border-plum-700 bg-white px-3 py-2"
        />
        <button type="submit" disabled={typing} className="rounded-lg bg-plum-700 px-4 py-2 font-semibold text-white">
          Send
        </button>
      </form>
      <HelpMeDecideModal open={modalOpen} onClose={() => setModalOpen(false)} onChoose={(p) => void send(p)} />
    </main>
  );
}
