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
}
