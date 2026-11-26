export interface Journey {
  id: string;
  start: string;
  destination: string;
  /** ISO date */
  date: string;
  /** HH:mm */
  departureTime: string;
  /** HH:mm */
  arrivalTime: string;
  emergencyContactId: string;
  notes: string;
  buddyName?: string;
  status: 'active' | 'ended';
  checkIns: { timestamp: string }[];
}
