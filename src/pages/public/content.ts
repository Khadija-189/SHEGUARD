import type { FeatureStatus } from '../../components/public/StatusBadge';

export interface PublicFeature {
  id: string;
  title: string;
  body: string;
  status: FeatureStatus;
}

/** Single source of truth for what the public site claims. Keep statuses honest. */
export const PUBLIC_FEATURES: PublicFeature[] = [
  {
    id: 'sos',
    title: 'Emergency SOS',
    body: 'One tap prepares an SOS message with your location and opens your own messaging app so you can send it to trusted contacts. It is sent by you, not automatically.',
    status: 'completed',
  },
  {
    id: 'contacts',
    title: 'Trusted contacts',
    body: 'Save the people you trust on your device and choose a primary contact. Contacts stay on your device in this version.',
    status: 'completed',
  },
  {
    id: 'offline',
    title: 'Offline Safety Center',
    body: 'Safety guidance, emergency numbers and a fake-call tool that keep working without a connection once the app has loaded.',
    status: 'completed',
  },
  {
    id: 'journey',
    title: 'Journey Planner',
    body: 'Plan a trip, set check-in reminders and share the details yourself. Reminders run while the app is open.',
    status: 'completed',
  },
  {
    id: 'services',
    title: 'Emergency services directory',
    body: 'A directory of emergency and support numbers you can call in one tap.',
    status: 'completed',
  },
  {
    id: 'incident',
    title: 'Incident documentation',
    body: 'Write down what happened while it is fresh. Notes stay on your device.',
    status: 'completed',
  },
  {
    id: 'girl-ai',
    title: 'Girl AI companion',
    body: 'A supportive guide for safety questions. It needs a language-model key on the server, so it is only live where that is configured.',
    status: 'awaiting',
  },
  {
    id: 'accounts',
    title: 'Accounts and cloud sync',
    body: 'Sign-up, login and optional sync across devices need the Phase B backend and database, which are not configured yet.',
    status: 'awaiting',
  },
  {
    id: 'background',
    title: 'Background SOS, power-button and shake triggers',
    body: 'A browser cannot listen for hardware buttons or run in the background reliably. These need a native app.',
    status: 'native',
  },
  {
    id: 'auto-sms',
    title: 'Automatic SMS and guaranteed delivery',
    body: 'Sending texts without your tap, and confirming they arrived, needs native permissions and a messaging provider.',
    status: 'native',
  },
];

export interface FaqItem {
  q: string;
  a: string;
}

export const FAQ: FaqItem[] = [
  {
    q: 'Does SHEGUARD replace the police or emergency services?',
    a: 'No. In danger, call your local emergency number first. SHEGUARD is a supporting tool.',
  },
  {
    q: 'Is my SOS message guaranteed to be delivered?',
    a: 'No. The web app prepares the message and opens your own messaging app. You press send, and delivery depends on your phone and network.',
  },
  {
    q: 'Do I need an account?',
    a: 'Not today. Accounts are planned for Phase B and are not available yet.',
  },
  {
    q: 'Where is my data stored?',
    a: 'Contacts, journeys and notes are stored on your device in this version. Nothing is synced to a server unless a backend is configured.',
  },
  {
    q: 'Does it work offline?',
    a: 'The Offline Safety Center, emergency numbers and fake call work after the app has loaded once. Location sharing and Girl AI need a connection.',
  },
  {
    q: 'Is Girl AI available?',
    a: 'Yes, when the server has an AI provider configured. Otherwise the app labels replies as Local demo mode instead of pretending.',
  },
  {
    q: 'Can SHEGUARD trigger SOS from the power button or by shaking the phone?',
    a: 'Not in a browser. That needs a native app.',
  },
  {
    q: 'What does it cost?',
    a: 'Every current feature is free to try. No payment is taken. Premium and organization plans are not released.',
  },
];
