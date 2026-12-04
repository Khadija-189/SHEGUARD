import { useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Alert, Button, Card, FormField, controlClass } from '../../components/ui';
import { PageBody, PageHero } from '../../components/public';
import { sendContact } from '../../services/supportService';

/** Placeholder address; replace with the real support inbox before launch. */
export const CONTACT_EMAIL = 'hello@sheguard.app';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MESSAGE_MAX = 2000;

type FormState =
  | { kind: 'idle' }
  | { kind: 'sending' }
  | { kind: 'sent'; reference: string }
  | { kind: 'unavailable' }
  | { kind: 'error'; text: string };

const TOPIC_MESSAGES: Record<string, string> = {
  premium: 'Please add me to the Premium waitlist.',
  organization: 'We would like to talk about SHEGUARD for our organization.',
};
export default function ContactPage() {
  const [params] = useSearchParams();
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState(TOPIC_MESSAGES[params.get('topic') ?? ''] ?? '');
  const [website, setWebsite] = useState('');
  const [emailError, setEmailError] = useState<string>();
  const [messageError, setMessageError] = useState<string>();
  const [state, setState] = useState<FormState>({ kind: 'idle' });

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const eErr = EMAIL_PATTERN.test(email.trim()) ? undefined : 'Enter a valid email address.';
    const mErr = message.trim() ? undefined : 'Write a message.';
    setEmailError(eErr);
    setMessageError(mErr);
    if (eErr || mErr) return;
    setState({ kind: 'sending' });
    const r = await sendContact(email.trim(), message.trim(), website);
    if (r.ok) {
      setEmail('');
      setMessage('');
      setState({ kind: 'sent', reference: r.data.ticketReference });
      return;
    }
    const k = r.error.kind;
    if (k === 'backend_not_configured' || k === 'network' || k === 'server' || k === 'not_found') setState({ kind: 'unavailable' });
    else if (k === 'rate_limited') setState({ kind: 'error', text: 'Too many messages from this connection. Please try again later or email us.' });
    else setState({ kind: 'error', text: 'Your message could not be sent. Check the fields and try again, or email us.' });
  };

  return (
    <>
      <PageHero title="Contact" intro="Questions, feedback or partnership ideas are welcome." />
      <PageBody>
        <Card title="Email us">
          <p className="text-sm">
            Write to{' '}
            <a className="font-semibold underline" href={`mailto:${CONTACT_EMAIL}?subject=SHEGUARD%20enquiry`}>
              {CONTACT_EMAIL}
            </a>
            . This opens your own email app.
          </p>
        </Card>
        {state.kind === 'unavailable' ? (
          <Card as="div">
            <h2 className="font-display text-lg font-bold">We could not send your message</h2>
            <p className="mt-2 text-sm" data-testid="contact-unavailable">
              The contact form is unavailable right now, so your message was not sent. Please email us using the link above.
            </p>
          </Card>
        ) : (
          <Card title="Contact form">
            {state.kind === 'sent' ? (
              <div data-testid="contact-sent">
                <Alert variant="success">
                  Your message was received by SHEGUARD. Reference {state.reference}. Keep this reference if you contact us again.
                </Alert>
              </div>
            ) : (
              <form onSubmit={onSubmit} className="space-y-3" noValidate data-testid="contact-form">
                <FormField label="Your email" required {...(emailError ? { error: emailError } : {})}>
                  <input type="email" autoComplete="email" className={controlClass} value={email} maxLength={254} onChange={(e) => setEmail(e.target.value)} />
                </FormField>
                <FormField label="Message" required {...(messageError ? { error: messageError } : {})}>
                  <textarea className={controlClass} rows={5} value={message} maxLength={MESSAGE_MAX} onChange={(e) => setMessage(e.target.value)} />
                </FormField>
                {/* Honeypot: hidden from people and assistive tech; bots tend to fill it. */}
                <div aria-hidden="true" style={{ position: 'absolute', left: '-10000px' }}>
                  <label>
                    Website
                    <input type="text" tabIndex={-1} autoComplete="off" value={website} onChange={(e) => setWebsite(e.target.value)} data-testid="contact-website" />
                  </label>
                </div>
                <Button type="submit" loading={state.kind === 'sending'}>Send message</Button>
                {state.kind === 'error' && <Alert variant="error">{state.text}</Alert>}
              </form>
            )}
          </Card>
        )}
        <Alert variant="warning">This address is not monitored for emergencies. In danger, call your local emergency number.</Alert>
      </PageBody>
    </>
  );
}
