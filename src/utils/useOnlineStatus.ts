import { useEffect, useState } from 'react';

function readOnline(): boolean {
  return typeof navigator === 'undefined' ? true : navigator.onLine;
}

/** Tracks browser connectivity via navigator.onLine and online/offline window events. */
export function useOnlineStatus(): boolean {
  const [online, setOnline] = useState<boolean>(readOnline);
  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    // Re-sync in case connectivity changed between first render and subscription.
    setOnline(readOnline());
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, []);
  return online;
}
