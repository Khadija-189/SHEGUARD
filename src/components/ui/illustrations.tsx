import type React from 'react';
/** Original, lightweight SVG illustrations in the SHEGUARD brand palette. Decorative: aria-hidden. */
const Defs = () => (
  <defs>
    <linearGradient id="il-wine" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stopColor="#7a2a44" />
      <stop offset="1" stopColor="#480818" />
    </linearGradient>
    <linearGradient id="il-rose" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stopColor="#ecb9a2" />
      <stop offset="1" stopColor="#c88868" />
    </linearGradient>
    <linearGradient id="il-blush" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stopColor="#fbeceb" />
      <stop offset="1" stopColor="#f3d6d2" />
    </linearGradient>
  </defs>
);
export function EmptyIllustration({ className = 'h-24 w-24' }: { className?: string }) {
  return (
    <svg viewBox="0 0 120 120" className={className} aria-hidden="true" focusable="false">
      <Defs />
      <circle cx="60" cy="60" r="52" fill="url(#il-blush)" />
      <path d="M60 24 88 36v22c0 18-12 31-28 38C44 89 32 76 32 58V36z" fill="url(#il-wine)" />
      <path d="m48 60 9 9 16-18" fill="none" stroke="#f6d4c6" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="94" cy="26" r="4" fill="url(#il-rose)" />
      <circle cx="24" cy="84" r="3" fill="url(#il-rose)" />
    </svg>
  );
}
export type FeatureArtKind = 'sos' | 'contacts' | 'journey' | 'offline' | 'places' | 'ai';
const ART: Record<FeatureArtKind, React.ReactElement> = {
  sos: (
    <>
      <circle cx="100" cy="64" r="46" fill="#f3d6d2" opacity=".7" />
      <circle cx="100" cy="64" r="32" fill="#e7b7a9" />
      <circle cx="100" cy="64" r="22" fill="url(#il-wine)" />
      <path d="M100 52v14M100 72v.5" stroke="#fbeceb" strokeWidth="4" strokeLinecap="round" />
    </>
  ),
  contacts: (
    <>
      <circle cx="70" cy="58" r="18" fill="url(#il-wine)" />
      <circle cx="116" cy="50" r="14" fill="url(#il-rose)" />
      <path d="M40 100c2-22 16-30 30-30s28 8 30 30z" fill="url(#il-wine)" opacity=".92" />
      <path d="M100 96c2-16 10-24 18-24s20 6 22 24z" fill="url(#il-rose)" />
      <circle cx="146" cy="40" r="5" fill="#c88868" />
    </>
  ),
  journey: (
    <>
      <path d="M30 98c26-8 22-40 48-40s22 30 50 22 20-30 34-38" fill="none" stroke="#e7b7a9" strokeWidth="5" strokeDasharray="2 9" strokeLinecap="round" />
      <circle cx="30" cy="98" r="9" fill="url(#il-rose)" />
      <path d="M162 32c-8 0-14 6-14 14 0 10 14 24 14 24s14-14 14-24c0-8-6-14-14-14z" fill="url(#il-wine)" />
      <circle cx="162" cy="46" r="5" fill="#fbeceb" />
    </>
  ),
  offline: (
    <>
      <path d="M40 66a84 84 0 0 1 120 0M62 86a52 52 0 0 1 76 0" fill="none" stroke="#e7b7a9" strokeWidth="7" strokeLinecap="round" />
      <circle cx="100" cy="104" r="9" fill="url(#il-wine)" />
      <path d="M52 40 148 112" stroke="#fbeceb" strokeWidth="11" strokeLinecap="round" />
      <path d="M52 40 148 112" stroke="url(#il-rose)" strokeWidth="5" strokeLinecap="round" />
    </>
  ),
  places: (
    <>
      <rect x="44" y="40" width="112" height="70" rx="12" fill="#f3d6d2" opacity=".7" />
      <path d="M44 74h112M96 40v70" stroke="#fbeceb" strokeWidth="5" />
      <path d="M118 30c-10 0-18 8-18 18 0 14 18 30 18 30s18-16 18-30c0-10-8-18-18-18z" fill="url(#il-wine)" />
      <circle cx="118" cy="48" r="6" fill="#fbeceb" />
    </>
  ),
  ai: (
    <>
      <rect x="44" y="30" width="86" height="48" rx="18" fill="url(#il-wine)" />
      <path d="M62 78 58 94l22-16z" fill="#580828" />
      <circle cx="72" cy="54" r="5" fill="#fbeceb" />
      <circle cx="88" cy="54" r="5" fill="#fbeceb" opacity=".8" />
      <circle cx="104" cy="54" r="5" fill="#fbeceb" opacity=".6" />
      <rect x="98" y="80" width="64" height="34" rx="14" fill="url(#il-rose)" />
      <path d="M144 114l8 12-2-12z" fill="#c88868" />
    </>
  ),
};
export function FeatureArt({ kind, className = 'h-28 w-full' }: { kind: FeatureArtKind; className?: string }) {
  return (
    <svg viewBox="0 0 200 130" className={className} aria-hidden="true" focusable="false" preserveAspectRatio="xMidYMid meet">
      <Defs />
      {ART[kind]}
    </svg>
  );
}
/** Hero backdrop: soft orbs and sparkles. */
export function HeroOrbs({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 400 400" className={className} aria-hidden="true" focusable="false">
      <Defs />
      <circle cx="260" cy="150" r="140" fill="url(#il-rose)" opacity=".16" />
      <circle cx="120" cy="290" r="100" fill="#fbeceb" opacity=".07" />
      <circle cx="340" cy="330" r="48" fill="url(#il-rose)" opacity=".22" />
      <path d="M70 90l5 12 12 5-12 5-5 12-5-12-12-5 12-5z" fill="#ecb9a2" opacity=".7" />
      <path d="M330 60l4 9 9 4-9 4-4 9-4-9-9-4 9-4z" fill="#ecb9a2" opacity=".6" />
    </svg>
  );
}
/** Small friendly portrait for the Girl AI companion (original artwork, not a real person). */
export function MiniAvatar({ className = 'h-12 w-12' }: { className?: string }) {
  return (
    <svg viewBox="0 0 96 96" className={className} aria-hidden="true" focusable="false">
      <Defs />
      <circle cx="48" cy="48" r="48" fill="url(#il-blush)" />
      <path d="M20 96c2-20 14-28 28-28s26 8 28 28z" fill="url(#il-wine)" />
      <path d="M26 50c-2-22 10-34 22-34s26 10 22 34c-1 6-4 10-4 10V44c-8-2-14-8-16-14-3 8-10 13-20 14v16s-3-4-4-10z" fill="#480818" />
      <ellipse cx="48" cy="50" rx="15" ry="18" fill="#f2cdbb" />
      <path d="M33 44c9-1 15-7 17-13 3 6 8 11 15 13v-4c0-12-6-20-17-20s-15 8-15 20z" fill="#480818" />
      <circle cx="42" cy="51" r="1.8" fill="#480818" />
      <circle cx="54" cy="51" r="1.8" fill="#480818" />
      <path d="M43 59c3 3 7 3 10 0" fill="none" stroke="#a8504e" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}
