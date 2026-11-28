import { apiRequest, type ApiResult } from './authService';

import { CONSENT_PURPOSES, type ConsentPurpose } from '../shared/consentPurposes.ts';
export { CONSENT_PURPOSES, type ConsentPurpose };
export type ConsentState = 'granted' | 'revoked' | 'not_set';

export interface ConsentView {
  purpose: ConsentPurpose;
  state: ConsentState;
  policyVersion: string | null;
  updatedAt: string | null;
}

/** Version of the privacy policy text that consent changes are recorded against. */
export const POLICY_VERSION = '2025-01';

export async function getConsents(): Promise<ApiResult<{ consents: ConsentView[] }>> {
  return apiRequest('GET', '/api/users/consents');
}

export async function setConsent(purpose: ConsentPurpose, granted: boolean): Promise<ApiResult<{ consent: ConsentView }>> {
  return apiRequest('PUT', '/api/users/consents', {
    purpose,
    state: granted ? 'granted' : 'revoked',
    policyVersion: POLICY_VERSION,
  });
}

export async function exportMyData(): Promise<ApiResult<Record<string, unknown>>> {
  return apiRequest('GET', '/api/users/export');
}

export async function deleteMyAccount(password: string): Promise<ApiResult<{ ok: true }>> {
  return apiRequest('POST', '/api/users/delete', { password });
}

export interface ImportReport {
  ok: true;
  imported: Record<string, number>;
  skipped: Record<string, number>;
  adjusted: string[];
}

/** Sends an already validated `sheguard-export` file (source "server") to import into this, empty, account. */
export async function importIntoAccount(file: unknown): Promise<ApiResult<ImportReport>> {
  return apiRequest('POST', '/api/users/import', file);
}

export interface MyPlan {
  plan: string;
  girlAiDailyLimit: number;
  maxContacts: number;
  girlAiUsedToday: number;
  resetsAt: string;
  billingStatus: string;
}

export async function getMyPlan(): Promise<ApiResult<MyPlan>> {
  return apiRequest('GET', '/api/users/plan');
}
