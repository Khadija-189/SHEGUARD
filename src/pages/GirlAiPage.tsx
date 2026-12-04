import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { Button, PageHeader, Badge, FormField, controlClass, focusRing } from '../components/ui';
import { useAuth } from '../store/AuthContext';
import ChatWindow, { type UiMessage } from '../components/girlAi/ChatWindow';
import TopicSuggestions from '../components/girlAi/TopicSuggestions';
import HelpMeDecideModal from '../components/girlAi/HelpMeDecideModal';
import Avatar from '../components/girlAi/Avatar';
import VoiceCallScreen from '../components/girlAi/VoiceCallScreen';
import ImageAttach from '../components/girlAi/ImageAttach';
import MemoryPanel from '../components/girlAi/MemoryPanel';
import ConversationHistoryPanel from '../components/girlAi/ConversationHistoryPanel';
import { parseRememberRequest, proposeMemory, hasMemoryConsent } from '../services/memoryService';
import type { StoredMessage } from '../services/conversationService';
import AiDisclosure from '../components/girlAi/AiDisclosure';
import { Mic, Paperclip, Phone } from 'lucide-react';
import { fallbackNotice, isProxyAvailable, sendMessage } from '../services/girlAiService';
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
  const [notice, setNotice] = useState('');
  const [callOpen, setCallOpen] = useState(false);
  const busy = useRef(false);
  const { status: authStatus } = useAuth();
  const signedIn = authStatus === 'signedIn';
  const [accountSave, setAccountSave] = useState(false);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [historyKey, setHistoryKey] = useState(0);
  const [memoryKey, setMemoryKey] = useState(0);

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

  const note = (content: string): UiMessage => ({
    id: newId(),
    role: 'assistant',
    content,
    language: 'en',
    source: 'local-demo',
    createdAt: new Date().toISOString(),
    note: true,
  });

  /** "remember that ..." creates a memory PROPOSAL only. Nothing is remembered until it is approved in the panel. */
  async function handleRemember(userMsg: UiMessage, remember: { text: string; category: Parameters<typeof proposeMemory>[0] }) {
    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    if (!signedIn) {
      setMessages((prev) => [...prev, note('To remember things, please sign in first. While you are signed out I remember nothing between chats.')]);
      return;
    }
    if (!(await hasMemoryConsent())) {
      setMessages((prev) => [...prev, note('Memory is off. Turn on “Let Girl AI remember things I approve” in “What Girl AI remembers” below, then ask again.')]);
      return;
    }
    const res = await proposeMemory(remember.category, remember.text);
    setMessages((prev) => [
      ...prev,
      note(
        res.ok
          ? 'I added this as a suggestion. I will not remember it until you approve it in “What Girl AI remembers” below.'
          : 'I could not save that suggestion. Nothing was remembered.',
      ),
    ]);
    if (res.ok) setMemoryKey((k) => k + 1);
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
    const history = messages.filter((m) => !m.note).map((m) => ({ role: m.role, content: m.content }));
    const remember = parseRememberRequest(trimmed);
    if (remember) {
      try {
        await handleRemember(userMsg, remember);
      } finally {
        busy.current = false;
      }
      return;
    }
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
      const saveOpts = signedIn && accountSave ? { save: true, ...(conversationId ? { conversationId } : {}) } : undefined;
      const reply = await sendMessage(trimmed, history, crisis, saveOpts);
      if (reply.saved && reply.conversationId) {
        if (reply.conversationId !== conversationId) setHistoryKey((k) => k + 1);
        setConversationId(reply.conversationId);
      }
      if (reply.saveReason === 'consent_not_granted') setAccountSave(false);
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
      const base = reply.source === 'proxy' ? '' : fallbackNotice(reply.fallbackReason, reply.retryAfterSeconds);
      const saveNote =
        signedIn && accountSave && !reply.saved ? 'This reply was not saved to your account (only connected-AI replies are saved).' : '';
      setNotice([base, saveNote].filter(Boolean).join(' '));
    } finally {
      setTyping(false);
      busy.current = false;
    }
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    void send(input);
  }

  function openPast(id: string, stored: StoredMessage[]) {
    setConversationId(id);
    setMessages(
      stored.map((m) => ({ id: m.id, role: m.role, content: m.content, language: 'en', source: 'proxy', createdAt: m.createdAt })),
    );
  }

  function onAnalysis(analysis: string) {
    setMessages((prev) => [
      ...prev,
      {
        id: newId(),
        role: 'assistant',
        content: `Image description (automatic, may be wrong): ${analysis}`,
        language: 'en',
        source: 'proxy',
        createdAt: new Date().toISOString(),
      },
    ]);
  }

  return (
    <main className="space-y-4">
      <PageHeader title="Girl AI — Your Personal Support Companion" description="A safe space to talk, understand and find support." />
      <section aria-label="Girl AI companion" className="bg-brand-gradient flex items-center gap-4 rounded-[1.5rem] p-4 text-white shadow-lift">
        <Avatar state="idle" size={96} />
        <div className="min-w-0 space-y-2">
          <p className="text-sm text-brand-50">Prefer to talk? Start a voice chat. Text chat below always works.</p>
          <Button variant="secondary" onClick={() => setCallOpen(true)} data-testid="voice-call-button">
            <Phone aria-hidden="true" className="me-2 h-4 w-4" />
            Voice call
          </Button>
        </div>
      </section>
      <p role="status" data-testid="mode-label" className="text-sm font-semibold text-brand-800">
        <Badge variant={proxy ? 'success' : 'neutral'}>Mode: {proxy ? PROXY_LABEL : LOCAL_DEMO_LABEL}</Badge>
      </p>
      {proxy && <AiDisclosure variant="girlAi" />}
      {notice && (
        <p role="status" data-testid="mode-notice" className="text-sm text-neutral-700">
          {notice}
        </p>
      )}
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          className={`h-5 w-5 shrink-0 accent-brand-700 ${focusRing}`}
          data-testid="save-conversations-toggle"
          checked={saving}
          onChange={(e) => toggleSaving(e.target.checked)}
        />
        Save conversations on this device (off by default)
      </label>
      <p className="text-sm">
        <Link to="/cycle" className={`font-semibold text-brand-700 underline ${focusRing}`}>
          Cycle tracker
        </Link>{' '}
        (private; you choose whether Girl AI sees a short summary)
      </p>
      <TopicSuggestions onPick={(t) => void send(t)} disabled={typing} />
      <div className="flex flex-wrap gap-2">
        <Button variant="danger" onClick={() => setModalOpen(true)}>
          I Don't Know What To Do
        </Button>
        <Button
          variant="secondary"
          onClick={() => {
            setMessages([]);
            setConversationId(null);
          }}
        >
          Clear chat
        </Button>
      </div>
      <ChatWindow messages={messages as (UiMessage & ChatMessage)[]} typing={typing} />
      <form onSubmit={onSubmit} className="flex items-end gap-2 rounded-[1.5rem] border border-brand-900/5 bg-white p-3 shadow-card">
        <a href="#image-section" aria-label="Attach a picture" className={`mb-1 flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-brand-700 hover:bg-blush-100 ${focusRing}`}>
          <Paperclip aria-hidden="true" className="h-5 w-5" />
        </a>
        <div className="min-w-0 flex-1">
          <FormField label="Your message">
            <input id="girl-ai-input" value={input} maxLength={2000} onChange={(e) => setInput(e.target.value)} className={controlClass} />
          </FormField>
        </div>
        <button type="button" onClick={() => setCallOpen(true)} aria-label="Start voice chat" className={`mb-1 flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-brand-700 hover:bg-blush-100 ${focusRing}`}>
          <Mic aria-hidden="true" className="h-5 w-5" />
        </button>
        <Button type="submit" disabled={typing} className="mb-1">
          Send
        </Button>
      </form>
      <section aria-label="Attach an image" className="rounded-card bg-white p-3 text-brand-800 shadow-card" id="image-section" data-testid="image-section">
        <h2 className="mb-2 text-lg font-bold">Show Girl AI a picture</h2>
        {signedIn ? (
          <ImageAttach question={input} onAnalysis={onAnalysis} disabled={typing} />
        ) : (
          <p className="text-sm" data-testid="image-signed-out">Sign in to attach an image. Image analysis needs an account and your consent.</p>
        )}
      </section>
      <ConversationHistoryPanel
        enabled={accountSave}
        onEnabledChange={setAccountSave}
        activeId={conversationId}
        refreshKey={historyKey}
        onOpen={openPast}
        onClosed={(id) => {
          if (id === 'all' || id === conversationId) {
            setConversationId(null);
            setMessages([]);
          }
        }}
      />
      <MemoryPanel refreshKey={memoryKey} />
      <VoiceCallScreen
        open={callOpen}
        onClose={() => setCallOpen(false)}
        history={messages.filter((m) => !m.note).map((m) => ({ role: m.role, content: m.content }))}
        onTurn={(u, a) => setMessages((prev) => [...prev, u, a])}
      />
      <HelpMeDecideModal open={modalOpen} onClose={() => setModalOpen(false)} onChoose={(p) => void send(p)} />
    </main>
  );
}
