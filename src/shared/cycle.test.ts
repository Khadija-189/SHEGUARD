import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import {
  CONCERNING_SYMPTOMS,
  ESTIMATE_LABEL,
  addDays,
  consultationSuggestion,
  daysBetween,
  estimateNextPeriod,
  validateCycleDates,
} from './cycle.js';

const TODAY = '2025-06-15';
const dayOffset = fc.integer({ min: -400, max: 400 });
const date = dayOffset.map((n) => addDays(TODAY, n));

/** Strictly increasing start dates built from positive gaps. */
const starts = (min: number, max: number) =>
  fc
    .tuple(dayOffset, fc.array(fc.integer({ min: 1, max: 120 }), { minLength: min - 1, maxLength: max - 1 }))
    .map(([first, gaps]) => {
      const out = [addDays(TODAY, first)];
      for (const g of gaps) out.push(addDays(out[out.length - 1]!, g));
      return out;
    });

describe('validateCycleDates (Property 10)', () => {
  it('accepts iff end is absent or not before start and nothing is more than one day ahead', () => {
    fc.assert(
      fc.property(date, fc.option(date, { nil: null }), (start, end) => {
        const limit = addDays(TODAY, 1);
        const expected = start <= limit && (end === null || (end >= start && end <= limit && daysBetween(start, end) < 31));
        expect(Object.keys(validateCycleDates(start, end, TODAY)).length === 0).toBe(expected);
      }),
    );
  });
  it('gives field-specific codes', () => {
    expect(validateCycleDates('2025-06-17', null, TODAY)).toEqual({ startDate: 'date_in_future' });
    expect(validateCycleDates('2025-06-16', null, TODAY)).toEqual({});
    expect(validateCycleDates('2025-06-10', '2025-06-09', TODAY)).toEqual({ endDate: 'end_before_start' });
    expect(validateCycleDates('2025-02-30', null, TODAY)).toEqual({ startDate: 'invalid_date' });
  });
});

describe('estimateNextPeriod (Property 11)', () => {
  it('reports insufficient_data below 3 records', () => {
    fc.assert(
      fc.property(fc.array(date, { maxLength: 2 }), (s) => {
        const e = estimateNextPeriod(s.map((startDate) => ({ startDate })));
        expect(e.status).toBe('insufficient_data');
        expect('nextPeriod' in e).toBe(false);
      }),
    );
    expect(estimateNextPeriod([]).status).toBe('insufficient_data');
  });
  it('equals last start + rounded mean interval, as an ordered range, always labelled', () => {
    fc.assert(
      fc.property(starts(3, 12), (s) => {
        const shuffled = [...s].reverse();
        const e = estimateNextPeriod(shuffled.map((startDate) => ({ startDate })));
        if (e.status !== 'ok') throw new Error('expected ok');
        const mean = daysBetween(s[0]!, s[s.length - 1]!) / (s.length - 1);
        expect(e.nextPeriod.estimated).toBe(addDays(s[s.length - 1]!, Math.round(mean)));
        expect(e.nextPeriod.earliest <= e.nextPeriod.estimated).toBe(true);
        expect(e.nextPeriod.estimated <= e.nextPeriod.latest).toBe(true);
        expect(e.nextPeriod.earliest < e.nextPeriod.latest).toBe(true);
        expect(e.label).toBe(ESTIMATE_LABEL);
        expect(e.disclaimer).toMatch(/not a guarantee/i);
        expect(e.disclaimer).toMatch(/not medical advice/i);
        expect(JSON.stringify({ ...e, label: '', disclaimer: '' })).not.toMatch(/certain(ly)?|definitely|diagnos/i);
      }),
    );
  });
});

describe('consultationSuggestion', () => {
  it('suggests for every concerning symptom and never otherwise on regular data', () => {
    for (const s of CONCERNING_SYMPTOMS) {
      expect(consultationSuggestion([{ startDate: '2025-05-01', symptoms: [s] }]).suggest).toBe(true);
    }
    const regular = ['2025-03-01', '2025-03-29', '2025-04-26', '2025-05-24'].map((startDate) => ({ startDate, symptoms: ['cramps'] }));
    expect(consultationSuggestion(regular)).toEqual({ suggest: false, reasons: [] });
  });
  it('flags short, long and >90 day gaps and very heavy flow', () => {
    const gap = (days: number) => consultationSuggestion([{ startDate: '2025-01-01' }, { startDate: addDays('2025-01-01', days) }]).reasons;
    expect(gap(15)).toContain('short_cycles');
    expect(gap(40)).toContain('long_cycles');
    expect(gap(120)).toEqual(['long_gap']);
    expect(consultationSuggestion([{ startDate: '2025-01-01', flow: 'very_heavy' }]).reasons).toContain('very_heavy_flow');
  });
  it('never mentions medication or dosage', () => {
    const s = consultationSuggestion([{ startDate: '2025-01-01', symptoms: ['severe_pain'] }]);
    expect(s.message).toMatch(/healthcare professional/i);
    expect(s.message).not.toMatch(/mg|ibuprofen|paracetamol|pill|dose|dosage|medicat/i);
  });
});
