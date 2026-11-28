import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Alert, Button, Card, FormField, PageHeader, controlClass } from '../components/ui';
import { createTicket, listTickets, type SupportTicket } from '../services/supportService';
import { useAuth } from '../store/AuthContext';

const STATUS_LABEL: Record<string, string> = {
  open: 'Open',
  in_progress: 'In progress',
  resolved: 'Resolved',
  closed: 'Closed',
};

/** Signed-in "Help & support": send a ticket and see the status of your own tickets. */
export default function SupportPage() {
  const { status } = useAuth();
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [loadError, setLoadError] = useState(false);
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);

  const load = useCallback(async () => {
    const r = await listTickets();
    if (r.ok) {
      setTickets(r.data);
      setLoadError(false);
    } else setLoadError(true);
  }, []);

  useEffect(() => {
    if (status === 'signedIn') void load();
  }, [status, load]);

  if (status !== 'signedIn') {
    return (
      <div className="space-y-4">
        <PageHeader title="Help & support" />
        <Alert variant="info">Sign in to send a support request and see its status. Without an account, use the contact page.</Alert>
      </div>
    );
  }

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!subject.trim() || !message.trim()) {
      setNotice({ kind: 'error', text: 'Please fill in both the subject and the message.' });
      return;
    }
    setBusy(true);
    setNotice(null);
    const r = await createTicket(subject.trim(), message.trim());
    setBusy(false);
    if (r.ok) {
      setSubject('');
      setMessage('');
      setNotice({ kind: 'success', text: `Your request was received by SHEGUARD. Reference ${r.data.reference}.` });
      void load();
    } else if (r.error.kind === 'rate_limited') {
      setNotice({ kind: 'error', text: 'Too many requests. Please try again later.' });
    } else if (r.error.kind === 'backend_not_configured' || r.error.kind === 'network') {
      setNotice({ kind: 'error', text: 'Support requests are not available right now.' });
    } else {
      setNotice({ kind: 'error', text: 'Your request could not be sent. Check the fields and try again.' });
    }
  };

  return (
    <div className="space-y-4">
      <PageHeader title="Help & support" description="This is not an emergency channel. In danger, call your local emergency number." />
      <Card title="Send a request">
        <form onSubmit={onSubmit} className="space-y-3" noValidate data-testid="support-form">
          <FormField label="Subject" required>
            <input className={controlClass} value={subject} maxLength={150} onChange={(e) => setSubject(e.target.value)} />
          </FormField>
          <FormField label="Message" required>
            <textarea className={controlClass} rows={5} value={message} maxLength={2000} onChange={(e) => setMessage(e.target.value)} />
          </FormField>
          <Button type="submit" loading={busy}>Send request</Button>
          {notice && <Alert variant={notice.kind}>{notice.text}</Alert>}
        </form>
      </Card>
      <Card title="Your requests">
        {loadError && <Alert variant="warning">Your requests could not be loaded.</Alert>}
        {!loadError && tickets.length === 0 && <p className="text-sm">You have not sent any requests.</p>}
        <ul className="space-y-2" data-testid="support-tickets">
          {tickets.map((t) => (
            <li key={t.id} className="text-sm">
              <span className="font-semibold">{t.subject}</span> ({t.reference}) · <span data-testid="ticket-status">{STATUS_LABEL[t.status] ?? t.status}</span>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}
