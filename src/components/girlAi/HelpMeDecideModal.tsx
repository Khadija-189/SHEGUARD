import { useEffect, useId } from 'react';
import { Link } from 'react-router-dom';
export const HELP_CATEGORIES = [
  { id: 'danger', label: 'Immediate physical danger', prompt: '' },
  { id: 'harassment', label: 'Harassment or threats', prompt: 'I am being harassed or threatened and need guidance.' },
  { id: 'abuse', label: 'Abuse at home', prompt: 'I am facing abuse at home and need guidance.' },
  { id: 'health', label: 'Health or body concern', prompt: 'I have a health concern and need information.' },
  { id: 'emotional', label: 'Feeling overwhelmed or low', prompt: 'I am feeling overwhelmed and low.' },
  { id: 'unsure', label: 'I am not sure what is happening', prompt: 'I am not sure what is happening and need help understanding my situation.' },
] as const;
interface Props {
  open: boolean;
  onClose: () => void;
  onChoose: (prompt: string) => void;
}
export default function HelpMeDecideModal({ open, onClose, onChoose }: Props) {
  const titleId = useId();
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-plum-900/60 p-4">
      <div role="dialog" aria-modal="true" aria-labelledby={titleId} className="w-full max-w-md rounded-card bg-white p-6 shadow-card">
        <h2 id={titleId} className="text-lg font-bold">I Don't Know What To Do</h2>
        <p className="mb-3 text-sm">Choose what is closest to your situation.</p>
        <ul className="space-y-2">
          {HELP_CATEGORIES.map((c) => (
            <li key={c.id}>
              {c.id === 'danger' ? (
                <div className="rounded-lg border-2 border-pink-600 p-3">
                  <p className="mb-2 font-bold">{c.label}</p>
                  <div className="flex flex-wrap gap-2">
                    <Link to="/sos" onClick={onClose} className="rounded-lg bg-pink-600 px-3 py-2 font-bold text-white">
                      Open SOS
                    </Link>
                    <Link to="/emergency-services" onClick={onClose} className="rounded-lg border border-plum-700 px-3 py-2 font-semibold">
                      Emergency Services
                    </Link>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    onChoose(c.prompt);
                    onClose();
                  }}
                  className="w-full rounded-lg border border-plum-700 px-3 py-2 text-start"
                >
                  {c.label}
                </button>
              )}
            </li>
          ))}
        </ul>
        <button type="button" onClick={onClose} className="mt-4 rounded-lg border border-plum-700 px-4 py-2">
          Close
        </button>
      </div>
    </div>
  );
}
