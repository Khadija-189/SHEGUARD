import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import Avatar, { AVATAR_LABELS, clampAmplitude, visemeFor, type AvatarState } from './Avatar';

function mockMatchMedia(reduced: boolean) {
  window.matchMedia = vi.fn().mockImplementation((query: string) => ({
    matches: reduced && query.includes('prefers-reduced-motion'),
    media: query,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
    dispatchEvent: vi.fn(),
    onchange: null,
  })) as unknown as typeof window.matchMedia;
}

function setHidden(hidden: boolean) {
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden });
  document.dispatchEvent(new Event('visibilitychange'));
}

describe('Avatar', () => {
  beforeEach(() => mockMatchMedia(false));
  afterEach(() => {
    setHidden(false);
    vi.restoreAllMocks();
  });

  it.each(Object.entries(AVATAR_LABELS) as [AvatarState, string][])('maps state %s to label "%s"', (state, label) => {
    render(<Avatar state={state} />);
    expect(screen.getByRole('img', { name: label })).toBeInTheDocument();
  });

  it('says "Girl AI is speaking" when speaking', () => {
    render(<Avatar state="speaking" amplitude={0.5} />);
    expect(screen.getByRole('img')).toHaveAttribute('aria-label', 'Girl AI is speaking');
  });

  it('clamps amplitude into 0..1 and maps visemes', () => {
    expect(clampAmplitude(-3)).toBe(0);
    expect(clampAmplitude(7)).toBe(1);
    expect(clampAmplitude(NaN)).toBe(0);
    expect(visemeFor(0)).toBe('closed');
    expect(visemeFor(0.15)).toBe('small');
    expect(visemeFor(0.4)).toBe('medium');
    expect(visemeFor(0.6)).toBe('rounded');
    expect(visemeFor(99)).toBe('wide');
    const { container } = render(<Avatar state="speaking" amplitude={42} />);
    expect(container.querySelector('[data-viseme]')).toHaveAttribute('data-viseme', 'wide');
  });

  it('keeps the mouth closed unless speaking', () => {
    const { container } = render(<Avatar state="listening" amplitude={0.9} />);
    expect(container.querySelector('[data-viseme]')).toHaveAttribute('data-viseme', 'closed');
  });

  it('shows a visible text label and runs no motion under prefers-reduced-motion', () => {
    mockMatchMedia(true);
    const raf = vi.spyOn(window, 'requestAnimationFrame');
    const { container } = render(<Avatar state="listening" />);
    expect(screen.getByTestId('avatar-state-label')).not.toHaveClass('sr-only');
    expect(screen.getByTestId('avatar-state-label')).toHaveTextContent('Girl AI is listening');
    expect(container.querySelector('svg')?.getAttribute('class') ?? '').not.toContain('sgav-motion');
    expect(raf).not.toHaveBeenCalled();
  });

  it('runs motion normally and pauses while the document is hidden', () => {
    const { container } = render(<Avatar state="idle" />);
    const svg = container.querySelector('svg')!;
    expect(svg.getAttribute('class')).toContain('sgav-motion');
    act(() => setHidden(true));
    expect(container.querySelector('[data-paused]')).toHaveAttribute('data-paused', 'true');
    expect(container.querySelector('svg')!.getAttribute('class') ?? '').not.toContain('sgav-motion');
    act(() => setHidden(false));
    expect(container.querySelector('svg')!.getAttribute('class')).toContain('sgav-motion');
  });
});
