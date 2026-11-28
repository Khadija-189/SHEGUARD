import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MIC_TICK_MS, rmsFromBytes, useMicAmplitude } from './useMicAmplitude';

const stopTrack = vi.fn();
const closeCtx = vi.fn(() => Promise.resolve());
let sample = 128;

class FakeAudioContext {
  createAnalyser() {
    return {
      fftSize: 0,
      getByteTimeDomainData: (buf: Uint8Array) => buf.fill(sample),
    };
  }
  createMediaStreamSource() {
    return { connect: vi.fn() };
  }
  close = closeCtx;
}

function setup(getUserMedia: unknown) {
  Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: getUserMedia ? { getUserMedia } : undefined });
}

describe('useMicAmplitude', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    stopTrack.mockClear();
    closeCtx.mockClear();
    sample = 128;
    (window as unknown as { AudioContext: unknown }).AudioContext = FakeAudioContext;
  });
  afterEach(() => {
    vi.useRealTimers();
    delete (window as unknown as { AudioContext?: unknown }).AudioContext;
  });

  it('computes clamped RMS', () => {
    expect(rmsFromBytes([128, 128])).toBe(0);
    expect(rmsFromBytes([255, 0, 255, 0])).toBe(1);
    expect(rmsFromBytes([])).toBe(0);
  });

  it('reports level while active and stops all tracks and closes the context on cleanup', async () => {
    setup(vi.fn().mockResolvedValue({ getTracks: () => [{ stop: stopTrack }, { stop: stopTrack }] }));
    const { result, unmount } = renderHook(() => useMicAmplitude(true));
    await act(async () => {
      await Promise.resolve();
    });
    expect(result.current.status).toBe('active');
    sample = 200;
    act(() => {
      vi.advanceTimersByTime(MIC_TICK_MS + 1);
    });
    expect(result.current.amplitude).toBeGreaterThan(0);
    expect(result.current.amplitude).toBeLessThanOrEqual(1);
    unmount();
    expect(stopTrack).toHaveBeenCalledTimes(2);
    expect(closeCtx).toHaveBeenCalled();
  });

  it('stops tracks that arrive after the hook was deactivated', async () => {
    let resolve!: (s: unknown) => void;
    setup(vi.fn(() => new Promise((r) => (resolve = r))));
    const { unmount } = renderHook(() => useMicAmplitude(true));
    unmount();
    await act(async () => {
      resolve({ getTracks: () => [{ stop: stopTrack }] });
      await Promise.resolve();
    });
    expect(stopTrack).toHaveBeenCalledTimes(1);
  });

  it('handles denied permission', async () => {
    setup(vi.fn().mockRejectedValue(new DOMException('no', 'NotAllowedError')));
    const { result } = renderHook(() => useMicAmplitude(true));
    await act(async () => {
      await Promise.resolve();
    });
    expect(result.current.status).toBe('denied');
    expect(result.current.amplitude).toBe(0);
  });

  it('handles unsupported browsers', () => {
    setup(undefined);
    const { result } = renderHook(() => useMicAmplitude(true));
    expect(result.current.status).toBe('unsupported');
  });

  it('does not request the mic while inactive', () => {
    const gum = vi.fn();
    setup(gum);
    const { result } = renderHook(() => useMicAmplitude(false));
    expect(gum).not.toHaveBeenCalled();
    expect(result.current.status).toBe('idle');
  });
});
