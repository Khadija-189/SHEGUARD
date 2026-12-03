/** Decorative placeholder block shown while data or a route chunk loads. */
export function SkeletonBlock({ className = '' }: { className?: string }) {
  return <div aria-hidden="true" className={`skeleton rounded-card bg-blush-100 ${className}`} />;
}
/** Page-shaped skeleton: a title bar and a few cards. Announces "Loading…" to assistive tech. */
export default function PageSkeleton({ label = 'Loading…' }: { label?: string }) {
  return (
    <div role="status" aria-live="polite" className="mx-auto w-full max-w-6xl space-y-4 px-4 py-6">
      <span className="sr-only">{label}</span>
      <SkeletonBlock className="h-8 w-2/3" />
      <SkeletonBlock className="h-28 w-full" />
      <SkeletonBlock className="h-28 w-full" />
      <SkeletonBlock className="h-20 w-full" />
    </div>
  );
}
