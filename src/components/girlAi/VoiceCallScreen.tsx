import { useCallback, useEffect, useRef, useState, type FormEvent, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { Link } from 'react-router-dom';
import { Mic, MicOff, PhoneOff, Volume2, VolumeX } from 'lucide-react';
import Avatar, { type AvatarState } from './Avatar';
import type { UiMessage } from './ChatWindow';
import { focusRing } from '../ui';
import { sendMessage } from '../../services/girlAiService';
import { ensureSeeded, listServiceEntries } from '../../services/resourceAdminService';
import { useMicAmplitude } from '../../hooks/useMicAmplitude';
import { useSpeechAmplitude } from '../../hooks/useSpeechAmplitude';
import {
  VOICE_LANGUAGE_LABELS,
  VOICE_PRIVACY_NOTE,
  useSpeechRecognition,
  type VoiceLanguage,
} from '../../hooks/useSpeechRecognition';
import { useSpeechSynthesis } from '../../hooks/useSpeechSynthesis';

export const MSG_UNSUPPORTED = 'Voice recognition is not supported in this browser. You can type below instead.';
export const MSG_DENIED = 'Microphone access denied: use text chat';
export const MSG_DENIED_HELP =
  "To use voice, allow microphone access in your browser's site settings (the lock icon beside the address bar), then start the call again.";
export const MSG_NO_SYNTH = 'Spoken replies are not available in this browser. Replies appear as text.';
export const MSG_NO_URDU_VOICE = 'No Urdu voice is installed on this device. Replies appear as text.';
export const NOT_A_PHONE_CALL =
  'This is not a phone call. Girl AI is an AI companion, not a person, doctor, counsellor, police or emergency service.';

/** After this many silent listening rounds in a row the loop pauses until the user taps Talk. */
const MAX_SILENT_RUNS = 3;

interface Entry {
  id: string;
  role: 'user' | 'assistant';
  text: string;
}

export interface VoiceCallScreenProps {
  open: boolean;
  onClose: () => void;
  /** Earlier chat messages, sent as context. */
  history?: Array<{ role: 'user' | 'assistant'; content: string }>;
  /** Lets the chat page record each completed voice turn. */
  onTurn?: (user: UiMessage, assistant: UiMessage) => void;
}

const newId = () => `${Date.now()}-${Math.random().toString(36).slice(2)}`;

export default function VoiceCallScreen(props: VoiceCallScreenProps) {
  // Unmounting the inner component is what releases recognition, synthesis and microphone tracks.
  return props.open ? <CallScreen {...props} /> : null;
}

function CallScreen({ onClose, history = [], onTurn }: VoiceCallScreenProps) {
  const [lang, setLang] = useState<VoiceLanguage>('en');
  const [micMuted, setMicMuted] = useState(false);
  const [speakerOn, setSpeakerOn] = useState(true);
  const [entries, setEntries] = useState<Entry[]>([]);
  const [busy, setBusy] = useState(false);
  const [thinking, setThinking] = useState(false);
  const [emergency, setEmergency] = useState(false);
  const [autoPaused, setAutoPaused] = useState(false);
  const [text, setText] = useState('');
  const [ended, setEnded] = useState(false);

  const alive = useRef(true);
  const busyRef = useRef(false);
  const silentRuns = useRef(0);
  const convo = useRef(history.slice());
  const dialogRef = useRef<HTMLDivElement>(null);
  const endRef = useRef<HTMLButtonElement>(null);
  const onTurnRef = useRef(onTurn);
  onTurnRef.current = onTurn;
  const synthRef = useRef<ReturnType<typeof useSpeechSynthesis> | null>(null);

  const synth = useSpeechSynthesis({ lang, muted: !speakerOn });
  synthRef.current = synth;

  const handleTurn = useCallback(
    async (raw: string) => {
      const said = raw.trim();
      if (!said || busyRef.current) return;
      busyRef.current = true;
      silentRuns.current = 0;
      setBusy(true);
      setThinking(true);
      setEntries((e) => [...e, { id: newId(), role: 'user', text: said }]);
      try {
        let crisis: Array<{ name: string; number: string }> = [];
        try {
          await ensureSeeded();
          crisis = (await listServiceEntries())
            .filter((x) => x.verificationStatus === 'verified')
            .map((x) => ({ name: x.name, number: x.number }));
        } catch {
          crisis = [];
        }
        const reply = await sendMessage(said, convo.current, crisis);
        if (!alive.current) return;
        const flagged = reply.flags.danger || reply.flags.selfHarm || reply.flags.abuse;
        convo.current = [...convo.current, { role: 'user', content: said }, { role: 'assistant', content: reply.content }];
        setEntries((e) => [...e, { id: newId(), role: 'assistant', text: reply.content }]);
        if (flagged) setEmergency(true);
        const now = new Date().toISOString();
        onTurnRef.current?.(
          { id: newId(), role: 'user', content: said, language: reply.language, source: 'local-demo', createdAt: now },
          { id: newId(), role: 'assistant', content: reply.content, language: reply.language, source: reply.source, createdAt: now, showEmergencyActions: flagged },
        );
        setThinking(false);
        await synthRef.current?.speak(reply.content);
      } finally {
        busyRef.current = false;
        if (alive.current) {
          setThinking(false);
          setBusy(false);
        }
      }
    },
    [],
  );

  const rec = useSpeechRecognition({
    lang,
    onFinal: (t) => void handleTurn(t),
    onEnd: (hadResult) => {
      if (hadResult) silentRuns.current = 0;
      else if (++silentRuns.current >= MAX_SILENT_RUNS) setAutoPaused(true);
    },
  });

  const micDenied = rec.status === 'denied';
  const micWanted = rec.supported && !ended && !micMuted && !micDenied;
  const mic = useMicAmplitude(micWanted);
  const denied = micDenied || mic.status === 'denied';
  const listening = rec.status === 'listening' && !micMuted;
  const speaking = synth.speaking;
  const speech = useSpeechAmplitude({ speaking, utterance: synth.utterance });

  const avatarState: AvatarState = thinking ? 'thinking' : speaking ? 'speaking' : listening ? 'listening' : 'idle';
  const amplitude = avatarState === 'speaking' ? speech.amplitude : avatarState === 'listening' ? mic.amplitude : 0;

  // Auto-listen loop: listen -> (turn) -> speak -> listen again.
  useEffect(() => {
    if (ended || !rec.supported || micMuted || denied || autoPaused) return;
    if (rec.status !== 'idle' || busy || speaking) return;
    rec.start();
  }, [rec, ended, micMuted, denied, autoPaused, busy, speaking]);

  useEffect(() => {
    if (micMuted || denied) rec.stop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [micMuted, denied]);

  const end = useCallback(() => {
    alive.current = false;
    setEnded(true);
    rec.stop();
    synthRef.current?.cancel();
    onClose();
  }, [rec, onClose]);
  const endRefFn = useRef(end);
  endRefFn.current = end;

  useEffect(
    () => () => {
      alive.current = false;
    },
    [],
  );

  // Escape ends the call; focus starts on End call and returns to the opener afterwards.
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    endRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') endRefFn.current();
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      opener?.focus?.();
    };
  }, []);

  function trapTab(e: ReactKeyboardEvent<HTMLDivElement>) {
    if (e.key !== 'Tab') return;
    const nodes = dialogRef.current?.querySelectorAll<HTMLElement>(
      'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
    );
    if (!nodes || nodes.length === 0) return;
    const first = nodes[0]!;
    const last = nodes[nodes.length - 1]!;
    const active = document.activeElement;
    if (e.shiftKey && (active === first || !dialogRef.current?.contains(active))) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && (active === last || !dialogRef.current?.contains(active))) {
      e.preventDefault();
      first.focus();
    }
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    const t = text;
    setText('');
    void handleTurn(t);
  }

  function talk() {
    silentRuns.current = 0;
    setAutoPaused(false);
    if (micMuted) setMicMuted(false);
    else if (rec.status === 'idle' && !busy) rec.start();
  }

  function changeLang(next: VoiceLanguage) {
    rec.stop();
    synthRef.current?.cancel();
    setLang(next);
  }

  const stateLabel = thinking ? 'Thinking' : speaking ? 'Speaking' : listening ? 'Listening' : micMuted ? 'Muted' : 'Ready';
  let notice: string | null = null;
  if (!rec.supported) notice = MSG_UNSUPPORTED;
  else if (denied) notice = MSG_DENIED;
  else if (rec.status === 'error') notice = `Voice recognition stopped (${rec.error ?? 'error'}). You can type instead.`;
  else if (micMuted) notice = 'Microphone is muted. Unmute to speak, or type below.';
  else if (autoPaused) notice = 'Paused because nothing was heard. Tap Talk to continue.';
  const synthNotice = !synth.supported ? MSG_NO_SYNTH : !synth.voiceAvailable ? MSG_NO_URDU_VOICE : null;

  const btn = `inline-flex min-h-[48px] min-w-[48px] flex-col items-center justify-center gap-0.5 rounded-full px-3 py-2 text-xs font-semibold ${focusRing}`;
  const linkBase = `inline-flex min-h-[44px] items-center rounded-full px-4 py-2 font-semibold ${focusRing}`;

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-blush-100 text-brand-800" data-testid="voice-call-screen">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label="Girl AI voice call"
        onKeyDown={trapTab}
        className="mx-auto flex min-h-full w-full max-w-md flex-col items-center gap-3 p-4"
      >
        <h2 className="text-lg font-bold">Girl AI voice chat</h2>
        <p className="text-center text-xs" data-testid="call-disclaimer">
          {NOT_A_PHONE_CALL}
        </p>

        <Avatar state={avatarState} amplitude={amplitude} size={150} />
        <p role="status" aria-live="polite" data-testid="call-state" className="text-base font-bold">
          {stateLabel}
        </p>

        {notice && (
          <div role="alert" data-testid="call-notice" className="w-full rounded-lg border border-brand-700 bg-white p-2 text-sm">
            <p className="font-semibold">{notice}</p>
            {denied && <p className="mt-1">{MSG_DENIED_HELP}</p>}
          </div>
        )}
        {synthNotice && (
          <p data-testid="synth-notice" className="w-full rounded-lg bg-white p-2 text-sm">
            {synthNotice}
          </p>
        )}

        {emergency && (
          <div role="group" aria-label="Emergency options" data-testid="call-emergency" className="w-full rounded-lg border-2 border-red-700 bg-white p-3">
            <p className="mb-2 font-bold">If you are in danger, get help now.</p>
            <div className="flex flex-wrap gap-2">
              <Link to="/sos" onClick={end} className={`${linkBase} bg-red-700 text-white hover:bg-red-800`}>
                Open SOS
              </Link>
              <Link to="/emergency-services" onClick={end} className={`${linkBase} border border-brand-700 bg-ivory-50 text-brand-700 hover:bg-blush-100`}>
                Emergency Services
              </Link>
            </div>
          </div>
        )}

        <div
          role="log"
          aria-live="polite"
          aria-label="Live transcript"
          data-testid="call-transcript"
          className="max-h-40 min-h-[64px] w-full space-y-1 overflow-y-auto rounded-lg bg-white p-2 text-sm"
        >
          {entries.length === 0 && !rec.interim && <p className="text-brand-700">Your words and Girl AI's replies appear here.</p>}
          {entries.map((m) => (
            <p key={m.id} data-testid={`call-${m.role}`} className={m.role === 'user' ? 'font-semibold' : ''}>
              <span className="sr-only">{m.role === 'user' ? 'You: ' : 'Girl AI: '}</span>
              {m.text}
            </p>
          ))}
          {rec.interim && (
            <p data-testid="call-interim" className="italic">
              {rec.interim}…
            </p>
          )}
        </div>

        <div className="flex w-full items-center justify-center gap-2" role="group" aria-label="Call controls">
          <button
            type="button"
            onClick={() => setMicMuted((m) => !m)}
            aria-pressed={micMuted}
            aria-label={micMuted ? 'Unmute microphone' : 'Mute microphone'}
            className={`${btn} ${micMuted ? 'bg-brand-800 text-white' : 'border border-brand-700 bg-white text-brand-800'}`}
          >
            {micMuted ? <MicOff aria-hidden="true" className="h-5 w-5" /> : <Mic aria-hidden="true" className="h-5 w-5" />}
            {micMuted ? 'Unmute' : 'Mute'}
          </button>
          <button
            type="button"
            onClick={talk}
            disabled={!rec.supported || denied || busy}
            className={`${btn} border border-brand-700 bg-white text-brand-800 disabled:opacity-50`}
          >
            <Mic aria-hidden="true" className="h-5 w-5" />
            Talk
          </button>
          <button
            type="button"
            onClick={() => setSpeakerOn((s) => !s)}
            aria-pressed={!speakerOn}
            aria-label={speakerOn ? 'Turn speaker off' : 'Turn speaker on'}
            className={`${btn} ${speakerOn ? 'border border-brand-700 bg-white text-brand-800' : 'bg-brand-800 text-white'}`}
          >
            {speakerOn ? <Volume2 aria-hidden="true" className="h-5 w-5" /> : <VolumeX aria-hidden="true" className="h-5 w-5" />}
            Speaker
          </button>
          <button ref={endRef} type="button" onClick={end} aria-label="End call" className={`${btn} bg-red-700 text-white hover:bg-red-800`}>
            <PhoneOff aria-hidden="true" className="h-5 w-5" />
            End
          </button>
        </div>

        <label className="flex w-full items-center gap-2 text-sm">
          <span className="shrink-0 font-semibold">Language</span>
          <select
            value={lang}
            onChange={(e) => changeLang(e.target.value as VoiceLanguage)}
            className={`min-h-[44px] min-w-0 flex-1 rounded-lg border border-brand-700 bg-white px-2 ${focusRing}`}
          >
            {(Object.keys(VOICE_LANGUAGE_LABELS) as VoiceLanguage[]).map((k) => (
              <option key={k} value={k}>
                {VOICE_LANGUAGE_LABELS[k]}
              </option>
            ))}
          </select>
        </label>

        <form onSubmit={onSubmit} className="flex w-full items-end gap-2">
          <label className="min-w-0 flex-1 text-sm font-semibold">
            Type instead
            <input
              value={text}
              maxLength={2000}
              onChange={(e) => setText(e.target.value)}
              className={`mt-1 block min-h-[44px] w-full rounded-lg border border-brand-700 bg-white px-2 font-normal ${focusRing}`}
            />
          </label>
          <button type="submit" disabled={busy} className={`min-h-[44px] rounded-full bg-brand-700 px-4 font-semibold text-white disabled:opacity-50 ${focusRing}`}>
            Send
          </button>
        </form>

        <p className="text-center text-xs" data-testid="voice-privacy-note">
          {VOICE_PRIVACY_NOTE}
        </p>
      </div>
    </div>
  );
}
