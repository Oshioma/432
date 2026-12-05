import { useEffect, useState } from 'react';

/** Form drafts survive a refresh. Never use this for passwords or card details. */
const PREFIX = '432studio:draft:';
export function useDraft(key: string, initial = ''): [string, (v: string) => void, () => void] {
  const [v, setV] = useState<string>(() => {
    try { return localStorage.getItem(PREFIX + key) ?? initial; } catch { return initial; }
  });
  useEffect(() => {
    try {
      if (v) localStorage.setItem(PREFIX + key, v);
      else localStorage.removeItem(PREFIX + key);
    } catch { /* storage unavailable */ }
  }, [key, v]);
  const clear = () => { setV(''); try { localStorage.removeItem(PREFIX + key); } catch { /* */ } };
  return [v, setV, clear];
}
export function clearAllDrafts() {
  try {
    Object.keys(localStorage).filter((k) => k.startsWith(PREFIX)).forEach((k) => localStorage.removeItem(k));
  } catch { /* */ }
}
