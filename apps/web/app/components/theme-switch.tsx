'use client';

import { useLayoutEffect, useRef } from 'react';

const key = 'automataflow-theme';

export default function ThemeSwitch() {
  const button = useRef<HTMLButtonElement>(null);

  useLayoutEffect(() => {
    const page = button.current?.closest('main');
    if (!page) return;
    try {
      const saved = localStorage.getItem(key);
      if (saved === 'light' || saved === 'dark') page.dataset.theme = saved;
    } catch { /* Use the system preference when storage is unavailable. */ }
  }, []);

  function toggle() {
    const page = button.current?.closest('main');
    if (!page) return;
    const dark = page.dataset.theme ? page.dataset.theme === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
    const next = dark ? 'light' : 'dark';
    page.dataset.theme = next;
    try { localStorage.setItem(key, next); } catch { /* Keep the current tab usable. */ }
  }

  return <button type="button" ref={button} className="dc-theme" onClick={toggle}>
    <span title="Switch to dark mode">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 13A9 9 0 0 1 11 3 9 9 0 1 0 21 13Z"/></svg>
      <span>Switch to dark mode</span>
    </span>
    <span title="Switch to light mode">
      <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/></svg>
      <span>Switch to light mode</span>
    </span>
  </button>;
}
