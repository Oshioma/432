import { useEffect, useState } from 'react';

/** Phones: narrow screens, or a short screen held sideways on a touch device. */
export const PHONE_QUERY = '(max-width: 760px), (max-height: 500px) and (pointer: coarse)';

export function useMedia(query: string): boolean {
  const get = () => typeof window !== 'undefined' && !!window.matchMedia?.(query).matches;
  const [on, setOn] = useState(get);
  useEffect(() => {
    const m = window.matchMedia(query);
    const fn = () => setOn(m.matches);
    fn();
    m.addEventListener('change', fn);
    return () => m.removeEventListener('change', fn);
  }, [query]);
  return on;
}
export const useIsPhone = () => useMedia(PHONE_QUERY);
export const isPhoneNow = () => typeof window !== 'undefined' && !!window.matchMedia?.(PHONE_QUERY).matches;
