import { AlertTriangle, Bot, Home, MapPin, Phone, Route, Settings, ShieldCheck, History } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

export interface NavItem {
  key: string;
  to: string;
  labelKey: string;
  icon: LucideIcon;
}

/** The nine required navigation entries (Req 2.3). */
export const NAV_ITEMS: readonly NavItem[] = [
  { key: 'dashboard', to: '/dashboard', labelKey: 'nav.dashboard', icon: Home },
  { key: 'sos', to: '/sos', labelKey: 'nav.sos', icon: AlertTriangle },
  { key: 'girlAi', to: '/girl-ai', labelKey: 'nav.girlAi', icon: Bot },
  { key: 'journey', to: '/journey', labelKey: 'nav.journey', icon: Route },
  { key: 'safetyCenter', to: '/safety-center', labelKey: 'nav.safetyCenter', icon: ShieldCheck },
  { key: 'emergencyServices', to: '/emergency-services', labelKey: 'nav.emergencyServices', icon: Phone },
  { key: 'contacts', to: '/contacts', labelKey: 'nav.contacts', icon: MapPin },
  { key: 'history', to: '/history', labelKey: 'nav.history', icon: History },
  { key: 'settings', to: '/settings', labelKey: 'nav.settings', icon: Settings },
];
