import { apiGet, apiPost, type ApiError } from './apiClient';

export interface SupportTicket {
  id: string;
  reference: string;
  subject: string;
  message: string;
  status: 'open' | 'in_progress' | 'resolved' | 'closed' | string;
  createdAt: string;
}

export type SupportResult<T> = { ok: true; data: T } | { ok: false; error: ApiError };

export async function listTickets(): Promise<SupportResult<SupportTicket[]>> {
  const r = await apiGet<{ tickets: SupportTicket[] }>('/api/support-tickets');
  return r.ok ? { ok: true, data: r.data.tickets ?? [] } : r;
}

export async function createTicket(subject: string, message: string): Promise<SupportResult<SupportTicket>> {
  const r = await apiPost<{ ticket: SupportTicket }>('/api/support-tickets', { subject, message });
  return r.ok ? { ok: true, data: r.data.ticket } : r;
}

/** Public contact form. `website` is the honeypot (always empty for real users). */
export async function sendContact(email: string, message: string, website = ''): Promise<SupportResult<{ ticketReference: string }>> {
  const r = await apiPost<{ ok: boolean; ticketReference: string }>('/api/contact', { email, message, website });
  return r.ok ? { ok: true, data: { ticketReference: r.data.ticketReference } } : r;
}
