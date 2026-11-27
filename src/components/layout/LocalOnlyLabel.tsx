import { Link } from 'react-router-dom';
import { focusRing } from '../ui';
import { useAuth } from '../../store/AuthContext';

/** Persistent notice while signed out or when the backend is not configured; hidden once signed in. */
export default function LocalOnlyLabel() {
  const { status } = useAuth();
  if (status !== 'signedOut' && status !== 'unavailable') return null;
  return (
    <div
      data-testid="local-only-label"
      role="note"
      className="flex flex-wrap items-center justify-center gap-x-3 border-b border-blush-100 bg-ivory-50 px-4 py-1.5 text-xs text-brand-800"
    >
      <span className="font-semibold">Local-only mode – data stays on this device</span>
      <Link to="/settings" className={`underline ${focusRing}`}>
        What does this mean?
      </Link>
    </div>
  );
}
