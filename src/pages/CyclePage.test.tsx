import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import CyclePage from './CyclePage';

const auth = vi.hoisted(() => ({ status: 'signedOut' as string }));
vi.mock('../store/AuthContext', () => ({ useAuth: () => ({ status: auth.status, user: null }) }));

const svc = vi.hoisted(() => ({
  listCycle: vi.fn(),
  createCycle: vi.fn(),
  updateCycle: vi.fn(),
  deleteCycle: vi.fn(),
  deleteAllCycle: vi.fn(),
  getCycleEstimate: vi.fn(),
  isSharingWithGirlAi: vi.fn(),
  setSharingWithGirlAi: vi.fn(),
}));
vi.mock('../services/cycleService', async () => {
  const actual = await vi.importActual<typeof import('../services/cycleService')>('../services/cycleService');
  return { ...actual, ...svc };
});

const ok = <T,>(data: T) => ({ ok: true as const, status: 200, data });
const NONE = { suggest: false, reasons: [] };
const renderPage = () => render(<MemoryRouter><CyclePage /></MemoryRouter>);

beforeEach(() => {
  vi.clearAllMocks();
  auth.status = 'signedIn';
  svc.listCycle.mockResolvedValue(ok({ records: [], suggestion: NONE }));
  svc.getCycleEstimate.mockResolvedValue(
    ok({ estimate: { status: 'insufficient_data', recordsNeeded: 3, recordCount: 0, label: '', disclaimer: '' }, suggestion: NONE }),
  );
  svc.isSharingWithGirlAi.mockResolvedValue(false);
  svc.setSharingWithGirlAi.mockResolvedValue(true);
});

describe('CyclePage', () => {
  it('asks signed-out users to sign in and does not call the API or touch local storage', () => {
    auth.status = 'signedOut';
    renderPage();
    expect(screen.getByText(/sign in to use the cycle tracker/i)).toBeTruthy();
    expect(screen.queryByRole('form', { name: /cycle record form/i })).toBeNull();
    expect(svc.listCycle).not.toHaveBeenCalled();
    expect(window.localStorage.length).toBe(0);
  });

  it('shows the estimate label, the disclaimers and the insufficient-data message', async () => {
    renderPage();
    await waitFor(() => expect(screen.getByTestId('estimate-insufficient')).toBeTruthy());
    expect(screen.getByTestId('estimate-label').textContent).toBe('Estimate only – not a medical diagnosis');
    expect(screen.getAllByText(/not a guarantee, and not medical advice/i).length).toBeGreaterThan(0);
  });

  it('shows the estimate as a range when enough data exists', async () => {
    svc.getCycleEstimate.mockResolvedValue(
      ok({
        estimate: {
          status: 'ok', recordCount: 3, averageCycleLengthDays: 28, variabilityDays: 1, shortestCycleDays: 27, longestCycleDays: 29,
          lastPeriodStart: '2025-05-01', nextPeriod: { estimated: '2025-05-29', earliest: '2025-05-27', latest: '2025-05-31' }, label: '', disclaimer: '',
        },
        suggestion: NONE,
      }),
    );
    renderPage();
    await waitFor(() => expect(screen.getByText('2025-05-27')).toBeTruthy());
    expect(screen.getByText('2025-05-31')).toBeTruthy();
  });

  it('rejects a future start date with a field-specific message and does not call the API', async () => {
    renderPage();
    await waitFor(() => screen.getByRole('form', { name: /cycle record form/i }));
    const future = new Date(Date.now() + 10 * 86_400_000).toISOString().slice(0, 10);
    fireEvent.change(screen.getByLabelText(/period start date/i), { target: { value: future } });
    fireEvent.click(screen.getByRole('button', { name: /save period/i }));
    expect(await screen.findByText(/in the future/i)).toBeTruthy();
    expect(svc.createCycle).not.toHaveBeenCalled();
  });

  it('adds a record, lists history, and shows the consultation suggestion', async () => {
    const rec = { id: 'r1', periodStart: '2025-05-01', periodEnd: null, symptoms: ['severe_pain'], flow: null, notes: 'a note' };
    svc.createCycle.mockResolvedValue(ok({ record: rec, suggestion: NONE }));
    renderPage();
    await waitFor(() => screen.getByRole('form', { name: /cycle record form/i }));
    svc.listCycle.mockResolvedValue(ok({ records: [rec], suggestion: { suggest: true, reasons: ['concerning_symptoms'], message: 'x' } }));
    fireEvent.change(screen.getByLabelText(/period start date/i), { target: { value: '2025-05-01' } });
    fireEvent.click(screen.getByRole('button', { name: /save period/i }));
    await waitFor(() => expect(svc.createCycle).toHaveBeenCalledWith(expect.objectContaining({ periodStart: '2025-05-01' })));
    expect(await screen.findByTestId('cycle-record')).toBeTruthy();
    expect(screen.getByText(/consider speaking to a healthcare professional/i)).toBeTruthy();
    expect(screen.getByText('a note')).toBeTruthy();
  });

  it('deletes a single record', async () => {
    const rec = { id: 'r1', periodStart: '2025-05-01', periodEnd: null, symptoms: [], flow: null, notes: null };
    svc.listCycle.mockResolvedValue(ok({ records: [rec], suggestion: NONE }));
    svc.deleteCycle.mockResolvedValue(ok(undefined));
    renderPage();
    fireEvent.click(await screen.findByRole('button', { name: /delete period starting 2025-05-01/i }));
    await waitFor(() => expect(svc.deleteCycle).toHaveBeenCalledWith('r1'));
  });

  it('keeps sharing with Girl AI off by default, explains what is shared, and toggles it', async () => {
    renderPage();
    const toggle = (await waitFor(() => {
      const el = screen.getByTestId('cycle-sharing-toggle') as HTMLInputElement;
      expect(el.disabled).toBe(false);
      return el;
    })) as HTMLInputElement;
    expect(toggle.checked).toBe(false);
    expect(screen.getByText(/never sees your symptoms, flow or notes/i)).toBeTruthy();
    fireEvent.click(toggle);
    await waitFor(() => expect(svc.setSharingWithGirlAi).toHaveBeenCalledWith(true));
    await waitFor(() => expect((screen.getByTestId('cycle-sharing-toggle') as HTMLInputElement).checked).toBe(true));
  });
});
