export function clock(sec: number, padMinutes = false) {
  const s = Math.max(0, Math.floor(sec || 0));
  const m = Math.floor(s / 60);
  const r = s % 60;
  const ms = padMinutes ? String(m).padStart(2, '0') : String(m);
  return `${ms}:${String(r).padStart(2, '0')}`;
}

export function dotTime(sec: number) {
  const s = Math.max(0, Math.floor(sec || 0));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}.${String(r).padStart(2, '0')}`;
}

export function mbFor(duration: number) {
  return (duration / 60) * 1.05;
}

export function formatMb(n: number) {
  if (n >= 1000) return `${(n / 1000).toFixed(1)} GB`;
  return `${Math.max(0.1, n).toFixed(1)} MB`;
}
