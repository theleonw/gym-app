/** Cálculos de progreso puros (sin red): comparativas, tendencia de fuerza, meta de peso y logros. */

export interface SessionLite {
  local_date: string;
  total_volume_kg: number;
  working_sets: number;
  pr_count: number;
  duration_seconds: number;
}

export interface PeriodStats {
  sessions: number;
  volume: number;
  sets: number;
  prs: number;
  minutes: number;
}

const empty = (): PeriodStats => ({ sessions: 0, volume: 0, sets: 0, prs: 0, minutes: 0 });

export function sumPeriod(sessions: SessionLite[], from: string, toExclusive: string): PeriodStats {
  const out = empty();
  for (const s of sessions) {
    if (s.local_date < from || s.local_date >= toExclusive) continue;
    out.sessions += 1;
    out.volume += s.total_volume_kg;
    out.sets += s.working_sets;
    out.prs += s.pr_count;
    out.minutes += Math.round(s.duration_seconds / 60);
  }
  out.volume = Math.round(out.volume);
  return out;
}

const pad = (n: number) => String(n).padStart(2, '0');
const monthStart = (y: number, m: number) => {
  const d = new Date(y, m, 1);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-01`;
};

/**
 * Este mes (hasta hoy) contra el mes anterior hasta el mismo día, para que la comparación sea justa.
 */
export function monthVsMonth(sessions: SessionLite[], today: string): { current: PeriodStats; previous: PeriodStats; dayOfMonth: number } {
  const [y, m, d] = today.split('-').map(Number) as [number, number, number];
  const curStart = monthStart(y, m - 1);
  const prevStart = monthStart(y, m - 2);
  const prevDays = new Date(y, m - 1, 0).getDate();
  const prevCut = `${prevStart.slice(0, 8)}${pad(Math.min(d, prevDays))}`;
  const dayAfter = (iso: string) => {
    const t = new Date(`${iso}T12:00:00`);
    t.setDate(t.getDate() + 1);
    return `${t.getFullYear()}-${pad(t.getMonth() + 1)}-${pad(t.getDate())}`;
  };
  return { current: sumPeriod(sessions, curStart, dayAfter(today)), previous: sumPeriod(sessions, prevStart, dayAfter(prevCut)), dayOfMonth: d };
}

/** Variación porcentual redondeada; null si no hay base. */
export function pctChange(cur: number, prev: number): number | null {
  if (prev <= 0) return cur > 0 ? null : 0;
  return Math.round(((cur - prev) / prev) * 1000) / 10;
}

export interface ProgressPoint {
  exercise_id: string;
  local_date: string;
  best_e1rm: number | null;
}

/**
 * Índice de fuerza total: para cada semana, suma del mejor 1RM estimado *acumulado* de los ejercicios clave.
 * Usa el mejor histórico hasta esa semana, así no cae por una sesión floja. Solo semanas con datos de todos.
 */
export function strengthTrend(points: ProgressPoint[], exerciseIds: string[], weekOf: (iso: string) => string): { week: string; total: number }[] {
  const ids = new Set(exerciseIds);
  const sorted = points.filter((p) => ids.has(p.exercise_id) && p.best_e1rm).sort((a, b) => a.local_date.localeCompare(b.local_date));
  const best = new Map<string, number>();
  const out: { week: string; total: number }[] = [];
  for (const p of sorted) {
    best.set(p.exercise_id, Math.max(best.get(p.exercise_id) ?? 0, p.best_e1rm!));
    const week = weekOf(p.local_date);
    const total = Math.round([...best.values()].reduce((a, b) => a + b, 0));
    const last = out[out.length - 1];
    if (last?.week === week) last.total = total;
    else out.push({ week, total });
  }
  return out;
}

/**
 * Ritmo (kg/semana) a partir de la media de 7 días y fecha estimada para llegar al objetivo.
 * Devuelve eta null si el ritmo va en la dirección contraria o es casi cero.
 */
export function weightGoalEta(trend: { local_date: string; avg_7d: number }[], target: number | null, today: string): { ratePerWeek: number | null; current: number | null; remaining: number | null; etaDate: string | null; weeks: number | null } {
  if (trend.length === 0) return { ratePerWeek: null, current: null, remaining: null, etaDate: null, weeks: null };
  const last = trend[trend.length - 1]!;
  const current = last.avg_7d;
  const remaining = target ? Math.round((target - current) * 10) / 10 : null;
  const cutoff = new Date(`${last.local_date}T12:00:00`);
  cutoff.setDate(cutoff.getDate() - 28);
  const base = trend.find((r) => new Date(`${r.local_date}T12:00:00`) >= cutoff) ?? trend[0]!;
  const days = (Date.parse(`${last.local_date}T12:00:00`) - Date.parse(`${base.local_date}T12:00:00`)) / 86_400_000;
  if (days < 7) return { ratePerWeek: null, current, remaining, etaDate: null, weeks: null };
  const rate = Math.round(((current - base.avg_7d) / days) * 7 * 100) / 100;
  if (remaining === null || Math.abs(rate) < 0.05 || Math.sign(rate) !== Math.sign(remaining)) return { ratePerWeek: rate, current, remaining, etaDate: null, weeks: null };
  const weeks = Math.ceil(Math.abs(remaining / rate));
  if (weeks > 104) return { ratePerWeek: rate, current, remaining, etaDate: null, weeks: null };
  const eta = new Date(`${today}T12:00:00`);
  eta.setDate(eta.getDate() + weeks * 7);
  return { ratePerWeek: rate, current, remaining, etaDate: `${eta.getFullYear()}-${pad(eta.getMonth() + 1)}-${pad(eta.getDate())}`, weeks };
}

export interface AchievementInput {
  totalSessions: number;
  totalVolumeKg: number;
  totalPrs: number;
  bestWeekStreak: number;
  bestStepStreak: number;
  longestSessionMin: number;
  earlySessions: number;
}

export interface Achievement {
  id: string;
  title: string;
  description: string;
  icon: string;
  tier: 'bronze' | 'silver' | 'gold' | 'iron';
  progress: number;
  goal: number;
  unlocked: boolean;
}

const LADDERS: { id: string; icon: string; key: keyof AchievementInput; steps: [number, string, string][]; unit: string }[] = [
  { id: 'sessions', icon: '🏋️', key: 'totalSessions', unit: 'entrenos', steps: [[1, 'Primer paso', 'Completa tu primer entreno'], [10, 'Constante', '10 entrenos completados'], [50, 'Hábito de hierro', '50 entrenos completados'], [150, 'Leyenda del gym', '150 entrenos completados']] },
  { id: 'volume', icon: '⚒️', key: 'totalVolumeKg', unit: 'kg', steps: [[10_000, '10 toneladas', 'Mueve 10.000 kg en total'], [100_000, '100 toneladas', 'Mueve 100.000 kg en total'], [500_000, 'Medio millón', 'Mueve 500.000 kg en total'], [1_000_000, 'Millonario', 'Mueve 1.000.000 kg en total']] },
  { id: 'prs', icon: '🏆', key: 'totalPrs', unit: 'récords', steps: [[1, 'Primer récord', 'Bate tu primer récord personal'], [10, 'Rompe límites', '10 récords personales'], [50, 'Imparable', '50 récords personales'], [150, 'Máquina de PRs', '150 récords personales']] },
  { id: 'streak', icon: '🔥', key: 'bestWeekStreak', unit: 'semanas', steps: [[2, 'En racha', '2 semanas seguidas cumpliendo tu meta'], [4, 'Un mes firme', '4 semanas seguidas'], [12, 'Trimestre de acero', '12 semanas seguidas'], [26, 'Medio año sin fallar', '26 semanas seguidas']] },
  { id: 'steps', icon: '👟', key: 'bestStepStreak', unit: 'días', steps: [[3, 'Caminante', '3 días seguidos con meta de pasos'], [7, 'Semana activa', '7 días seguidos'], [30, 'Mes en movimiento', '30 días seguidos'], [90, 'Pies de hierro', '90 días seguidos']] },
];
const TIERS: Achievement['tier'][] = ['bronze', 'silver', 'gold', 'iron'];

/** Escaleras de logros: devuelve, por categoría, todos los peldaños con su progreso. */
export function achievements(input: AchievementInput): Achievement[] {
  const out: Achievement[] = [];
  for (const l of LADDERS) {
    const v = input[l.key];
    l.steps.forEach(([goal, title, description], i) => {
      out.push({ id: `${l.id}-${goal}`, title, description, icon: l.icon, tier: TIERS[i]!, progress: Math.min(v, goal), goal, unlocked: v >= goal });
    });
  }
  out.push({ id: 'marathon', title: 'Maratón', description: 'Un entreno de 90 minutos o más', icon: '⏱️', tier: 'silver', progress: Math.min(input.longestSessionMin, 90), goal: 90, unlocked: input.longestSessionMin >= 90 });
  out.push({ id: 'early', title: 'Madrugador', description: '5 entrenos empezados antes de las 7 a. m.', icon: '🌅', tier: 'silver', progress: Math.min(input.earlySessions, 5), goal: 5, unlocked: input.earlySessions >= 5 });
  return out;
}

/** Mejor marca por ejercicio y tipo a partir de la lista de récords. */
export function bestPerExercise<T extends { exercise_id: string; record_type: string; value: number; achieved_at: string }>(prs: T[]): Map<string, Map<string, T>> {
  const out = new Map<string, Map<string, T>>();
  for (const p of prs) {
    const m = out.get(p.exercise_id) ?? new Map<string, T>();
    const cur = m.get(p.record_type);
    if (!cur || p.value > cur.value) m.set(p.record_type, p);
    out.set(p.exercise_id, m);
  }
  return out;
}
