import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import Modal from './Modal';

function Harness() {
  const [v, setV] = useState('');
  return (
    <Modal open title="T" onClose={() => undefined}>
      <input aria-label="field" value={v} onChange={(e) => setV(e.target.value)} />
    </Modal>
  );
}

describe('Modal', () => {
  it('keeps focus in an input while the parent re-renders on each keystroke', async () => {
    render(<Harness />);
    const input = screen.getByLabelText('field');
    await userEvent.click(input);
    await userEvent.keyboard('abcdef');
    expect((input as HTMLInputElement).value).toBe('abcdef');
  });
});
