import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import VoiceCallScreen, { MSG_DENIED, MSG_UNSUPPORTED } from './VoiceCallScreen';
import { pickVoice } from '../../hooks/useSpeechSynthesis';

const sendMessage = vi.fn();
vi.mock('../../services/girlAiService', () => ({ sendMessage: (...a: unknown[]) => sendMessage(...a) }));
vi.mock('../../services/resourceAdminService', () => ({
  ensureSeeded: vi.fn().mockResolvedValue(undefined),
  listServiceEntries: vi.fn().mockResolvedValue([]),
}));

class FakeRecognition {
  static instances: FakeRecognition[] = [];
  lang = '';
  continuous = false;
  interimResults = false;
  maxAlternatives = 1;
  onstart: (() => void) | null = null;
  onresult: ((e: unknown) => void) | null = null;
  onerror: ((e: { error?: string }) => void) | null = null;
  onend: (() => void) | null = null;
  start = vi.fn();
  stop = vi.fn();
  abort = vi.fn();
  constructor() {
    FakeRecognition.instances.push(this);
  }
  say(text: string, isFinal = true) {
    const result = Object.assign([{ transcript: text }], { isFinal });
    this.onresult?.({ resultIndex: 0, results: [result] });
  }
}
const lastRec = () => FakeRecognition.instances[FakeRecognition.instances.length - 1]!;

class FakeUtterance {
  onstart: (() => void) | null = null;
  onend: (() => void) | null = null;
  onerror: (() => void) | null = null;
  lang = '';
  voice: unknown = null;
  constructor(public text: string) {}
  addEventListener = vi.fn();
  removeEventListener = vi.fn();
}

const synth = {
  speak: vi.fn(),
  cancel: vi.fn(),
  pause: vi.fn(),
  resume: vi.fn(),
  getVoices: vi.fn(() => [] as unknown[]),
  addEventListener: vi.fn(),
  removeEventListener: vi.fn(),
};

const stopTrack = vi.fn();
const closeCtx = vi.fn().mockResolvedValue(undefined);

function installMic() {
  Object.defineProperty(navigator, 'mediaDevices', {
    configurable: true,
    value: { getUserMedia: vi.fn().mockResolvedValue({ getTracks: () => [{ stop: stopTrack }] }) },
  });
  (window as unknown as Record<string, unknown>).AudioContext = class {
    createAnalyser() {
      return { fftSize: 512, getByteTimeDomainData: vi.fn() };
    }
    createMediaStreamSource() {
      return { connect: vi.fn() };
    }
    close = closeCtx;
  };
}

function renderCall(props: Partial<React.ComponentProps<typeof VoiceCallScreen>> = {}) {
  const onClose = vi.fn();
  const utils = render(
    <MemoryRouter>
      <VoiceCallScreen open onClose={onClose} {...props} />
    </MemoryRouter>,
  );
  return { onClose, ...utils };
}

const w = window as unknown as Record<string, unknown>;

describe('VoiceCallScreen', () => {
  beforeEach(() => {
    FakeRecognition.instances = [];
    sendMessage.mockReset();
    Object.values(synth).forEach((f) => 'mockClear' in f && f.mockClear());
    stopTrack.mockClear();
    window.matchMedia = vi.fn().mockImplementation((q: string) => ({
      matches: false, media: q, addEventListener: vi.fn(), removeEventListener: vi.fn(), addListener: vi.fn(), removeListener: vi.fn(), dispatchEvent: vi.fn(), onchange: null,
    })) as unknown as typeof window.matchMedia;
    w.webkitSpeechRecognition = FakeRecognition;
    w.speechSynthesis = synth;
    w.SpeechSynthesisUtterance = FakeUtterance;
    (globalThis as Record<string, unknown>).SpeechSynthesisUtterance = FakeUtterance;
  });
  afterEach(() => {
    delete w.webkitSpeechRecognition;
    delete w.speechSynthesis;
    delete w.SpeechSynthesisUtterance;
    delete w.AudioContext;
    Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: undefined });
  });

  it('shows an honest unsupported message and keeps typing available', async () => {
    delete w.webkitSpeechRecognition;
    renderCall();
    expect(screen.getByTestId('call-notice')).toHaveTextContent(MSG_UNSUPPORTED);
    sendMessage.mockResolvedValue({ content: 'Hello', source: 'local-demo', language: 'en', flags: { danger: false, selfHarm: false, abuse: false } });
    await userEvent.type(screen.getByLabelText('Type instead'), 'hi{enter}');
    await waitFor(() => expect(sendMessage).toHaveBeenCalled());
    expect(await screen.findByText('Hello')).toBeInTheDocument();
  });

  it('shows the denied-microphone message with how to grant access', () => {
    renderCall();
    act(() => lastRec().onerror?.({ error: 'not-allowed' }));
    expect(screen.getByTestId('call-notice')).toHaveTextContent(MSG_DENIED);
    expect(screen.getByTestId('call-notice')).toHaveTextContent(/site settings/i);
    expect(screen.getByLabelText('Type instead')).toBeEnabled();
  });

  it('runs a turn: transcript -> sendMessage -> speak, and states the vendor privacy note', async () => {
    sendMessage.mockResolvedValue({ content: 'You are not alone.', source: 'local-demo', language: 'en', flags: { danger: false, selfHarm: false, abuse: false } });
    const onTurn = vi.fn();
    renderCall({ onTurn });
    expect(screen.getByTestId('voice-privacy-note')).toHaveTextContent(/browser vendor/i);
    expect(screen.getByTestId('call-state')).toHaveTextContent('Listening');
    act(() => lastRec().say('I feel low'));
    await waitFor(() => expect(sendMessage).toHaveBeenCalledWith('I feel low', [], []));
    await waitFor(() => expect(synth.speak).toHaveBeenCalledTimes(1));
    expect((synth.speak.mock.calls[0]![0] as FakeUtterance).text).toBe('You are not alone.');
    expect(screen.getByTestId('call-user')).toHaveTextContent('I feel low');
    expect(onTurn).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('call-state')).toHaveTextContent('Speaking');
    const u = synth.speak.mock.calls[0]![0] as FakeUtterance;
    act(() => u.onend?.());
    await waitFor(() => expect(screen.getByTestId('call-state')).not.toHaveTextContent('Speaking'));
  });

  it('does not speak while the speaker is off', async () => {
    sendMessage.mockResolvedValue({ content: 'Quiet reply', source: 'local-demo', language: 'en', flags: { danger: false, selfHarm: false, abuse: false } });
    renderCall();
    await userEvent.click(screen.getByRole('button', { name: 'Turn speaker off' }));
    act(() => lastRec().say('hello'));
    expect(await screen.findByText('Quiet reply')).toBeInTheDocument();
    expect(synth.speak).not.toHaveBeenCalled();
  });

  it('mute stops recognition', async () => {
    renderCall();
    const rec = lastRec();
    await userEvent.click(screen.getByRole('button', { name: 'Mute microphone' }));
    expect(rec.abort).toHaveBeenCalled();
    expect(screen.getByTestId('call-state')).toHaveTextContent('Muted');
  });

  it('end call stops recognition, synthesis and microphone tracks', async () => {
    installMic();
    const { onClose } = renderCall();
    const rec = lastRec();
    await waitFor(() => expect((navigator.mediaDevices.getUserMedia as ReturnType<typeof vi.fn>)).toHaveBeenCalled());
    await act(async () => undefined);
    await userEvent.click(screen.getByRole('button', { name: 'End call' }));
    expect(onClose).toHaveBeenCalled();
    expect(rec.abort).toHaveBeenCalled();
    expect(synth.cancel).toHaveBeenCalled();
  });

  it('releases microphone tracks when the call unmounts', async () => {
    installMic();
    const { unmount } = renderCall();
    await waitFor(() => expect((navigator.mediaDevices.getUserMedia as ReturnType<typeof vi.fn>)).toHaveBeenCalled());
    await act(async () => undefined);
    unmount();
    expect(stopTrack).toHaveBeenCalled();
    expect(synth.cancel).toHaveBeenCalled();
  });

  it('Escape ends the call', async () => {
    const { onClose } = renderCall();
    await userEvent.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalled();
  });

  it('shows SOS and Emergency links when the reply is flagged as danger', async () => {
    sendMessage.mockResolvedValue({ content: 'Please call for help.', source: 'local-demo', language: 'en', flags: { danger: true, selfHarm: false, abuse: false } });
    renderCall();
    act(() => lastRec().say('someone is following me'));
    const box = await screen.findByTestId('call-emergency');
    expect(box.querySelector('a[href="/sos"]')).not.toBeNull();
    expect(box.querySelector('a[href="/emergency-services"]')).not.toBeNull();
  });

  it('reports no Urdu voice and stays silent when none is installed', async () => {
    sendMessage.mockResolvedValue({ content: 'جی', source: 'local-demo', language: 'ur', flags: { danger: false, selfHarm: false, abuse: false } });
    renderCall();
    await userEvent.selectOptions(screen.getByLabelText('Language'), 'ur');
    expect(screen.getByTestId('synth-notice')).toHaveTextContent(/No Urdu voice/);
    act(() => lastRec().say('ہیلو'));
    await screen.findByText('جی');
    expect(synth.speak).not.toHaveBeenCalled();
  });
});

describe('pickVoice', () => {
  const v = (name: string, lang: string) => ({ name, lang }) as SpeechSynthesisVoice;
  it('prefers a female natural voice matching the language', () => {
    const voices = [v('Daniel', 'en-GB'), v('Google US English', 'en-US'), v('Microsoft Aria Online (Natural)', 'en-US')];
    expect(pickVoice(voices, 'en-US')?.name).toBe('Microsoft Aria Online (Natural)');
  });
  it('returns null when no voice matches (Urdu absent)', () => {
    expect(pickVoice([v('Samantha', 'en-US')], 'ur-PK')).toBeNull();
  });
});
