import { Link } from 'react-router-dom';
import { MiniAvatar, focusRing } from '../ui';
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
      className="min-h-[240px] space-y-3 rounded-[1.5rem] border border-brand-900/5 bg-gradient-to-b from-white to-[#fbf1ee] p-4 text-brand-800 shadow-card dark:from-[#25121b] dark:to-[#1d0f16]"
    >
      {messages.length === 0 && (
        <div className="flex flex-col items-center gap-2 py-6 text-center">
          <MiniAvatar className="h-16 w-16" />
          <p className="text-sm">No messages yet. Pick a topic or type below.</p>
        </div>
      )}
      {messages.map((m) => (
        <div key={m.id} className={`flex items-end gap-2 ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
          {m.role !== 'user' && <MiniAvatar className="mb-1 h-8 w-8 shrink-0 rounded-full" />}
          <div
            data-testid={`msg-${m.role}`}
            className={
              m.role === 'user'
                ? 'bg-brand-gradient max-w-[85%] break-words rounded-2xl rounded-ee-md px-4 py-2.5 text-white shadow-card'
                : 'max-w-[85%] break-words rounded-2xl rounded-es-md bg-blush-100 px-4 py-2.5 text-brand-800'
            }
          >
            {m.showEmergencyActions && <EmergencyActions />}
            <p className="whitespace-pre-wrap">{m.content}</p>
          </div>
        </div>
      ))}
      {typing && (
        <p role="status" className="ps-10 text-sm italic">
          Girl AI is typing…
        </p>
      )}
    </div>
  );
}
