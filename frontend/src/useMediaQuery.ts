import { useSyncExternalStore } from 'react';

// Same breakpoint as the wide block at the end of styles.css: keep them in sync.
const WIDE = '(min-width: 768px)';

function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const mq = window.matchMedia(query);
      mq.addEventListener('change', onChange);
      return () => mq.removeEventListener('change', onChange);
    },
    () => window.matchMedia(query).matches,
  );
}

// For the few things CSS alone cannot do on a wide screen (extra data, both admin sections at once).
export const useWide = () => useMediaQuery(WIDE);
// With a mouse a field may have the focus at once; on a tablet that only brings up the keyboard.
export const useDesktop = () => useMediaQuery(`${WIDE} and (pointer: fine)`);
