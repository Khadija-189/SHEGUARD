import { Link } from 'react-router-dom';
import { focusRing } from '../ui';
import type { ChatMessage } from '../../types';
export interface UiMessage extends ChatMessage {
  /** Show SOS and Emergency Services actions before the text (Req 11.9). */
  showEmergencyActions?: boolean;
  /** A local status note (for example about memory). Not sent to the AI. */
  note?: boolean;
}
interface Props {
  messages: UiMessage[];
  typing: boolean;
}
export function EmergencyActions() {
  return (
    <div className="mb-2 flex flex-wrap gap-2" role="group" aria-label="Emergency options">
      <Link to="/sos" className={`inline-flex min-h-[44px] items-center rounded-full bg-red-700 px-4 py-2 font-bold text-white hover:bg-red-800 ${focusRing}`}>
        Open SOS
      </Link>
      <Link to="/emergency-services" className={`inline-flex min-h-[44px] items-center rounded-full border border-brand-700 bg-ivory-50 px-4 py-2 font-semibold text-brand-700 hover:bg-blush-100 ${focusRing}`}>
        Emergency Services
      </Link>
    </div>
  );
}
export default function ChatWindow({ messages, typing }: Props) {
  return (
    <div
      role="log"
      aria-live="polite"
      aria-label="Conversation"
      className="min-h-[200px] space-y-3 rounded-card bg-white p-3 text-brand-800 shadow-card"
    >
      {messages.length === 0 && <p className="text-sm">No messages yet. Pick a topic or type below.</p>}
      {messages.map((m) => (
        <div
          key={m.id}
          data-testid={`msg-${m.role}`}
          className={m.role === 'user' ? 'ml-auto max-w-[85%] rounded-lg border border-brand-700 bg-white p-2 break-words' : 'mr-auto max-w-[85%] rounded-lg bg-blush-100 p-2 break-words'}
        >
          {m.showEmergencyActions && <EmergencyActions />}
          <p className="whitespace-pre-wrap">{m.content}</p>
        </div>
      ))}
      {typing && (
        <p role="status" className="text-sm italic">
          Girl AI is typing…
        </p>
      )}
    </div>
  );
}
