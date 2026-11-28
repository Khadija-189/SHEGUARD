import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * Voice input through the browser's Web Speech API (SpeechRecognition / webkitSpeechRecognition).
 *
 * HONESTY NOTES
 *  - Browsers such as Chrome send the microphone audio to their own speech service to produce text.
 *    SHEGUARD does not record or store audio. VOICE_PRIVACY_NOTE is meant to be shown in the UI.
 *  - Roman Urdu has no recogniser of its own: it uses en-US, which is only an approximation.
 */

export type VoiceLanguage = 'en' | 'ur' | 'ur-roman';
export type RecognitionStatus = 'idle' | 'listening' | 'denied' | 'unsupported' | 'error';

export const VOICE_PRIVACY_NOTE =
  "Voice input may be processed by your browser vendor's speech service (for example Google in Chrome). SHEGUARD does not record or store your audio.";

export const VOICE_LANGUAGE_LABELS: Record<VoiceLanguage, string> = {
  en: 'English',
  ur: 'Urdu (اردو)',
  'ur-roman': 'Roman Urdu (approximate)',
};

/** BCP-47 tag used for recognition. Roman Urdu falls back to en-US as an honest approximation. */
export function recognitionLang(l: VoiceLanguage): string {
  return l === 'ur' ? 'ur-PK' : 'en-US';
}

interface RecResultAlt {
  transcript: string;
}
interface RecResult {
  isFinal: boolean;
  length: number;
  [index: number]: RecResultAlt;
}
interface RecEvent {
  resultIndex: number;
  results: { length: number; [index: number]: RecResult };
}
export interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onstart: (() => void) | null;
  onresult: ((e: RecEvent) => void) | null;
  onerror: ((e: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}
type RecognitionCtor = new () => SpeechRecognitionLike;

export function getRecognitionCtor(): RecognitionCtor | undefined {
  if (typeof window === 'undefined') return undefined;
  const w = window as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition;
}

export interface UseSpeechRecognitionOptions {
  lang: VoiceLanguage;
  /** Called once per recognised utterance with the final transcript. */
  onFinal?: (text: string) => void;
  /** Called when a listening session ends; `hadResult` is false for silence or errors. */
  onEnd?: (hadResult: boolean) => void;
}

export interface SpeechRecognitionState {
  supported: boolean;
  status: RecognitionStatus;
  /** Live (not yet final) words. */
  interim: string;
  /** Last final transcript. */
  finalText: string;
  /** Raw error code for `error` status. */
  error: string | null;
  start: () => void;
  /** Stops listening immediately and discards any pending result. */
  stop: () => void;
}

export function useSpeechRecognition({ lang, onFinal, onEnd }: UseSpeechRecognitionOptions): SpeechRecognitionState {
  const supported = getRecognitionCtor() !== undefined;
  const [status, setStatus] = useState<RecognitionStatus>(supported ? 'idle' : 'unsupported');
  const [interim, setInterim] = useState('');
  const [finalText, setFinalText] = useState('');
  const [error, setError] = useState<string | null>(null);

  const recRef = useRef<SpeechRecognitionLike | null>(null);
  const onFinalRef = useRef(onFinal);
  onFinalRef.current = onFinal;
  const onEndRef = useRef(onEnd);
  onEndRef.current = onEnd;

  const stop = useCallback(() => {
    const rec = recRef.current;
    recRef.current = null;
    if (rec) {
      rec.onstart = rec.onresult = rec.onerror = rec.onend = null;
      try {
        rec.abort();
      } catch {
        /* already stopped */
      }
    }
    setInterim('');
    setStatus((s) => (s === 'listening' ? 'idle' : s));
  }, []);

  const start = useCallback(() => {
    const Ctor = getRecognitionCtor();
    if (!Ctor) {
      setStatus('unsupported');
      return;
    }
    if (recRef.current) return;
    const rec = new Ctor();
    rec.lang = recognitionLang(lang);
    rec.continuous = false;
    rec.interimResults = true;
    rec.maxAlternatives = 1;
    let hadResult = false;
    const mine = () => recRef.current === rec;

    rec.onstart = () => {
      if (mine()) setStatus('listening');
    };
    rec.onresult = (e) => {
      if (!mine()) return;
      let interimText = '';
      let finalPart = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i];
        const t = r?.[0]?.transcript ?? '';
        if (r?.isFinal) finalPart += t;
        else interimText += t;
      }
      setInterim(interimText.trim());
      const finalTrim = finalPart.trim();
      if (finalTrim) {
        hadResult = true;
        setFinalText(finalTrim);
        setInterim('');
        onFinalRef.current?.(finalTrim);
      }
    };
    rec.onerror = (e) => {
      if (!mine()) return;
      const code = e.error ?? 'unknown';
      if (code === 'not-allowed' || code === 'service-not-allowed') setStatus('denied');
      else if (code === 'no-speech' || code === 'aborted') setStatus('idle');
      else {
        setError(code);
        setStatus('error');
      }
    };
    rec.onend = () => {
      if (!mine()) return;
      recRef.current = null;
      setInterim('');
      setStatus((s) => (s === 'listening' ? 'idle' : s));
      onEndRef.current?.(hadResult);
    };

    recRef.current = rec;
    setError(null);
    setStatus('listening');
    try {
      rec.start();
    } catch {
      recRef.current = null;
      setError('start-failed');
      setStatus('error');
    }
  }, [lang]);

  // Release the recogniser on unmount.
  useEffect(() => () => stop(), [stop]);

  return { supported, status, interim, finalText, error, start, stop };
}
