// @vitest-environment node
import { afterEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import express from 'express';
import { healthRouter } from './routes/health.js';

const KEYS = ['DATABASE_URL','VISION_API_KEY','TWILIO_ACCOUNT_SID','TWILIO_AUTH_TOKEN','TWILIO_FROM_NUMBER','RESEND_API_KEY','EMAIL_FROM','BLOB_READ_WRITE_TOKEN','ROUTING_BASE_URL'];
const saved = Object.fromEntries(KEYS.map((k) => [k, process.env[k]]));
afterEach(() => {
  for (const k of KEYS) {
    if (saved[k] === undefined) delete process.env[k];
    else process.env[k] = saved[k];
  }
});
const app = (on: boolean) =>
  express().use('/api', healthRouter({ isConfigured: () => on } as never));

describe('GET /api/health', () => {
  it('reports not_configured everywhere when nothing is set', async () => {
    for (const k of KEYS) delete process.env[k];
    const res = await request(app(false)).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body.configured).toBe(false);
    expect(Object.values(res.body.services)).toEqual(Array(9).fill('not_configured'));
    expect(Object.keys(res.body.services)).toEqual(['database','llm','vision','notification','push','sms','email','storage','routing']);
    expect(typeof res.body.version).toBe('string');
    expect(Number.isNaN(Date.parse(res.body.time))).toBe(false);
  });
  it('reports configured states without leaking secrets', async () => {
    process.env.DATABASE_URL = 'postgres://user:SECRETPW@host/db';
    process.env.RESEND_API_KEY = 're_SECRETKEY';
    process.env.EMAIL_FROM = 'a@b.c';
    process.env.ROUTING_BASE_URL = 'https://osrm.secret.example';
    const res = await request(app(true)).get('/api/health');
    expect(res.body.configured).toBe(true);
    expect(res.body.services).toMatchObject({ database: 'configured', llm: 'configured', email: 'configured', routing: 'configured', vision: 'not_configured', notification: 'not_configured', storage: 'not_configured' });
    expect(res.text).not.toMatch(/SECRET|postgres:|osrm|re_/);
  });
  it('exposes only a plain aiProvider label when the LLM is configured', async () => {
    const prev = process.env.LLM_PROVIDER;
    try {
      process.env.LLM_PROVIDER = 'gemini';
      expect((await request(app(true)).get('/api/health')).body.aiProvider).toBe('gemini');
      expect((await request(app(false)).get('/api/health')).body.aiProvider).toBeNull();
      process.env.LLM_PROVIDER = 'https://x.example/?k=SECRET';
      expect((await request(app(true)).get('/api/health')).body.aiProvider).toBeNull();
      delete process.env.LLM_PROVIDER;
      expect((await request(app(true)).get('/api/health')).body.aiProvider).toBeNull();
    } finally {
      if (prev === undefined) delete process.env.LLM_PROVIDER;
      else process.env.LLM_PROVIDER = prev;
    }
  });
});
