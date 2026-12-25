import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { IS_DEMO } from './config';

// The demo has no server to lose: it is never offline.
export const isOnline = () => IS_DEMO || navigator.onLine;

const OnlineContext = createContext(true);

export function OnlineProvider({ children }: { children: ReactNode }) {
  const [online, setOnline] = useState(isOnline);
  useEffect(() => {
    const update = () => setOnline(isOnline());
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    return () => {
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
    };
  }, []);
  return <OnlineContext.Provider value={online}>{children}</OnlineContext.Provider>;
}

export const useOnline = () => useContext(OnlineContext);
