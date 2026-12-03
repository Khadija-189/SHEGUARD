import { CalendarHeart, FileText, History, LifeBuoy, MapPin, Phone, Route, Settings, Shield, Users } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
/** Paths that are top-level tabs: no back button in the app bar. */
export const ROOT_PATHS = ['/dashboard', '/girl-ai', '/sos', '/safety-center'] as const;
/** Page title (i18n key) shown in the mobile app bar, by path prefix. */
const TITLES: Array<[string, string]> = [
  ['/sos', 'page.sos'],
  ['/girl-ai', 'nav.girlAi'],
  ['/safety-center', 'page.offlineCenter'],
  ['/cycle', 'nav.cycle'],
  ['/journey', 'page.journey'],
  ['/emergency-services', 'page.emergencyServices'],
  ['/contacts', 'page.contacts'],
  ['/safe-places', 'page.safePlaces'],
  ['/incident-documentation', 'page.incident'],
  ['/history', 'page.history'],
  ['/settings', 'nav.settings'],
  ['/support', 'nav.support'],
  ['/admin', 'nav.admin'],
  ['/resources-admin', 'nav.admin'],
];
export function titleKeyFor(pathname: string): string {
  const hit = TITLES.find(([p]) => pathname === p || pathname.startsWith(`${p}/`));
  return hit ? hit[1] : 'app.name';
}
export interface MoreItem {
  key: string;
  to: string;
  labelKey: string;
  icon: LucideIcon;
  adminOnly?: boolean;
}
/** Everything not on the tab bar. */
export const MORE_ITEMS: readonly MoreItem[] = [
  { key: 'contacts', to: '/contacts', labelKey: 'nav.contacts', icon: Users },
  { key: 'journey', to: '/journey', labelKey: 'nav.journey', icon: Route },
  { key: 'emergencyServices', to: '/emergency-services', labelKey: 'nav.emergencyServices', icon: Phone },
  { key: 'history', to: '/history', labelKey: 'nav.history', icon: History },
  { key: 'incidents', to: '/incident-documentation', labelKey: 'nav.incidents', icon: FileText },
  { key: 'cycle', to: '/cycle', labelKey: 'nav.cycle', icon: CalendarHeart },
  { key: 'safePlaces', to: '/safe-places', labelKey: 'nav.safePlaces', icon: MapPin },
  { key: 'settings', to: '/settings', labelKey: 'nav.settings', icon: Settings },
  { key: 'support', to: '/support', labelKey: 'nav.support', icon: LifeBuoy },
  { key: 'admin', to: '/admin', labelKey: 'nav.admin', icon: Shield, adminOnly: true },
];
