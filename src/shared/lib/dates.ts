/** Fecha local del usuario (YYYY-MM-DD). El servidor agrupa por esta fecha, no por UTC. */
export function localDate(d: Date = new Date()): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function addDays(iso: string, days: number): string {
  const d = new Date(`${iso}T12:00:00`);
  d.setDate(d.getDate() + days);
  return localDate(d);
}

/** Día ISO de la semana: 1 = lunes ... 7 = domingo. */
export function isoWeekday(d: Date = new Date()): number {
  const w = d.getDay();
  return w === 0 ? 7 : w;
}

export function startOfWeek(iso: string): string {
  const d = new Date(`${iso}T12:00:00`);
  return addDays(iso, -(isoWeekday(d) - 1));
}

const dayFmt = new Intl.DateTimeFormat('es-CO', { weekday: 'short', day: 'numeric', month: 'short' });
const longFmt = new Intl.DateTimeFormat('es-CO', { weekday: 'long', day: 'numeric', month: 'long' });
const monthFmt = new Intl.DateTimeFormat('es-CO', { month: 'long', year: 'numeric' });
const timeFmt = new Intl.DateTimeFormat('es-CO', { hour: 'numeric', minute: '2-digit' });

export const formatDay = (iso: string) => dayFmt.format(new Date(`${iso}T12:00:00`));
export const formatLongDay = (iso: string) => longFmt.format(new Date(`${iso}T12:00:00`));
export const formatMonth = (d: Date) => monthFmt.format(d);
export const formatTime = (isoDateTime: string) => timeFmt.format(new Date(isoDateTime));

export const WEEKDAY_SHORT = ['L', 'M', 'X', 'J', 'V', 'S', 'D'] as const;
export const WEEKDAY_NAMES = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'] as const;
