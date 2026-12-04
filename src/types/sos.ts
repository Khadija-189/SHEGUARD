export interface SosLocation {
  lat: number;
  lng: number;
  accuracy: number;
  mapLink: string;
}

export interface SosRecord {
  id: string;
  createdAt: string;
  status: 'prepared' | 'test';
  location: SosLocation | null;
  recipientContactIds: string[];
  message: string;
  /** Battery percentage when the SOS was triggered, if the browser exposes it. */
  battery?: number | null;
  /**
   * Alert lifecycle on this device. `queued`: saved, not yet accepted by the server. `sent`: the server
   * accepted it. `safe`: the user pressed "I'm safe". Absent on test and older records.
   */
  alert?: 'queued' | 'sent' | 'safe';
}
