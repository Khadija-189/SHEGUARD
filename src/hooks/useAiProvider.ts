import { useEffect, useState } from 'react';
import { fetchAiProvider } from '../services/aiProvider';

/** Provider id from /api/health (null until known or when unset). */
export function useAiProvider(): string | null {
  const [id, setId] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    void fetchAiProvider().then((v) => alive && setId(v));
    return () => {
      alive = false;
    };
  }, []);
  return id;
}
