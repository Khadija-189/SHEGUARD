import { useEffect, useState } from 'react';

/**
 * Live microphone level (RMS) for the listening animation.
 * Audio is only measured by an AnalyserNode: it is never recorded, stored or transmitted,
 * and it is not routed to the speakers. All tracks are stopped on cleanup.
 */

export type MicStatus = 'idle' | 'starting' | 'active' | 'denied' | 'unsupported';

export const MIC_TICK_MS = 60;
/** RMS of ordinary speech is ~0.05-0.2; scale so it fills the 0..1 range. */
const GAIN = 5;

export function clamp01(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return n < 0 ? 0 : n > 1 ? 1 : n;
}

/** RMS of time-domain byte samples (128 = silence), scaled to 0..1. */
export function rmsFromBytes(data: ArrayLike<number>): number {
  if (data.length === 0) return 0;
  let sum = 0;
  for (let i = 0; i < data.length; i++) {
    const v = ((data[i] ?? 128) - 128) / 128;
    sum += v * v;
  }
  return clamp01(Math.sqrt(sum / data.length) * GAIN);
}

export interface MicAmplitude {
  amplitude: number;
  status: MicStatus;
}

type AudioCtxCtor = typeof AudioContext;

function getAudioContextCtor(): AudioCtxCtor | undefined {
  if (typeof window === 'undefined') return undefined;
  const w = window as unknown as { AudioContext?: AudioCtxCtor; webkitAudioContext?: AudioCtxCtor };
  return w.AudioContext ?? w.webkitAudioContext;
}

export function useMicAmplitude(active: boolean): MicAmplitude {
  const [amplitude, setAmplitude] = useState(0);
  const [status, setStatus] = useState<MicStatus>('idle');

  useEffect(() => {
    if (!active) {
      setAmplitude(0);
      setStatus('idle');
      return;
    }
    const Ctor = getAudioContextCtor();
    const gum = typeof navigator !== 'undefined' ? navigator.mediaDevices?.getUserMedia : undefined;
    if (!Ctor || !gum) {
      setStatus('unsupported');
      return;
    }

    let cancelled = false;
    let stream: MediaStream | null = null;
    let ctx: AudioContext | null = null;
    let timer: ReturnType<typeof setInterval> | null = null;

    const stop = () => {
      if (timer) clearInterval(timer);
      timer = null;
      stream?.getTracks().forEach((t) => t.stop());
      stream = null;
      if (ctx) {
        void Promise.resolve(ctx.close()).catch(() => undefined);
        ctx = null;
      }
    };

    setStatus('starting');
    navigator.mediaDevices
      .getUserMedia({ audio: true })
      .then((s) => {
        if (cancelled) {
          s.getTracks().forEach((t) => t.stop());
          return;
        }
        stream = s;
        try {
          ctx = new Ctor();
          const analyser = ctx.createAnalyser();
          analyser.fftSize = 512;
          ctx.createMediaStreamSource(s).connect(analyser);
          const buf = new Uint8Array(analyser.fftSize);
          timer = setInterval(() => {
            analyser.getByteTimeDomainData(buf);
            setAmplitude(rmsFromBytes(buf));
          }, MIC_TICK_MS);
          setStatus('active');
        } catch {
          stop();
          setStatus('unsupported');
        }
      })
      .catch(() => {
        if (!cancelled) setStatus('denied');
      });

    return () => {
      cancelled = true;
      stop();
      setAmplitude(0);
    };
  }, [active]);

  return { amplitude: clamp01(amplitude), status };
}
