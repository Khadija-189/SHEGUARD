import { useEffect } from 'react';
/** Removes the inline launch screen from index.html as soon as React has rendered (no artificial delay). */
export default function SplashDismiss() {
  useEffect(() => {
    const el = document.getElementById('splash');
    if (!el) return;
    el.classList.add('done');
    const timer = window.setTimeout(() => el.remove(), 250);
    return () => window.clearTimeout(timer);
  }, []);
  return null;
}
