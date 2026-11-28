import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FALLBACK_START_DELAY_MS, clamp01, fallbackLevel, useSpeechAmplitude } from './useSpeechAmplitude';

describe('useSpeechAmplitude', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('is always flagged approximate and clamps values', () => {
    expect(clamp01(5)).toBe(1);
    expect(clamp01(-1)).toBe(0);
    for (let t = 0; t < 5000; t += 37) {
      const v = fallbackLevel(t);
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(1);
    }
    const { result } = renderHook(() => useSpeechAmplitude({ speaking: false }));
    expect(result.current.isApproximate).toBe(true);
    expect(result.current.amplitude).toBe(0);
  });

  it('pulses on boundary events and does not use the fallback', () => {
    const utt = new EventTarget() as unknown as SpeechSynthesisUtterance;
    const { result } = renderHook(() => useSpeechAmplitude({ speaking: true, utterance: utt }));
    act(() => {
      vi.advanceTimersByTime(100);
      utt.dispatchEvent(new Event('boundary'));
      vi.advanceTimersByTime(80);
    });
    expect(result.current.amplitude).toBeGreaterThan(0);
    expect(result.current.amplitude).toBeLessThanOrEqual(1);
    act(() => {
      vi.advanceTimersByTime(FALLBACK_START_DELAY_MS + 1000);
    });
    expect(result.current.usingFallback).toBe(false);
    expect(result.current.amplitude).toBe(0);
  });

  it('switches to the fixed-rate fallback when no boundary events arrive', () => {
    const utt = new EventTarget() as unknown as SpeechSynthesisUtterance;
    const { result } = renderHook(() => useSpeechAmplitude({ speaking: true, utterance: utt }));
    expect(result.current.usingFallback).toBe(false);
    const seen = new Set<number>();
    act(() => {
      for (let i = 0; i < 30; i++) {
        vi.advanceTimersByTime(70);
        seen.add(result.current.amplitude);
      }
    });
    expect(result.current.usingFallback).toBe(true);
    expect(result.current.isApproximate).toBe(true);
  });

  it('returns to 0 when speech stops or motion is disabled', () => {
    const { result, rerender } = renderHook((p: { speaking: boolean }) => useSpeechAmplitude({ speaking: p.speaking }), {
      initialProps: { speaking: true },
    });
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    rerender({ speaking: false });
    expect(result.current.amplitude).toBe(0);
    const d = renderHook(() => useSpeechAmplitude({ speaking: true, disabled: true }));
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(d.result.current.amplitude).toBe(0);
  });
});
