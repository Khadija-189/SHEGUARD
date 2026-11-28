import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Alert, Badge, Button, Card, FormField, LoadingState, controlClass, focusRing } from '../ui';
import ConfirmDialog from '../common/ConfirmDialog';
import { useAuth } from '../../store/AuthContext';
import {
  CATEGORY_LABELS,
  MEMORY_CATEGORIES,
  MEMORY_TEXT_MAX,
  approveMemory,
  deleteAllMemory,
  deleteMemory,
  editMemory,
  hasMemoryConsent,
  listMemory,
  proposeMemory,
  rejectMemory,
  setMemoryConsent,
  type MemoryCategory,
  type MemoryItem,
} from '../../services/memoryService';

interface Props {
  /** Change this number to make the panel reload (e.g. after Girl AI created a proposal from chat). */
  refreshKey?: number;
}

const ERR = 'Something went wrong. Nothing was changed. Please try again.';

/**
 * "What Girl AI remembers". Memory is off by default. Girl AI only uses items you approved, and only while
 * the "Girl AI memory" consent is on. Turning it off hides the list at once; you can still delete everything.
 */
export default function MemoryPanel({ refreshKey = 0 }: Props) {
  const { status } = useAuth();
  const [consent, setConsent] = useState<boolean | null>(null);
  const [items, setItems] = useState<MemoryItem[]>([]);
  const [proposals, setProposals] = useState<MemoryItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [leftover, setLeftover] = useState(false);
  const [confirmSensitive, setConfirmSensitive] = useState<MemoryItem | null>(null);
  const [confirmAll, setConfirmAll] = useState(false);
  const [editing, setEditing] = useState<{ id: string; text: string } | null>(null);
  const [newText, setNewText] = useState('');
  const [newCategory, setNewCategory] = useState<MemoryCategory>('other');

  const reload = useCallback(async () => {
    setLoading(true);
    const res = await listMemory();
    setLoading(false);
    if (res.ok) {
      setItems(res.data.items);
      setProposals(res.data.proposals);
      setError('');
    } else if (res.error.code === 'consent_required') {
      setConsent(false);
      setItems([]);
      setProposals([]);
    } else {
      setError(res.error.code === 'encryption_not_configured' ? 'The server cannot encrypt data right now, so memory is unavailable.' : ERR);
    }
  }, []);

  useEffect(() => {
    if (status !== 'signedIn') return;
    let alive = true;
    void hasMemoryConsent().then((on) => {
      if (!alive) return;
      setConsent(on);
      if (on) void reload();
    });
    return () => {
      alive = false;
    };
  }, [status, reload, refreshKey]);

  if (status !== 'signedIn') {
    return (
      <Card title="What Girl AI remembers" data-testid="memory-panel">
        <p className="text-sm" data-testid="memory-signed-out">
          Sign in to use Girl AI memory. While you are signed out, Girl AI remembers nothing between chats.
        </p>
      </Card>
    );
  }

  async function toggleConsent(next: boolean) {
    setError('');
    setInfo('');
    if (!(await setMemoryConsent(next))) {
      setError(ERR);
      return;
    }
    setConsent(next);
    if (next) {
      await reload();
    } else {
      // The server discarded unapproved suggestions and stopped using memory. Approved items stay stored until deleted.
      setItems([]);
      setProposals([]);
      setLeftover(true);
      setInfo('Memory is off. Girl AI no longer uses or shows what it remembered. You can delete everything below.');
    }
  }

  async function run(action: () => Promise<{ ok: boolean; error?: { code: string } }>, done?: string) {
    setError('');
    const res = await action();
    if (!res.ok) {
      setError(res.error?.code === 'memory_full' ? 'Memory is full (200 items). Delete some first.' : ERR);
      return false;
    }
    if (done) setInfo(done);
    await reload();
    return true;
  }

  async function onApprove(item: MemoryItem) {
    if (item.sensitive) {
      setConfirmSensitive(item);
      return;
    }
    await run(() => approveMemory(item.id), 'Saved. Girl AI can now use this.');
  }

  async function onAdd(e: FormEvent) {
    e.preventDefault();
    const text = newText.trim();
    if (!text) return;
    if (await run(() => proposeMemory(newCategory, text), 'Added as a suggestion. It is not used until you approve it.')) setNewText('');
  }

  return (
    <Card title="What Girl AI remembers" data-testid="memory-panel">
      <label className="flex items-start gap-2 text-sm">
        <input
          type="checkbox"
          className={`mt-0.5 h-5 w-5 shrink-0 accent-brand-700 ${focusRing}`}
          data-testid="memory-consent-toggle"
          checked={consent === true}
          disabled={consent === null}
          onChange={(e) => void toggleConsent(e.target.checked)}
        />
        <span>Let Girl AI remember things I approve (off by default)</span>
      </label>
      <p className="mt-2 text-xs text-brand-700">
        Remembered items are stored encrypted on the server and only used for your own chats. Girl AI can suggest something to remember, but
        nothing is used until you approve it. Say “remember that …” in the chat to add a suggestion.
      </p>
      {error && <p role="alert" className="mt-2 text-sm font-semibold text-red-800">{error}</p>}
      {info && <p role="status" className="mt-2 text-sm font-semibold text-green-900">{info}</p>}

      {consent === true && (
        <div className="mt-3 space-y-4">
          {loading && <LoadingState />}
          <section aria-label="Suggestions waiting for your approval">
            <h3 className="font-bold">Waiting for your approval</h3>
            {proposals.length === 0 ? (
              <p className="text-sm" data-testid="no-proposals">Nothing is waiting.</p>
            ) : (
              <ul className="space-y-2">
                {proposals.map((p) => (
                  <li key={p.id} className="rounded-lg border border-brand-700 p-2" data-testid="memory-proposal">
                    <p className="break-words">{p.text}</p>
                    <p className="mt-1"><Badge variant={p.sensitive ? 'warning' : 'neutral'}>{CATEGORY_LABELS[p.category]}</Badge></p>
                    <div className="mt-2 flex flex-wrap gap-2">
                      <Button onClick={() => void onApprove(p)}>Approve</Button>
                      <Button variant="secondary" onClick={() => void run(() => rejectMemory(p.id), 'Suggestion discarded.')}>Reject</Button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section aria-label="Approved memory">
            <h3 className="font-bold">Approved</h3>
            {items.length === 0 ? (
              <p className="text-sm" data-testid="no-items">Girl AI is not remembering anything yet.</p>
            ) : (
              <ul className="space-y-2">
                {items.map((it) => (
                  <li key={it.id} className="rounded-lg border border-brand-700 p-2" data-testid="memory-item">
                    {editing?.id === it.id ? (
                      <form
                        className="space-y-2"
                        onSubmit={(e) => {
                          e.preventDefault();
                          const text = editing.text.trim();
                          if (text) void run(() => editMemory(it.id, text), 'Updated.').then((ok) => ok && setEditing(null));
                        }}
                      >
                        <FormField label="Edit what Girl AI remembers">
                          <textarea
                            className={controlClass}
                            rows={2}
                            maxLength={MEMORY_TEXT_MAX}
                            value={editing.text}
                            onChange={(e) => setEditing({ id: it.id, text: e.target.value })}
                          />
                        </FormField>
                        <div className="flex flex-wrap gap-2">
                          <Button type="submit">Save</Button>
                          <Button variant="ghost" onClick={() => setEditing(null)}>Cancel</Button>
                        </div>
                      </form>
                    ) : (
                      <>
                        <p className="break-words">{it.text}</p>
                        <p className="mt-1"><Badge variant={it.sensitive ? 'warning' : 'neutral'}>{CATEGORY_LABELS[it.category]}</Badge></p>
                        <div className="mt-2 flex flex-wrap gap-2">
                          <Button variant="secondary" onClick={() => setEditing({ id: it.id, text: it.text })}>Edit</Button>
                          <Button variant="secondary" onClick={() => void run(() => deleteMemory(it.id), 'Deleted.')}>Delete</Button>
                        </div>
                      </>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>

          <form onSubmit={(e) => void onAdd(e)} className="space-y-2" aria-label="Suggest something to remember">
            <FormField label="Suggest something for Girl AI to remember" hint="It stays a suggestion until you approve it above.">
              <input className={controlClass} value={newText} maxLength={MEMORY_TEXT_MAX} onChange={(e) => setNewText(e.target.value)} />
            </FormField>
            <FormField label="Category">
              <select className={controlClass} value={newCategory} onChange={(e) => setNewCategory(e.target.value as MemoryCategory)}>
                {MEMORY_CATEGORIES.map((c) => (
                  <option key={c} value={c}>{CATEGORY_LABELS[c]}</option>
                ))}
              </select>
            </FormField>
            <Button type="submit" variant="secondary" disabled={!newText.trim()}>Add suggestion</Button>
          </form>
        </div>
      )}

      {(consent === true || leftover) && (
        <div className="mt-4">
          <Button variant="danger" onClick={() => setConfirmAll(true)} data-testid="memory-delete-all">Delete everything Girl AI remembers</Button>
        </div>
      )}
      {consent === false && !leftover && (
        <div className="mt-3">
          <Alert variant="info">Memory is off. Girl AI remembers nothing and does not show saved items.</Alert>
        </div>
      )}

      <ConfirmDialog
        open={confirmSensitive !== null}
        title="Remember something sensitive?"
        message="This looks like health or cycle information. If you approve it, Girl AI can use it in your chats until you delete it. Approve only if you are comfortable with that."
        confirmLabel="Yes, approve"
        onCancel={() => setConfirmSensitive(null)}
        onConfirm={() => {
          const it = confirmSensitive;
          setConfirmSensitive(null);
          if (it) void run(() => approveMemory(it.id, true), 'Saved. Girl AI can now use this.');
        }}
      />
      <ConfirmDialog
        open={confirmAll}
        title="Delete all memory?"
        message="This permanently deletes every remembered item and suggestion. It cannot be undone."
        confirmLabel="Delete all"
        onCancel={() => setConfirmAll(false)}
        onConfirm={() => {
          setConfirmAll(false);
          void deleteAllMemory().then((r) => {
            if (r.ok) {
              setItems([]);
              setProposals([]);
              setLeftover(false);
              setInfo('Everything Girl AI remembered was deleted.');
            } else setError(ERR);
          });
        }}
      />
    </Card>
  );
}
