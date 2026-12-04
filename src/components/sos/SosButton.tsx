import { useEffect, useRef, useState } from 'react';
import { useLanguage } from '../../i18n';

export const HOLD_MS = 1000;
const CONFIRM_WINDOW_MS = 5000;

interface Props {
  /** Called only after a 1s hold or a second confirm tap (Req 6.2). */
  onConfirmed: () => void;
}

export default function SosButton({ onConfirmed }: Props) {
  const { t } = useLanguage();
  const [awaitingConfirm, setAwaitingConfirm] = useState(false);
  const holdTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const resetTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const heldFired = useRef(false);

  useEffect(
    () => () => {
      clearTimeout(holdTimer.current);
      clearTimeout(resetTimer.current);
    },
    [],
  );

  function clearHold() {
    clearTimeout(holdTimer.current);
    holdTimer.current = undefined;
  }

  function confirm() {
    clearHold();
    clearTimeout(resetTimer.current);
    setAwaitingConfirm(false);
    onConfirmed();
  }

  function startHold() {
    heldFired.current = false;
    clearHold();
    holdTimer.current = setTimeout(() => {
      heldFired.current = true;
      confirm();
    }, HOLD_MS);
  }

  function handleClick() {
    if (heldFired.current) {
      heldFired.current = false;
      return;
    }
    if (awaitingConfirm) {
      confirm();
      return;
    }
    setAwaitingConfirm(true);
    clearTimeout(resetTimer.current);
    resetTimer.current = setTimeout(() => setAwaitingConfirm(false), CONFIRM_WINDOW_MS);
  }

  return (
    <div className="flex flex-col items-center gap-2">
      <button
        type="button"
        aria-label={t('sos.buttonAria')}
        onPointerDown={startHold}
        onPointerUp={clearHold}
        onPointerLeave={clearHold}
        onPointerCancel={clearHold}
        onClick={handleClick}
        className="sos-pulse h-56 w-56 max-w-full rounded-full bg-gradient-to-br from-[#c81e1e] to-[#8f1414] px-4 text-4xl font-bold text-white shadow-[inset_0_2px_0_rgba(255,255,255,0.25),0_20px_40px_-12px_rgba(143,20,20,0.6)] ring-8 ring-red-700/10 transition-transform active:scale-95 focus:outline-none focus-visible:ring-4 focus-visible:ring-gold-600"
      >
        {awaitingConfirm ? t('sos.confirmPrompt') : t('sos.button')}
      </button>
      <p className="text-sm" role="status">
        {awaitingConfirm ? t('sos.holdHint') : ''}
      </p>
    </div>
  );
}
