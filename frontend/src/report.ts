import { IS_DEMO } from './config';

declare const __VERSION__: string;

// The page where people report a problem in any of the apps (repo `portfolio`). It shows everything
// it gets from the address: the app, its version and the name of the screen. No user, no amounts.
export function reportUrl(screen: string): string {
  const query = new URLSearchParams({ app: 'spendings', v: __VERSION__, s: IS_DEMO ? `${screen} (демо)` : screen });
  return `https://petarivanov03.github.io/portfolio/report/?${query}`;
}
