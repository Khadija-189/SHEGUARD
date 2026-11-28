import { useEffect, useRef, useState } from 'react';
import { ImagePlus, X } from 'lucide-react';
import { Alert, Button, Modal } from '../ui';
import {
  VISION_ALLOWED_TYPES,
  VISION_FILE_HELP,
  analyzeImage,
  grantImageConsent,
  hasImageConsent,
  validateVisionFile,
  type VisionOutcome,
} from '../../services/visionService';
interface Props {
  /** Optional question sent with the image. */
  question?: string;
  /** Called with the analysis text after a successful analysis. */
  onAnalysis?: (analysis: string, file: File) => void;
  /** Called when a file is attached (after consent) or removed (null). */
  onFileChange?: (file: File | null) => void;
  disabled?: boolean;
}
type Problem = Exclude<VisionOutcome, { status: 'ok' }> | null;
function problemText(p: NonNullable<Problem>): string {
  switch (p.status) {
    case 'not_configured':
      return 'Image analysis: Not configured. This server has no vision provider, so no description can be produced.';
    case 'unauthenticated':
      return 'Please sign in to analyze images.';
    case 'consent_required':
      return 'Image analysis needs your consent. Attach the image again to review and allow it.';
    case 'rate_limited':
      return 'Too many image requests. Please wait a moment and try again.';
    case 'invalid_file':
    case 'error':
      return p.message;
  }
}
/**
 * Attach an image for Girl AI to describe. Asks for image-analysis consent first, shows a preview with a
 * remove button, and shows clear error and "Not configured" states. The image is sent only when the user
 * presses "Analyze image" and is not stored by the server.
 */
export default function ImageAttach({ question, onAnalysis, onFileChange, disabled }: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [pending, setPending] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [problem, setProblem] = useState<Problem>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [analysis, setAnalysis] = useState<string | null>(null);
  useEffect(() => {
    if (!file || typeof URL.createObjectURL !== 'function') {
      setPreview(null);
      return;
    }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL?.(url);
  }, [file]);
  const reset = () => {
    setFile(null);
    setAnalysis(null);
    setProblem(null);
    if (inputRef.current) inputRef.current.value = '';
    onFileChange?.(null);
  };
  const attach = (f: File) => {
    setFile(f);
    setAnalysis(null);
    setProblem(null);
    onFileChange?.(f);
  };
  const onPick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    setProblem(null);
    setAnalysis(null);
    const check = validateVisionFile(f);
    if (!check.ok) {
      setFileError(check.message ?? VISION_FILE_HELP);
      return;
    }
    setFileError(null);
    if (await hasImageConsent()) attach(f);
    else setPending(f); // opens the consent dialog
  };
  const allow = async () => {
    const f = pending;
    if (!f) return;
    if (await grantImageConsent()) {
      setPending(null);
      attach(f);
    } else {
      setPending(null);
      setProblem({ status: 'error', message: 'Your consent could not be saved. Please sign in and try again.' });
    }
  };
  const analyze = async () => {
    if (!file) return;
    setBusy(true);
    setProblem(null);
    const out = await analyzeImage(file, question);
    setBusy(false);
    if (out.status === 'ok') {
      setAnalysis(out.analysis);
      onAnalysis?.(out.analysis, file);
    } else {
      setProblem(out);
    }
  };
  return (
    <div className="space-y-3">
      <input
        ref={inputRef}
        type="file"
        accept={VISION_ALLOWED_TYPES.join(',')}
        className="sr-only"
        aria-label="Choose an image"
        data-testid="image-input"
        tabIndex={-1}
        onChange={onPick}
      />
      {!file && (
        <Button variant="secondary" disabled={disabled} onClick={() => inputRef.current?.click()}>
          <ImagePlus aria-hidden="true" className="h-4 w-4" />
          Attach image
        </Button>
      )}
      {fileError && <Alert variant="error">{fileError}</Alert>}
      {file && (
        <div className="flex items-start gap-3">
          {preview && <img src={preview} alt="Preview of the attached image" className="h-24 w-24 rounded-card object-cover" />}
          <div className="flex flex-wrap gap-2">
            <Button loading={busy} disabled={disabled} onClick={analyze}>
              Analyze image
            </Button>
            <Button variant="ghost" disabled={busy} onClick={reset}>
              <X aria-hidden="true" className="h-4 w-4" />
              Remove image
            </Button>
          </div>
        </div>
      )}
      {problem && <Alert variant={problem.status === 'not_configured' ? 'info' : 'error'}>{problemText(problem)}</Alert>}
      {analysis && (
        <div data-testid="image-analysis" className="rounded-card border border-brand-700 bg-ivory-50 p-3 text-brand-800">
          {analysis}
        </div>
      )}
      <Modal
        open={pending !== null}
        title="Allow image analysis?"
        onClose={() => setPending(null)}
        footer={
          <>
            <Button variant="ghost" onClick={() => setPending(null)}>
              No, cancel
            </Button>
            <Button onClick={allow}>Allow and attach</Button>
          </>
        }
      >
        <p className="text-sm">
          When you analyze an image, it is sent to the AI provider configured for this app so it can describe what is visible. Location and
          camera details embedded in the file are removed first. The image is not stored. You can withdraw this consent at any time in
          your privacy settings.
        </p>
      </Modal>
    </div>
  );
}
