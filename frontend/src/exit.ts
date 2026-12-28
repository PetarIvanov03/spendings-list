// How long a leaving animation lasts, in ms: --dur-exit from the stylesheet (one place to tune).
// The build may shorten "400ms" to ".4s", so the unit matters.
export function exitMs(): number {
  const text = getComputedStyle(document.documentElement).getPropertyValue('--dur-exit').trim();
  const n = parseFloat(text);
  return Number.isFinite(n) ? n * (text.endsWith('ms') ? 1 : 1000) : 220;
}
