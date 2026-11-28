import { useEffect, useId, useRef, useState } from 'react';
import { useMediaQuery } from '../../hooks/useMediaQuery';

/**
 * Original illustrated companion for the Girl AI voice screen (calm, friendly, professional).
 * Not derived from the brand logo and not a depiction of a real person.
 *
 * Mouth movement is an approximation driven by an `amplitude` 0..1 prop; it is not phoneme lip-sync.
 */

export type AvatarState = 'idle' | 'listening' | 'thinking' | 'speaking';
export type Viseme = 'closed' | 'small' | 'medium' | 'wide' | 'rounded';

export const AVATAR_LABELS: Record<AvatarState, string> = {
  idle: 'Girl AI is ready',
  listening: 'Girl AI is listening',
  thinking: 'Girl AI is thinking',
  speaking: 'Girl AI is speaking',
};

export function clampAmplitude(n: number | undefined): number {
  if (typeof n !== 'number' || !Number.isFinite(n)) return 0;
  return n < 0 ? 0 : n > 1 ? 1 : n;
}

export function visemeFor(amplitude: number): Viseme {
  const a = clampAmplitude(amplitude);
  if (a < 0.07) return 'closed';
  if (a < 0.28) return 'small';
  if (a < 0.5) return 'medium';
  if (a < 0.68) return 'rounded';
  return 'wide';
}

const MOUTH: Record<Viseme, { w: number; h: number }> = {
  closed: { w: 22, h: 0 },
  small: { w: 20, h: 4 },
  medium: { w: 23, h: 8 },
  rounded: { w: 13, h: 10 },
  wide: { w: 28, h: 12 },
};

const MOUTH_Y = 136;
const SMILE = 3.5;

function mouthPath(w: number, h: number): string {
  const l = 100 - w / 2;
  const r = 100 + w / 2;
  const smile = SMILE * Math.max(0, 1 - h / 6);
  return `M ${l} ${MOUTH_Y} Q 100 ${MOUTH_Y - 1.5 - h * 0.12} ${r} ${MOUTH_Y} Q 100 ${MOUTH_Y + h * 1.6 + smile} ${l} ${MOUTH_Y} Z`;
}

function useDocumentHidden(): boolean {
  const [hidden, setHidden] = useState(() => typeof document !== 'undefined' && document.hidden);
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const on = () => setHidden(document.hidden);
    on();
    document.addEventListener('visibilitychange', on);
    return () => document.removeEventListener('visibilitychange', on);
  }, []);
  return hidden;
}

export interface AvatarProps {
  state: AvatarState;
  /** Mouth openness while speaking / input level while listening, 0..1. Clamped. */
  amplitude?: number;
  /** Rendered width in px (height follows). */
  size?: number;
  className?: string;
}

const STYLE = `
@keyframes sgav-breathe { 0%,100% { transform: translateY(0) scale(1); } 50% { transform: translateY(1.2px) scale(1.008); } }
@keyframes sgav-sway { 0%,100% { transform: rotate(-0.8deg); } 50% { transform: rotate(0.9deg); } }
@keyframes sgav-dot { 0%,80%,100% { opacity: .25; transform: translateY(0); } 40% { opacity: 1; transform: translateY(-3px); } }
.sgav-body { transform-origin: 100px 230px; }
.sgav-motion .sgav-body { animation: sgav-breathe 4.2s ease-in-out infinite; }
.sgav-motion .sgav-head { animation: sgav-sway 6s ease-in-out infinite; }
.sgav-head { transform-origin: 100px 170px; transform-box: view-box; }
.sgav-motion .sgav-dot { animation: sgav-dot 1.2s ease-in-out infinite; }
.sgav-motion .sgav-dot:nth-child(2) { animation-delay: .15s; }
.sgav-motion .sgav-dot:nth-child(3) { animation-delay: .3s; }
.sgav-paused * { animation-play-state: paused !important; }
.sgav-brow, .sgav-iris { transition: transform .35s ease; }
.sgav-lid { transition: opacity .06s linear; }
.sgav-ring { transition: opacity .3s ease; }
`;

export default function Avatar({ state, amplitude = 0, size = 220, className }: AvatarProps) {
  const uid = useId().replace(/:/g, '');
  const reduced = useMediaQuery('(prefers-reduced-motion: reduce)');
  const hidden = useDocumentHidden();
  const animate = !reduced && !hidden;

  const amp = clampAmplitude(amplitude);
  const mouthAmp = state === 'speaking' ? amp : 0;
  const viseme = visemeFor(mouthAmp);
  const label = AVATAR_LABELS[state];

  // Random-interval blinking.
  const [blink, setBlink] = useState(false);
  useEffect(() => {
    if (!animate) {
      setBlink(false);
      return;
    }
    let t1: ReturnType<typeof setTimeout>;
    let t2: ReturnType<typeof setTimeout>;
    const schedule = () => {
      t1 = setTimeout(() => {
        setBlink(true);
        t2 = setTimeout(() => {
          setBlink(false);
          schedule();
        }, 140);
      }, 2200 + Math.random() * 3800);
    };
    schedule();
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
      setBlink(false);
    };
  }, [animate]);

  // Smooth mouth shape toward the viseme target, written straight to the DOM (no React re-render per frame).
  const mouthRef = useRef<SVGPathElement>(null);
  const cur = useRef({ w: MOUTH.closed.w, h: MOUTH.closed.h });
  const target = useRef(MOUTH[viseme]);
  target.current = MOUTH[viseme];
  useEffect(() => {
    const el = mouthRef.current;
    if (!el) return;
    if (!animate) {
      cur.current = { ...target.current };
      el.setAttribute('d', mouthPath(cur.current.w, cur.current.h));
      el.style.fillOpacity = String(Math.min(1, cur.current.h / 3));
      return;
    }
    let raf = 0;
    const step = () => {
      const c = cur.current;
      const t = target.current;
      c.w += (t.w - c.w) * 0.35;
      c.h += (t.h - c.h) * 0.35;
      el.setAttribute('d', mouthPath(c.w, c.h));
      el.style.fillOpacity = String(Math.min(1, c.h / 3));
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [animate, viseme]);

  // Expression parameters per state.
  const browL = state === 'thinking' ? -6 : state === 'listening' ? -3 : state === 'speaking' ? -amp * 2.5 : 0;
  const browR = state === 'thinking' ? -1 : state === 'listening' ? -3 : state === 'speaking' ? -amp * 2.5 : 0;
  const browTilt = state === 'thinking' ? -4 : 0;
  const gaze = state === 'thinking' ? { x: 3, y: -3 } : state === 'listening' ? { x: 0, y: 0.5 } : { x: 0, y: 0 };
  const ringScale = state === 'listening' ? 1 + amp * 0.06 : 1;

  const g = (n: string) => `${n}-${uid}`;
  const motion = animate ? 'sgav-motion' : '';
  const paused = hidden ? 'sgav-paused' : '';

  return (
    <div
      className={['inline-flex flex-col items-center gap-2', className].filter(Boolean).join(' ')}
      data-testid="girl-ai-avatar"
      data-state={state}
      data-viseme={viseme}
      data-reduced-motion={reduced ? 'true' : 'false'}
      data-paused={hidden ? 'true' : 'false'}
    >
      <style>{STYLE}</style>
      <svg
        role="img"
        aria-label={label}
        viewBox="0 0 200 240"
        width={size}
        height={(size * 240) / 200}
        className={`${motion} ${paused}`.trim()}
        focusable="false"
      >
        <defs>
          <linearGradient id={g('bg')} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#fbeaee" />
            <stop offset="1" stopColor="#f3d3da" />
          </linearGradient>
          <linearGradient id={g('hair')} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#5a1428" />
            <stop offset="1" stopColor="#2e0a16" />
          </linearGradient>
          <linearGradient id={g('top')} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#7a2338" />
            <stop offset="1" stopColor="#4a1020" />
          </linearGradient>
          <linearGradient id={g('gold')} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#e8b9a0" />
            <stop offset="1" stopColor="#c68a72" />
          </linearGradient>
          <clipPath id={g('clip')}>
            <circle cx="100" cy="120" r="96" />
          </clipPath>
        </defs>

        {/* Backdrop and listening halo */}
        <circle cx="100" cy="120" r="96" fill={`url(#${g('bg')})`} />
        <circle
          className="sgav-ring"
          cx="100"
          cy="120"
          r="98"
          fill="none"
          stroke="#b76e79"
          strokeWidth={state === 'listening' ? 3 : 0}
          opacity={state === 'listening' ? 0.35 + amp * 0.65 : 0}
          style={{ transform: `scale(${ringScale})`, transformOrigin: '100px 120px', transition: 'transform .12s ease-out, opacity .3s' }}
        />

        <g clipPath={`url(#${g('clip')})`}>
          <g className="sgav-body">
            {/* Hair behind */}
            <path d="M52 112 C48 52 76 26 100 26 C124 26 152 52 148 112 C150 150 154 190 160 232 L40 232 C46 190 50 150 52 112 Z" fill={`url(#${g('hair')})`} />
            {/* Shoulders and top */}
            <path d="M30 240 C32 204 62 188 100 188 C138 188 168 204 170 240 Z" fill={`url(#${g('top')})`} />
            <path d="M78 190 C88 208 112 208 122 190" fill="none" stroke={`url(#${g('gold')})`} strokeWidth="2.5" strokeLinecap="round" />
            {/* Neck */}
            <path d="M88 160 L88 190 C94 200 106 200 112 190 L112 160 Z" fill="#f0c9b3" />
            <path d="M88 178 C96 186 104 186 112 178 L112 190 C106 200 94 200 88 190 Z" fill="#e3b49b" opacity=".7" />
            {/* Pendant */}
            <circle cx="100" cy="203" r="3.2" fill={`url(#${g('gold')})`} />
          </g>

          <g className="sgav-head">
            {/* Ears and earrings */}
            <ellipse cx="55" cy="112" rx="5" ry="9" fill="#f0c9b3" />
            <ellipse cx="145" cy="112" rx="5" ry="9" fill="#f0c9b3" />
            <circle cx="54" cy="125" r="3" fill={`url(#${g('gold')})`} />
            <circle cx="146" cy="125" r="3" fill={`url(#${g('gold')})`} />
            {/* Face */}
            <path d="M56 106 C56 70 76 58 100 58 C124 58 144 70 144 106 C144 142 124 164 100 164 C76 164 56 142 56 106 Z" fill="#f7d6c2" />
            {/* Fringe: soft side-swept */}
            <path d="M54 110 C50 66 76 40 104 42 C130 44 150 68 146 110 C142 90 134 76 116 70 C100 84 72 84 54 110 Z" fill={`url(#${g('hair')})`} />
            <path d="M70 62 C84 52 104 50 120 56" fill="none" stroke="#8a2f48" strokeWidth="1.6" strokeLinecap="round" opacity=".5" />
            {/* Cheeks */}
            <ellipse cx="73" cy="127" rx="9" ry="5" fill="#e98fa0" opacity=".28" />
            <ellipse cx="127" cy="127" rx="9" ry="5" fill="#e98fa0" opacity=".28" />

            {/* Eyes */}
            {[80, 120].map((cx) => (
              <g key={cx}>
                <ellipse cx={cx} cy="108" rx="8.5" ry="6.5" fill="#fffaf7" />
                <g className="sgav-iris" style={{ transform: `translate(${gaze.x}px, ${gaze.y}px)` }}>
                  <circle cx={cx} cy="108" r="4.6" fill="#4a2a2a" />
                  <circle cx={cx} cy="108" r="2.2" fill="#1c0e10" />
                  <circle cx={cx + 1.6} cy="106.2" r="1.2" fill="#fff" />
                </g>
                {/* Eyelid (skin coloured) closes the eye on blink */}
                <ellipse
                  className="sgav-lid"
                  cx={cx}
                  cy="108"
                  rx="9.4"
                  ry="7.4"
                  fill="#f7d6c2"
                  opacity={blink ? 1 : 0}
                />
                <path d={`M ${cx - 9.5} 107 Q ${cx} ${blink ? 111 : 99} ${cx + 9.5} 107`} fill="none" stroke="#2e0a16" strokeWidth="1.8" strokeLinecap="round" />
              </g>
            ))}

            {/* Brows */}
            <path className="sgav-brow" d="M70 94 Q80 88 90 93" fill="none" stroke="#3a1020" strokeWidth="2.6" strokeLinecap="round" style={{ transform: `translateY(${browL}px) rotate(${browTilt}deg)`, transformOrigin: '80px 92px' }} />
            <path className="sgav-brow" d="M110 93 Q120 88 130 94" fill="none" stroke="#3a1020" strokeWidth="2.6" strokeLinecap="round" style={{ transform: `translateY(${browR}px)`, transformOrigin: '120px 92px' }} />

            {/* Nose */}
            <path d="M100 114 Q96 126 99 129 Q102 130 104 128" fill="none" stroke="#d9a58c" strokeWidth="1.6" strokeLinecap="round" />

            {/* Mouth */}
            <path
              ref={mouthRef}
              data-testid="avatar-mouth"
              d={mouthPath(MOUTH.closed.w, MOUTH.closed.h)}
              fill="#4a0f1e"
              stroke="#b4475f"
              strokeWidth="2.4"
              strokeLinejoin="round"
              style={{ fillOpacity: 0 }}
            />
          </g>
        </g>

        {/* Thinking indicator */}
        {state === 'thinking' && (
          <g aria-hidden="true">
            <g className="sgav-dots" transform="translate(150 40)">
              {[0, 10, 20].map((x) => (
                <circle key={x} className="sgav-dot" cx={x} cy="0" r="3.2" fill="#b76e79" opacity={animate ? undefined : 0.9} />
              ))}
            </g>
          </g>
        )}
        {/* Static speaking indicator for reduced motion */}
        {reduced && state === 'speaking' && (
          <g aria-hidden="true" stroke="#b76e79" strokeWidth="3" strokeLinecap="round" fill="none">
            <path d="M158 36 q8 8 0 16" />
            <path d="M166 30 q12 14 0 28" />
          </g>
        )}
      </svg>
      <span
        className={reduced ? 'text-sm font-medium text-brand-800' : 'sr-only'}
        data-testid="avatar-state-label"
        aria-live="polite"
      >
        {label}
      </span>
    </div>
  );
}
