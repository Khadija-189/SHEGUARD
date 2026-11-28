import { useCallback, useEffect, useState } from 'react';
import { Button, Card, FormField, LoadingState, controlClass, focusRing } from '../ui';
import ConfirmDialog from '../common/ConfirmDialog';
import { useAuth } from '../../store/AuthContext';
import {
  deleteAllConversations,
  deleteConversation,
  getConversationMessages,
  hasHistoryConsent,
  listConversations,
  renameConversation,
  setHistoryConsent,
  type ConversationSummary,
  type StoredMessage,
} from '../../services/conversationService';

interface Props {
  /** Whether saving to the account is on. Lifted so the chat page knows whether to ask the server to save. */
  enabled: boolean;
  onEnabledChange: (on: boolean) => void;
  activeId: string | null;
  /** Bump to reload the list (a new conversation was saved). */
  refreshKey: number;
  onOpen: (id: string, messages: StoredMessage[]) => void;
  /** The open conversation was deleted, or everything was. */
  onClosed: (id: string | 'all') => void;
}

const ERR = 'Something went wrong. Nothing was changed. Please try again.';

/** Past Girl AI conversations saved to the account. Off by default; saving needs the history consent. */
export default function ConversationHistoryPanel({ enabled, onEnabledChange, activeId, refreshKey, onOpen, onClosed }: Props) {
  const { status } = useAuth();
  const [list, setList] = useState<ConversationSummary[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [renaming, setRenaming] = useState<{ id: string; title: string } | null>(null);
  const [deleting, setDeleting] = useState<ConversationSummary | null>(null);
  const [confirmAll, setConfirmAll] = useState(false);
  const [ready, setReady] = useState(false);

  const reload = useCallback(async () => {
    setLoading(true);
    const res = await listConversations();
    setLoading(false);
    if (res.ok) setList(res.data.conversations);
    else setError(ERR);
  }, []);

  useEffect(() => {
    if (status !== 'signedIn') return;
    let alive = true;
    void hasHistoryConsent().then((on) => {
      if (!alive) return;
      onEnabledChange(on);
      setReady(true);
    });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status]);

  useEffect(() => {
    if (status === 'signedIn') void reload();
  }, [status, reload, refreshKey]);

  if (status !== 'signedIn') {
    return (
      <Card title="Conversation history" data-testid="history-panel">
        <p className="text-sm" data-testid="history-signed-out">
          Sign in to keep past conversations in your account. Signed out, chats are only kept on this device if you turn that on above.
        </p>
      </Card>
    );
  }

  async function toggle(on: boolean) {
    setError('');
    if (await setHistoryConsent(on)) onEnabledChange(on);
    else setError(ERR);
  }

  async function open(c: ConversationSummary) {
    setError('');
    const res = await getConversationMessages(c.id);
    if (!res.ok) {
      setError(ERR);
      return;
    }
    onOpen(c.id, res.data.messages);
  }

  async function rename() {
    if (!renaming) return;
    const title = renaming.title.trim();
    if (!title) return;
    const res = await renameConversation(renaming.id, title);
    if (res.ok) {
      setRenaming(null);
      await reload();
    } else setError(ERR);
  }

  return (
    <Card title="Conversation history" data-testid="history-panel">
      <label className="flex items-start gap-2 text-sm">
        <input
          type="checkbox"
          className={`mt-0.5 h-5 w-5 shrink-0 accent-brand-700 ${focusRing}`}
          data-testid="history-consent-toggle"
          checked={enabled}
          disabled={!ready}
          onChange={(e) => void toggle(e.target.checked)}
        />
        <span>Save my conversations to my account (off by default)</span>
      </label>
      <p className="mt-2 text-xs text-brand-700">
        Saved messages are encrypted on the server. Only replies from the connected AI are saved. Replies in local demo mode and safety
        messages are never saved to your account. Turning this off stops saving; delete conversations below to erase them.
      </p>
      {error && <p role="alert" className="mt-2 text-sm font-semibold text-red-800">{error}</p>}
      {loading && <LoadingState />}
      {!loading && list.length === 0 && <p className="mt-3 text-sm" data-testid="history-empty">No saved conversations.</p>}
      {list.length > 0 && (
        <ul className="mt-3 space-y-2">
          {list.map((c) => (
            <li key={c.id} className="rounded-lg border border-brand-700 p-2" data-testid="history-item">
              {renaming?.id === c.id ? (
                <form
                  className="space-y-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    void rename();
                  }}
                >
                  <FormField label="Conversation name">
                    <input className={controlClass} maxLength={120} value={renaming.title} onChange={(e) => setRenaming({ id: c.id, title: e.target.value })} />
                  </FormField>
                  <div className="flex flex-wrap gap-2">
                    <Button type="submit">Save name</Button>
                    <Button variant="ghost" onClick={() => setRenaming(null)}>Cancel</Button>
                  </div>
                </form>
              ) : (
                <>
                  <p className="break-words font-semibold">{c.title}{c.id === activeId ? ' (open)' : ''}</p>
                  <p className="text-xs text-brand-700">{new Date(c.createdAt).toLocaleString()}</p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    <Button variant="secondary" onClick={() => void open(c)}>Open</Button>
                    <Button variant="secondary" onClick={() => setRenaming({ id: c.id, title: c.title })}>Rename</Button>
                    <Button variant="secondary" onClick={() => setDeleting(c)}>Delete</Button>
                  </div>
                </>
              )}
            </li>
          ))}
        </ul>
      )}
      {list.length > 0 && (
        <div className="mt-3">
          <Button variant="danger" onClick={() => setConfirmAll(true)} data-testid="history-delete-all">Delete all conversations</Button>
        </div>
      )}
      <ConfirmDialog
        open={deleting !== null}
        title="Delete this conversation?"
        message="The conversation and its messages are permanently deleted."
        confirmLabel="Delete"
        onCancel={() => setDeleting(null)}
        onConfirm={() => {
          const c = deleting;
          setDeleting(null);
          if (!c) return;
          void deleteConversation(c.id).then(async (r) => {
            if (!r.ok) return setError(ERR);
            onClosed(c.id);
            await reload();
          });
        }}
      />
      <ConfirmDialog
        open={confirmAll}
        title="Delete all conversations?"
        message="Every saved conversation is permanently deleted. It cannot be undone."
        confirmLabel="Delete all"
        onCancel={() => setConfirmAll(false)}
        onConfirm={() => {
          setConfirmAll(false);
          void deleteAllConversations().then((r) => {
            if (!r.ok) return setError(ERR);
            setList([]);
            onClosed('all');
          });
        }}
      />
    </Card>
  );
}
