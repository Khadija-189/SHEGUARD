import { Link } from 'react-router-dom';
import { Button, focusRing } from '../ui';
import { useAuth } from '../../store/AuthContext';
import { canSeeAdmin } from '../../services/adminService';

/** Shown in the app shell only while signed in; local-only users see nothing. */
export default function AccountMenu() {
  const { status, user, logout } = useAuth();
  if (status !== 'signedIn' || !user) return null;
  return (
    <div data-testid="account-menu" className="flex flex-wrap items-center justify-end gap-3 border-b border-blush-100 bg-white px-4 py-2 text-sm text-brand-800">
      <span>
        Signed in as <strong>{user.email}</strong>
      </span>
      <Link to="/settings" className={`font-semibold underline ${focusRing}`}>
        Account &amp; privacy
      </Link>
      {canSeeAdmin(user.role) && (
        <Link to="/admin" className={`font-semibold underline ${focusRing}`}>
          Admin
        </Link>
      )}
      <Button variant="secondary" className="min-h-[36px] px-3 py-1" onClick={() => void logout()}>
        Log out
      </Button>
    </div>
  );
}
