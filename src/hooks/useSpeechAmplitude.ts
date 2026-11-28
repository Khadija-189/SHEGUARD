import { useEffect, useState } from 'react';

/**
 * Mouth-movement signal for native speech synthesis.
 *
 * HONESTY NOTE: browsers do not expose the audio of `speechSynthesis` to an AnalyserNode, so
 * true phoneme lip-sync is not possible. This hook produces an APPROXIMATION:
 *  - when the utterance emits `boundary` events, the mouth is pulsed once per word/char event;
 *  - otherwise (e.g. Safari) a fixed-rate talking pattern is used while speech is active.
 * `isApproximate` is always true so callers can state this in the UI / report.
 */

export const FALLBACK_START_DELAY_MS = 450;
export const TICK_MS = 70;
const BOUNDARY_DECAY_MS = 260;

export function clamp01(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return n < 0 ? 0 : n > 1 ? 1 : n;
}

export interface SpeechAmplitude {
  /** Mouth openness 0..1 (always within range). */
  amplitude: number;
  /** Always true: this is not phoneme-accurate lip-sync. */
  isApproximate: true;
  /** True once the fixed-rate fallback is driving the mouth (no boundary events seen). */
  usingFallback: boolean;
}

export interface UseSpeechAmplitudeOptions {
  /** True while the assistant is speaking. */
  speaking: boolean;
  /** The utterance being spoken; its `boundary` events drive the mouth when available. */
  utterance?: SpeechSynthesisUtterance | null;
  /** When true the hook stays at 0 (prefers-reduced-motion). */
  disabled?: boolean;
}

/** Deterministic talking pattern for the fallback (two overlapping sines, ~3-4 syllables/s). */
export function fallbackLevel(tMs: number): number {
  const t = tMs / 1000;
  const v = 0.5 + 0.32 * Math.sin(t * 2 * Math.PI * 3.4) + 0.18 * Math.sin(t * 2 * Math.PI * 1.3 + 1);
  return clamp01(v);
}

export function useSpeechAmplitude({ speaking, utterance, disabled = false }: UseSpeechAmplitudeOptions): SpeechAmplitude {
  const [amplitude, setAmplitude] = useState(0);
  const [usingFallback, setUsingFallback] = useState(false);

  useEffect(() => {
    if (!speaking || disabled) {
      setAmplitude(0);
      setUsingFallback(false);
      return;
    }
    const startedAt = Date.now();
    let lastBoundaryAt = -Infinity;
    let lastPeak = 0;
    let boundarySeen = false;
    let fallback = false;
    let n = 0;

    const onBoundary = () => {
      boundarySeen = true;
      lastBoundaryAt = Date.now();
      n += 1;
      // Vary the peak per event so consecutive words do not look identical.
      lastPeak = clamp01(0.55 + 0.4 * (((n * 37) % 10) / 10));
    };
    utterance?.addEventListener?.('boundary', onBoundary);

    const id = setInterval(() => {
      const now = Date.now();
      if (!boundarySeen && now - startedAt >= FALLBACK_START_DELAY_MS) {
        if (!fallback) {
          fallback = true;
          setUsingFallback(true);
        }
        setAmplitude(fallbackLevel(now - startedAt));
        return;
      }
      if (boundarySeen) {
        const age = now - lastBoundaryAt;
        setAmplitude(clamp01(lastPeak * (1 - age / BOUNDARY_DECAY_MS)));
      } else {
        setAmplitude(0);
      }
    }, TICK_MS);

    return () => {
      clearInterval(id);
      utterance?.removeEventListener?.('boundary', onBoundary);
      setAmplitude(0);
      setUsingFallback(false);
    };
  }, [speaking, utterance, disabled]);

  return { amplitude: clamp01(amplitude), isApproximate: true, usingFallback };
}
