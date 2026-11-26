export interface IncidentReport {
  id: string;
  title: string;
  description: string;
  occurredAt: string;
  location: string;
  notes: string;
  state: 'draft' | 'final';
  createdAt: string;
  updatedAt: string;
}
