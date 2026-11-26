import { Link } from 'react-router-dom';
import type { ChatMessage } from '../../types';
export interface UiMessage extends ChatMessage {
  /** Show SOS and Emergency Services actions before the text (Req 11.9). */
  showEmergencyActions?: boolean;
}
interface Props {
  messages: UiMessage[];
  typing: boolean;
}
export function EmergencyActions() {
  return (
    <div className="mb-2 flex flex-wrap gap-2" role="group" aria-label="Emergency options">
      <Link to="/sos" className="rounded-lg bg-pink-600 px-3 py-2 font-bold text-white">
        Open SOS
      </Link>
      <Link to="/emergency-services" className="rounded-lg border border-plum-700 bg-white px-3 py-2 font-semibold">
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
      className="min-h-[200px] space-y-3 rounded-card border border-plum-700 bg-white p-3"
    >
      {messages.length === 0 && <p className="text-sm">No messages yet. Pick a topic or type below.</p>}
      {messages.map((m) => (
        <div
          key={m.id}
          data-testid={`msg-${m.role}`}
          className={m.role === 'user' ? 'ml-auto max-w-[85%] rounded-lg bg-pink-100 p-2' : 'mr-auto max-w-[85%] rounded-lg bg-plum-100 p-2'}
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
