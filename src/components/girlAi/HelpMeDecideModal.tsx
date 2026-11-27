import { Link } from 'react-router-dom';
import { Button, Modal, focusRing } from '../ui';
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

const linkBase = `inline-flex min-h-[44px] items-center rounded-full px-4 py-2 font-semibold ${focusRing}`;

export default function HelpMeDecideModal({ open, onClose, onChoose }: Props) {
  return (
    <Modal
      open={open}
      title="I Don't Know What To Do"
      onClose={onClose}
      footer={
        <Button variant="secondary" onClick={onClose}>
          Close
        </Button>
      }
    >
      <p className="mb-3 text-sm">Choose what is closest to your situation.</p>
      <ul className="space-y-2">
        {HELP_CATEGORIES.map((c) => (
          <li key={c.id}>
            {c.id === 'danger' ? (
              <div className="rounded-lg border-2 border-red-700 p-3">
                <p className="mb-2 font-bold">{c.label}</p>
                <div className="flex flex-wrap gap-2">
                  <Link to="/sos" onClick={onClose} className={`${linkBase} bg-red-700 text-white hover:bg-red-800`}>
                    Open SOS
                  </Link>
                  <Link to="/emergency-services" onClick={onClose} className={`${linkBase} border border-brand-700 bg-ivory-50 text-brand-700 hover:bg-blush-100`}>
                    Emergency Services
                  </Link>
                </div>
              </div>
            ) : (
              <Button
                variant="secondary"
                className="w-full justify-start rounded-lg text-start"
                onClick={() => {
                  onChoose(c.prompt);
                  onClose();
                }}
              >
                {c.label}
              </Button>
            )}
          </li>
        ))}
      </ul>
    </Modal>
  );
}
