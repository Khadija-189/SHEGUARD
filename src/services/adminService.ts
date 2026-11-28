/**
 * Client for the admin API (`/api/admin/*`). The server enforces roles; the client only hides UI.
 * Every function returns an `ApiClientResult` (never throws).
 */
import { apiDelete, apiGet, apiPatch, apiPost, apiPut, type ApiClientResult, type ApiError } from './apiClient';
import type { ServiceName, ServiceState } from './healthService';

export type Role = 'admin' | 'support' | 'user';
export const ROLES: Role[] = ['user', 'support', 'admin'];
export const TICKET_STATUSES = ['open', 'in_progress', 'resolved', 'closed'] as const;
export type TicketStatus = (typeof TICKET_STATUSES)[number];

export interface AdminUser {
  id: string;
  email: string;
  role: Role;
  status: 'active' | 'suspended' | string;
  createdAt: string;
  emailVerified: boolean;
}
export interface UsersPage {
  users: AdminUser[];
  total: number;
  limit: number;
  offset: number;
}
export interface AdminHealth {
  configured?: boolean;
  services: Partial<Record<ServiceName, ServiceState>>;
  scheduler?: ServiceState;
  version?: string;
  time?: string;
  databaseReachability: 'reachable' | 'unreachable';
  lastCheckInRun: { at: string; outcome: 'ok' | 'error' } | null;
}
export interface ResourcesSummary {
  resources: { id: string; category: string; name: string; region?: string; verificationStatus: string }[];
  counts: { total: number; verified: number; unverified: number };
}
export interface FlagRow {
  key: string;
  enabled: boolean;
  description: string | null;
}
export interface PlanRow {
  name: string;
  girlAiDailyLimit: number;
  maxContacts: number;
  billing: 'not_configured';
  billingStatus: string;
}
export interface AnalyticsSummary {
  windowDays: number;
  generatedAt: string;
  users: { total: number; emailVerified: number; suspended: number };
  signupsPerDay: { day: string; count: number }[];
  activeSessions: number;
  behaviour: {
    basis: string;
    consentedUsers: number;
    sosEventsByMode: Record<string, number>;
    journeysByStatus: Record<string, number>;
    journeysTotal: number;
  };
}
export interface TicketRow {
  id: string;
  subject: string;
  body: string;
  status: TicketStatus;
  createdAt: string;
}

const enc = encodeURIComponent;
const A = '/api/admin';

export const getAdminHealth = () => apiGet<AdminHealth>(`${A}/health`);

export function listUsers(q: string, limit: number, offset: number): Promise<ApiClientResult<UsersPage>> {
  const p = new URLSearchParams({ limit: String(limit), offset: String(offset) });
  if (q.trim()) p.set('q', q.trim());
  return apiGet<UsersPage>(`${A}/users?${p.toString()}`);
}
export const suspendUser = (id: string) => apiPost<unknown>(`${A}/users/${enc(id)}/suspend`);
export const reactivateUser = (id: string) => apiPost<unknown>(`${A}/users/${enc(id)}/reactivate`);
export const changeUserRole = (id: string, role: Role) => apiPatch<unknown>(`${A}/users/${enc(id)}/role`, { role });

export const getResourcesSummary = () => apiGet<ResourcesSummary>(`${A}/resources`);

export const listFlags = () => apiGet<{ flags: FlagRow[] }>(`${A}/flags`);
export const putFlag = (key: string, enabled: boolean, description?: string) =>
  apiPut<{ flag: FlagRow }>(`${A}/flags/${enc(key)}`, { enabled, ...(description ? { description } : {}) });
export const deleteFlag = (key: string) => apiDelete<{ ok: true }>(`${A}/flags/${enc(key)}`);

export const listPlans = () => apiGet<{ billing: string; plans: PlanRow[] }>(`${A}/plans`);
export const updatePlanLimits = (name: string, limits: { girlAiDailyLimit?: number; maxContacts?: number }) =>
  apiPatch<{ plan: PlanRow }>(`${A}/plans/${enc(name)}`, limits);

export const getAnalytics = (days: number) => apiGet<AnalyticsSummary>(`${A}/analytics?days=${days}`);

export function listTickets(status?: TicketStatus | ''): Promise<ApiClientResult<{ tickets: TicketRow[] }>> {
  return apiGet<{ tickets: TicketRow[] }>(`${A}/tickets${status ? `?status=${enc(status)}` : ''}`);
}
export const updateTicketStatus = (id: string, status: TicketStatus) =>
  apiPatch<unknown>(`${A}/tickets/${enc(id)}`, { status });

/** Human-readable message for an admin API error. */
export function adminErrorMessage(e: ApiError): string {
  if (e.code === 'cannot_modify_self') return 'You cannot suspend or demote your own account.';
  if (e.code === 'last_admin') return 'This would leave no active admin, so it was not applied.';
  switch (e.kind) {
    case 'unauthenticated':
      return 'You are signed out. Sign in again.';
    case 'backend_not_configured':
      return 'The server has no database configured, so admin data is unavailable.';
    case 'network':
      return 'Could not reach the server.';
    case 'rate_limited':
      return 'Too many requests. Wait a moment and try again.';
    case 'not_found':
      return 'That item no longer exists.';
    default:
      return e.status === 403 ? 'The server refused this action (forbidden).' : `Request failed (${e.code}).`;
  }
}

/** Client-side visibility only; the server is the real gate. */
export const canSeeAdmin = (role: string | undefined): boolean => role === 'admin' || role === 'support';
