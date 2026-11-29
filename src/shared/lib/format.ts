const nf0 = new Intl.NumberFormat('es-CO', { maximumFractionDigits: 0 });
const nf1 = new Intl.NumberFormat('es-CO', { maximumFractionDigits: 1 });

export const fmtInt = (n: number | null | undefined) => (n === null || n === undefined ? '—' : nf0.format(n));
export const fmtKg = (n: number | null | undefined) => (n === null || n === undefined ? '—' : `${nf1.format(n)} kg`);
export const fmtNum = (n: number | null | undefined) => (n === null || n === undefined ? '—' : nf1.format(n));

/** Volumen grande legible: 12.4 t, 980 kg. */
export function fmtVolume(kg: number | null | undefined): string {
  if (kg === null || kg === undefined) return '—';
  if (kg >= 10_000) return `${nf1.format(kg / 1000)} t`;
  return `${nf0.format(kg)} kg`;
}

export function fmtMinutes(seconds: number | null | undefined): string {
  if (!seconds) return '0 min';
  const m = Math.round(seconds / 60);
  if (m < 60) return `${m} min`;
  return `${Math.floor(m / 60)} h ${m % 60} min`;
}

export const uuid = (): string => globalThis.crypto.randomUUID();
