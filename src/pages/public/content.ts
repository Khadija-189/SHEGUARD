import type { FeatureArtKind } from '../../components/ui/illustrations';

export interface PublicFeature {
  id: string;
  title: string;
  body: string;
  art: FeatureArtKind;
}

/** Single source of truth for what the public site claims: only things that work in the product today. */
export const PUBLIC_FEATURES: PublicFeature[] = [
  {
    id: 'sos',
    title: 'Emergency SOS',
    body: 'One press starts a cancelable countdown, then prepares a message with your location. You review it and send it to your trusted contacts yourself.',
    art: 'sos',
  },
  {
    id: 'contacts',
    title: 'Trusted contacts',
    body: 'Keep the people you trust one tap away and choose a primary contact.',
    art: 'contacts',
  },
  {
    id: 'offline',
    title: 'Offline Safety Center',
    body: 'Safety guidance, emergency numbers and a fake-call tool that keep working without a connection.',
    art: 'offline',
  },
  {
    id: 'journey',
    title: 'Journey Planner',
    body: 'Plan a trip, set check-in reminders and share the details with the people who care.',
    art: 'journey',
  },
  {
    id: 'services',
    title: 'Emergency services directory',
    body: 'Pakistan helplines and support services, one tap to call.',
    art: 'places',
  },
  {
    id: 'incident',
    title: 'Incident documentation',
    body: 'Write down what happened while it is fresh. Your notes stay private.',
    art: 'places',
  },
  {
    id: 'girl-ai',
    title: 'Girl AI companion',
    body: 'A warm guide for safety questions, with practical tips and crisis resources. It is a companion, not a doctor or an emergency service.',
    art: 'ai',
  },
  {
    id: 'accounts',
    title: 'Optional account and sync',
    body: 'SHEGUARD works without an account. Sign up only if you want your data on more than one device.',
    art: 'contacts',
  },
];

export interface FaqItem {
  q: string;
  a: string;
}

export const FAQ: FaqItem[] = [
  {
    q: 'Does SHEGUARD replace the police or emergency services?',
    a: 'No. In danger, call your local emergency number first. SHEGUARD supports you, it does not replace them.',
  },
  {
    q: 'Is my SOS message delivered automatically?',
    a: 'SHEGUARD prepares the message and opens your own messaging app. You press send, and delivery depends on your phone and network.',
  },
  {
    q: 'Do I need an account?',
    a: 'No. Everything core works without one. An account lets you sync across devices.',
  },
  {
    q: 'Where is my data stored?',
    a: 'On your device, unless you create an account. Sensitive account data is encrypted on our servers, and you can delete everything anytime from Settings.',
  },
  {
    q: 'Does it work offline?',
    a: 'Yes. The Offline Safety Center, emergency numbers and fake call work after the app has loaded once. Location sharing and Girl AI need a connection.',
  },
  {
    q: 'What is Girl AI?',
    a: 'A supportive companion for safety questions. It can make mistakes and is not a doctor, a lawyer or a crisis service.',
  },
  {
    q: 'What does it cost?',
    a: 'SHEGUARD is free. Premium and organization plans are coming later, and you can join the waitlist.',
  },
];
