import 'fake-indexeddb/auto';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import PinSettingsPanel from './PinSettingsPanel';
import { clearStore, getAllRecords } from '../../store/db';

async function savePins(a: string, b: string) {
  fireEvent.change(screen.getByTestId('pin-normal'), { target: { value: a } });
  fireEvent.change(screen.getByTestId('pin-duress'), { target: { value: b } });
  fireEvent.click(screen.getByTestId('pin-save'));
}

describe('PinSettingsPanel', () => {
  beforeEach(async () => {
    await clearStore('pins');
    await clearStore('sosRecords');
  });

  it('shows validation errors for equal PINs', async () => {
    render(<PinSettingsPanel />);
    await savePins('1234', '1234');
    expect(await screen.findByTestId('pin-duress-error')).toBeTruthy();
  });

  it('discreet PIN test shows neutral view, records a local test record, claims no delivery', async () => {
    render(<PinSettingsPanel />);
    await savePins('1234', '5678');
    await screen.findByTestId('pin-saved');
    const input = await screen.findByTestId('pin-test-input');
    fireEvent.change(input, { target: { value: '5678' } });
    fireEvent.click(screen.getByTestId('pin-test-run'));
    expect(await screen.findByTestId('pin-neutral-view')).toBeTruthy();
    await waitFor(async () => {
      const recs = await getAllRecords('sosRecords');
      expect(recs).toHaveLength(1);
      expect(recs[0]?.status).toBe('test');
    });
    expect(screen.getByTestId('pin-result-duress').textContent).toMatch(/No alert was sent/);
  });
});
