import { Badge } from '../ui';

export type FeatureStatus = 'completed' | 'awaiting' | 'native';

const LABELS: Record<FeatureStatus, string> = {
  completed: 'Completed',
  awaiting: 'Awaiting configuration',
  native: 'Requires native app',
};

const VARIANTS = { completed: 'success', awaiting: 'warning', native: 'neutral' } as const;

/** Honesty badge: always conveys status with visible text. */
export default function StatusBadge({ status }: { status: FeatureStatus }) {
  return (
    <span data-testid={`status-${status}`}>
      <Badge variant={VARIANTS[status]}>{LABELS[status]}</Badge>
    </span>
  );
}

export function StatusLegend() {
  return (
    <ul aria-label="Status legend" className="flex flex-wrap gap-x-4 gap-y-2 text-sm text-brand-800">
      <li className="flex items-center gap-2">
        <StatusBadge status="completed" /> Works today in the web app
      </li>
      <li className="flex items-center gap-2">
        <StatusBadge status="awaiting" /> Needs a server or key that is not set up yet
      </li>
      <li className="flex items-center gap-2">
        <StatusBadge status="native" /> Not possible in a browser
      </li>
    </ul>
  );
}
