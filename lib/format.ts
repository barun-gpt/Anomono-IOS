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

/** Long form duration: 1 hr 12 min / 48 min / 32 sec. */
export function durationLabel(sec: number) {
  const s = Math.max(0, Math.round(sec || 0));
  if (s >= 3600) {
    const h = Math.floor(s / 3600);
    const m = Math.round((s % 3600) / 60);
    return `${h} hr${m ? ` ${m} min` : ''}`;
  }
  if (s >= 60) return `${Math.max(1, Math.round(s / 60))} min`;
  return `${s} sec`;
}

export function bytesLabel(bytes: number) {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 MB';
  const mb = bytes / (1024 * 1024);
  if (mb >= 1024) return `${(mb / 1024).toFixed(2)} GB`;
  if (mb >= 10) return `${mb.toFixed(0)} MB`;
  return `${Math.max(0.1, mb).toFixed(1)} MB`;
}

/**
 * `Date#toLocaleTimeString([], …)` produces wildly different output across
 * locales and on Hermes it can ignore the options object entirely. A fixed
 * 24h clock keeps the UI (including the "screen off" bedside display) stable.
 */
export function clockLabel(date: Date | number) {
  const d = typeof date === 'number' ? new Date(date) : date;
  if (Number.isNaN(d.getTime())) return '--:--';
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export function timeLabel(date: Date | number) {
  const d = typeof date === 'number' ? new Date(date) : date;
  if (Number.isNaN(d.getTime())) return '--:--';
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}:${String(
    d.getSeconds(),
  ).padStart(2, '0')}`;
}

export function dateLabel(at: number) {
  const d = new Date(at);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;
}
