import { round } from '../metrics/metrics';

export interface WeightPoint {
  local_date: string; // YYYY-MM-DD
  weight_kg: number;
}

export interface TrendPoint extends WeightPoint {
  avg7: number;
}

/** Media móvil de 7 días calendario (no de 7 registros): tolera días sin pesarse. */
export function movingAverage7(points: readonly WeightPoint[]): TrendPoint[] {
  const sorted = [...points].sort((a, b) => a.local_date.localeCompare(b.local_date));
  return sorted.map((p) => {
    const end = toDay(p.local_date);
    const window = sorted.filter((q) => {
      const d = toDay(q.local_date);
      return d <= end && d > end - 7;
    });
    const avg = window.reduce((acc, q) => acc + q.weight_kg, 0) / window.length;
    return { ...p, avg7: round(avg, 2) };
  });
}

/** Cambio semanal estimado (kg/semana) por regresión lineal sobre los últimos `days` días. */
export function weeklyRate(points: readonly WeightPoint[], days = 21): number | null {
  if (points.length < 4) return null;
  const sorted = [...points].sort((a, b) => a.local_date.localeCompare(b.local_date));
  const last = toDay(sorted[sorted.length - 1]!.local_date);
  const recent = sorted.filter((p) => toDay(p.local_date) > last - days);
  if (recent.length < 4) return null;
  const xs = recent.map((p) => toDay(p.local_date));
  const ys = recent.map((p) => p.weight_kg);
  const mx = xs.reduce((a, b) => a + b, 0) / xs.length;
  const my = ys.reduce((a, b) => a + b, 0) / ys.length;
  let num = 0;
  let den = 0;
  for (let i = 0; i < xs.length; i++) {
    num += (xs[i]! - mx) * (ys[i]! - my);
    den += (xs[i]! - mx) ** 2;
  }
  if (den === 0) return null;
  return round((num / den) * 7, 2);
}

const toDay = (iso: string) => Math.floor(Date.parse(`${iso}T00:00:00Z`) / 86_400_000);
