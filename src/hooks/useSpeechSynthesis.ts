import { useCallback, useEffect, useRef, useState } from 'react';
import type { VoiceLanguage } from './useSpeechRecognition';

/**
 * Spoken replies through the browser's speechSynthesis.
 *
 * Voice choice: a voice whose language matches, preferring female-sounding and natural/neural voices.
 * Browsers do not expose a voice's gender, so "female" is a best-effort guess from the voice name.
 * Roman Urdu text is read with an English voice (approximate). If the device has no Urdu voice,
 * `voiceAvailable` is false and nothing is spoken: the reply stays visible as text.
 * Nothing is ever spoken while `muted` is true.
 */

export function synthesisLang(l: VoiceLanguage): string {
  return l === 'ur' ? 'ur-PK' : 'en-US';
}

const FEMALE = /female|woman|zira|samantha|susan|victoria|karen|moira|tessa|fiona|allison|ava\b|aria|jenny|salma|uzma|hazel|serena|catherine|emma|joanna|kendra|kimberly|salli|ivy|amy|google uk english female/i;
const NATURAL = /natural|neural|premium|enhanced|online|google/i;

function langOf(v: SpeechSynthesisVoice): string {
  return (v.lang ?? '').replace('_', '-').toLowerCase();
}

/** Pure voice picker. Returns null when no voice matches the language (caller falls back to the default). */
export function pickVoice(voices: readonly SpeechSynthesisVoice[], lang: string): SpeechSynthesisVoice | null {
  const want = lang.toLowerCase();
  const base = want.split('-')[0] ?? want;
  const matches = voices.filter((v) => langOf(v) === want || langOf(v).split('-')[0] === base);
  if (matches.length === 0) return null;
  const score = (v: SpeechSynthesisVoice) =>
    (langOf(v) === want ? 4 : 0) + (FEMALE.test(v.name) ? 2 : 0) + (NATURAL.test(v.name) ? 1 : 0);
  return [...matches].sort((a, b) => score(b) - score(a))[0] ?? null;
}

export function isSynthesisSupported(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window && typeof SpeechSynthesisUtterance !== 'undefined';
}

export interface UseSpeechSynthesisOptions {
  lang: VoiceLanguage;
  /** Speaker off. Cancels current speech and blocks new speech. */
  muted?: boolean;
}

export interface SpeechSynthesisState {
  supported: boolean;
  /** False when unsupported, or when Urdu was requested and the device has no Urdu voice. */
  voiceAvailable: boolean;
  voice: SpeechSynthesisVoice | null;
  speaking: boolean;
  /** The utterance being spoken (feeds mouth movement). */
  utterance: SpeechSynthesisUtterance | null;
  /** Resolves true when the utterance finished, false when nothing was spoken. */
  speak: (text: string) => Promise<boolean>;
  cancel: () => void;
  pause: () => void;
  resume: () => void;
}

export function useSpeechSynthesis({ lang, muted = false }: UseSpeechSynthesisOptions): SpeechSynthesisState {
  const supported = isSynthesisSupported();
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>(() => (supported ? window.speechSynthesis.getVoices() : []));
  const [speaking, setSpeaking] = useState(false);
  const [utterance, setUtterance] = useState<SpeechSynthesisUtterance | null>(null);
  const resolveRef = useRef<((ok: boolean) => void) | null>(null);

  useEffect(() => {
    if (!supported) return;
    const synth = window.speechSynthesis;
    const load = () => setVoices(synth.getVoices());
    load();
    synth.addEventListener?.('voiceschanged', load);
    return () => synth.removeEventListener?.('voiceschanged', load);
  }, [supported]);

  const tag = synthesisLang(lang);
  const voice = supported ? pickVoice(voices, tag) : null;
  const needsUrdu = tag.startsWith('ur');
  const voiceAvailable = supported && (!needsUrdu || voice !== null);

  const cancel = useCallback(() => {
    if (isSynthesisSupported()) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        /* ignore */
      }
    }
    resolveRef.current?.(false);
    resolveRef.current = null;
    setSpeaking(false);
    setUtterance(null);
  }, []);

  const speak = useCallback(
    (text: string): Promise<boolean> => {
      if (muted || !supported || !voiceAvailable || !text.trim()) return Promise.resolve(false);
      cancel();
      return new Promise<boolean>((resolve) => {
        const u = new SpeechSynthesisUtterance(text);
        u.lang = tag;
        if (voice) u.voice = voice;
        const finish = (ok: boolean) => {
          if (resolveRef.current === resolve) resolveRef.current = null;
          setSpeaking(false);
          setUtterance((cur) => (cur === u ? null : cur));
          resolve(ok);
        };
        u.onstart = () => setSpeaking(true);
        u.onend = () => finish(true);
        u.onerror = () => finish(false);
        resolveRef.current = resolve;
        setUtterance(u);
        setSpeaking(true);
        window.speechSynthesis.speak(u);
      });
    },
    [muted, supported, voiceAvailable, tag, voice, cancel],
  );

  const pause = useCallback(() => {
    if (isSynthesisSupported()) window.speechSynthesis.pause();
  }, []);
  const resume = useCallback(() => {
    if (isSynthesisSupported()) window.speechSynthesis.resume();
  }, []);

  useEffect(() => {
    if (muted) cancel();
  }, [muted, cancel]);

  useEffect(() => () => cancel(), [cancel]);

  return { supported, voiceAvailable, voice, speaking, utterance, speak, cancel, pause, resume };
}
