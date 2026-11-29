import { useQuery } from '@tanstack/react-query';
import { motion } from 'motion/react';
import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { qk, useExerciseMap, useMuscleNames, useProfile } from '@/data/queries';
import { statsRepo } from '@/data/repositories/stats.repo';
import { trackingRepo } from '@/data/repositories/tracking.repo';
import type { WeeklySummaryRow } from '@/data/types';
import { achievements, bestPerExercise, monthVsMonth, pctChange, strengthTrend, sumPeriod, weightGoalEta, type PeriodStats } from '@/domain/progress/progress';
import { FeatureGate } from '@/features/billing/FeatureGate';
import { axisProps, chart, tooltipProps } from '@/shared/charts/theme';
import { addDays, formatDay, localDate, startOfWeek } from '@/shared/lib/dates';
import { fmtInt, fmtKg, fmtVolume } from '@/shared/lib/format';
import { RECORD_LABELS } from '@/shared/lib/labels';
import { CountUp, Stagger, StaggerItem } from '@/shared/motion';
import { Badge, Card, ChipGroup, cn, EmptyState, Page, SectionTitle, Select, Skeleton, Stat } from '@/shared/ui';
import { MuscleMap } from './MuscleMap';

const short = (iso: string) => `${iso.slice(8)}/${iso.slice(5, 7)}`;

function delta(cur: number, prev: number | undefined, unit = ''): string | undefined {
  if (prev === undefined) return undefined;
  const d = cur - prev;
  if (d === 0) return 'igual que la anterior';
  return `${d > 0 ? '+' : ''}${Math.round(d * 10) / 10}${unit} vs anterior`;
}

const TABS = [
  { key: 'summary', label: 'Resumen' },
  { key: 'strength', label: 'Fuerza' },
  { key: 'body', label: 'Cuerpo' },
  { key: 'awards', label: 'Logros' },
] as const;
type TabKey = (typeof TABS)[number]['key'];

export function ProgressPage() {
  const [params, setParams] = useSearchParams();
  const tab = (TABS.find((t) => t.key === params.get('tab'))?.key ?? 'summary') as TabKey;
  return (
    <Page title="Progreso">
      <div className="card-sheen mb-3 flex rounded-2xl bg-surface p-1">
        {TABS.map((t) => (
          <button key={t.key} type="button" onClick={() => setParams({ tab: t.key }, { replace: true })} className="pressable relative flex-1 rounded-xl py-2 text-sm font-semibold">
            {tab === t.key && <motion.span layoutId="progress-tab" className="absolute inset-0 rounded-xl bg-ember" transition={{ type: 'spring', stiffness: 500, damping: 38 }} />}
            <span className={cn('relative', tab === t.key ? 'text-black' : 'text-muted')}>{t.label}</span>
          </button>
        ))}
      </div>
      <motion.div key={tab} initial={{ opacity: 0, x: 12 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.28 }}>
        {tab === 'summary' && <SummaryTab />}
        {tab === 'strength' && <StrengthTab />}
        {tab === 'body' && <BodyTab />}
        {tab === 'awards' && <AwardsTab />}
      </motion.div>
    </Page>
  );
}

// ------------------------------------------------------------------ Resumen
function SummaryTab() {
  const today = localDate();
  const profile = useProfile();
  const [weeks, setWeeks] = useState(8);
  const summary = useQuery({ queryKey: [...qk.stats, 'weekly', weeks, today], queryFn: () => statsRepo.weeklySummary(weeks, today) });
  const rows = summary.data ?? [];
  const cur = rows[rows.length - 1];
  const prev = rows[rows.length - 2];
  const target = profile.data?.training.days_per_week ?? 4;

  return (
    <>
      <ChipGroup options={[{ value: 4, label: '4 sem' }, { value: 8, label: '8 sem' }, { value: 12, label: '12 sem' }, { value: 26, label: '6 meses' }]} value={weeks} onChange={(v) => setWeeks(v as number)} />
      {summary.isPending ? (
        <Skeleton className="mt-4 h-40" />
      ) : !cur ? (
        <div className="mt-4">
          <EmptyState icon="chart" title="Sin datos todavía" message="Completa entrenos y registra tu peso para ver tu progreso." />
        </div>
      ) : (
        <>
          <SectionTitle>Esta semana</SectionTitle>
          <Stagger className="grid grid-cols-2 gap-2">
            <StaggerItem><Stat label="Sesiones" value={<><CountUp value={cur.sessions} />/{target}</>} sub={delta(cur.sessions, prev?.sessions)} accent={cur.sessions >= target} /></StaggerItem>
            <StaggerItem><Stat label="Series efectivas" value={<CountUp value={cur.working_sets} />} sub={delta(cur.working_sets, prev?.working_sets)} /></StaggerItem>
            <StaggerItem><Stat label="Volumen" value={<CountUp value={cur.total_volume_kg} format={fmtVolume} />} sub={prev ? delta(Math.round(cur.total_volume_kg), Math.round(prev.total_volume_kg), ' kg') : undefined} /></StaggerItem>
            <StaggerItem><Stat label="Récords" value={<CountUp value={cur.prs} />} accent={cur.prs > 0} /></StaggerItem>
            <StaggerItem><Stat label="Cardio" value={`${cur.cardio_minutes} min`} sub={`${fmtInt(cur.cardio_kcal)} kcal`} /></StaggerItem>
            <StaggerItem><Stat label="Pasos/día" value={cur.avg_steps ? fmtInt(cur.avg_steps) : '—'} sub={`${cur.step_goal_days}/${cur.logged_step_days} días con meta`} /></StaggerItem>
          </Stagger>
        </>
      )}

      <Comparisons />

      {cur && (
        <>
          <SectionTitle>Adherencia</SectionTitle>
          <WeeklyBars rows={rows} dataKey="sessions" name="Sesiones" target={target} />
          <SectionTitle>Volumen semanal</SectionTitle>
          <WeeklyBars rows={rows} dataKey="total_volume_kg" name="Volumen (kg)" />
        </>
      )}

      <SectionTitle>Mapa muscular</SectionTitle>
      <FeatureGate feature="advanced_analytics">
        <MuscleVolume />
      </FeatureGate>
    </>
  );
}

function CompareRow({ label, cur, prev, fmt = (n: number) => fmtInt(n) }: { label: string; cur: number; prev: number; fmt?: (n: number) => string }) {
  const pct = pctChange(cur, prev);
  const up = cur >= prev;
  return (
    <div className="flex items-center justify-between gap-2 py-1.5">
      <span className="text-sm text-muted">{label}</span>
      <span className="flex items-center gap-2">
        <span className="tabular text-xs text-muted">{fmt(prev)}</span>
        <span className="text-muted">→</span>
        <b className="tabular">{fmt(cur)}</b>
        {pct !== null && pct !== 0 && <Badge tone={up ? 'success' : 'danger'}>{`${up ? '▲' : '▼'} ${Math.abs(pct)}%`}</Badge>}
      </span>
    </div>
  );
}

function CompareCard({ title, subtitle, cur, prev }: { title: string; subtitle: string; cur: PeriodStats; prev: PeriodStats }) {
  return (
    <Card>
      <p className="font-bold">{title}</p>
      <p className="mb-2 text-xs text-muted">{subtitle}</p>
      <CompareRow label="Entrenos" cur={cur.sessions} prev={prev.sessions} />
      <CompareRow label="Series" cur={cur.sets} prev={prev.sets} />
      <CompareRow label="Volumen" cur={cur.volume} prev={prev.volume} fmt={fmtVolume} />
      <CompareRow label="Récords" cur={cur.prs} prev={prev.prs} />
      <CompareRow label="Minutos" cur={cur.minutes} prev={prev.minutes} />
    </Card>
  );
}

function Comparisons() {
  const today = localDate();
  const q = useQuery({ queryKey: [...qk.stats, 'sessions-lite'], queryFn: () => statsRepo.sessionsLite() });
  const [mode, setMode] = useState<'month' | 'block'>('month');
  if (q.isPending) return <Skeleton className="mt-4 h-48" />;
  const sessions = q.data ?? [];
  if (sessions.length === 0) return null;
  const m = monthVsMonth(sessions, today);
  const blockEnd = addDays(today, 1);
  const curBlock = sumPeriod(sessions, addDays(today, -27), blockEnd);
  const prevBlock = sumPeriod(sessions, addDays(today, -55), addDays(today, -27));
  return (
    <>
      <SectionTitle
        action={
          <ChipGroup options={[{ value: 'month', label: 'Mes' }, { value: 'block', label: 'Bloque' }] as const} value={mode} onChange={(v) => setMode(v as 'month' | 'block')} />
        }
      >
        Comparativa
      </SectionTitle>
      {mode === 'month' ? (
        <CompareCard title="Este mes vs mes pasado" subtitle={`Del día 1 al ${m.dayOfMonth} de cada mes`} cur={m.current} prev={m.previous} />
      ) : (
        <CompareCard title="Últimas 4 semanas vs 4 anteriores" subtitle="Un bloque típico de mesociclo" cur={curBlock} prev={prevBlock} />
      )}
    </>
  );
}

// ------------------------------------------------------------------ Fuerza
function StrengthTab() {
  return (
    <>
      <SectionTitle>Índice de fuerza</SectionTitle>
      <FeatureGate feature="advanced_analytics">
        <StrengthIndex />
      </FeatureGate>
      <SectionTitle>1RM por ejercicio</SectionTitle>
      <FeatureGate feature="advanced_analytics">
        <ExerciseProgression />
      </FeatureGate>
      <PRBoard />
    </>
  );
}

function StrengthIndex() {
  const map = useExerciseMap();
  const top = useQuery({ queryKey: [...qk.stats, 'top-exercises'], queryFn: () => statsRepo.topExercises(15) });
  const ids = (top.data ?? []).slice(0, 5).map((t) => t.exercise_id);
  const pts = useQuery({ queryKey: [...qk.stats, 'progress-points', ids.join(',')], queryFn: () => statsRepo.progressPoints(ids), enabled: ids.length > 0 });
  const data = useMemo(() => strengthTrend(pts.data ?? [], ids, startOfWeek).map((r) => ({ week: short(r.week), total: r.total })), [pts.data, ids]);
  if (top.isPending || (ids.length > 0 && pts.isPending)) return <Skeleton className="h-56" />;
  if (data.length < 2) return <p className="px-1 text-sm text-muted">Entrena dos semanas o más para ver tu índice de fuerza.</p>;
  const first = data[0]!.total;
  const last = data[data.length - 1]!.total;
  const pct = pctChange(last, first);
  return (
    <Card>
      <div className="flex items-end justify-between">
        <div>
          <p className="tabular text-3xl font-black">
            <CountUp value={last} /> <span className="text-base font-semibold text-muted">kg</span>
          </p>
          <p className="text-xs text-muted">Suma de tu mejor 1RM estimado en {ids.length} ejercicios clave</p>
        </div>
        {pct !== null && pct !== 0 && <Badge tone={pct > 0 ? 'success' : 'danger'}>{`${pct > 0 ? '+' : ''}${pct}%`}</Badge>}
      </div>
      <div className="mt-3 h-44">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={data} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
            <defs>
              <linearGradient id="strength-fill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stopColor="#ff6a2b" stopOpacity={0.45} />
                <stop offset="1" stopColor="#ff6a2b" stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGrid stroke={chart.grid} vertical={false} />
            <XAxis dataKey="week" {...axisProps} minTickGap={24} />
            <YAxis {...axisProps} domain={['dataMin - 10', 'dataMax + 10']} width={52} tickFormatter={(v: number) => String(Math.round(v))} />
            <Tooltip {...tooltipProps} formatter={(v) => [fmtKg(Number(v)), 'Índice']} />
            <Area type="monotone" dataKey="total" stroke="#ff6a2b" strokeWidth={2} fill="url(#strength-fill)" />
          </AreaChart>
        </ResponsiveContainer>
      </div>
      <p className="mt-1 truncate text-xs text-muted">{ids.map((id) => map.get(id)?.name_es).filter(Boolean).join(' · ')}</p>
    </Card>
  );
}

function PRBoard() {
  const map = useExerciseMap();
  const q = useQuery({ queryKey: [...qk.stats, 'prs'], queryFn: () => statsRepo.allPRs() });
  const [view, setView] = useState<'timeline' | 'best'>('timeline');
  const prs = q.data ?? [];
  const best = useMemo(() => bestPerExercise(prs), [prs]);
  return (
    <>
      <SectionTitle
        action={<ChipGroup options={[{ value: 'timeline', label: 'Línea de tiempo' }, { value: 'best', label: 'Por ejercicio' }] as const} value={view} onChange={(v) => setView(v as 'timeline' | 'best')} />}
      >
        Récords
      </SectionTitle>
      {q.isPending ? (
        <Skeleton className="h-40" />
      ) : prs.length === 0 ? (
        <EmptyState icon="trophy" title="Aún no hay récords" message="Cada vez que superes tu mejor peso, 1RM o volumen en una serie aparecerá aquí." />
      ) : view === 'timeline' ? (
        <div className="relative ml-3 border-l border-border pl-5">
          {prs.slice(0, 40).map((p, i) => (
            <motion.div key={p.id} initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: Math.min(i, 12) * 0.03 }} className="relative pb-4">
              <span className="absolute -left-[27px] top-1 h-3 w-3 rounded-full bg-ember ring-4 ring-bg" />
              <p className="text-xs text-muted">{formatDay(p.achieved_at.slice(0, 10))}</p>
              <p className="font-semibold">{map.get(p.exercise_id)?.name_es ?? 'Ejercicio'}</p>
              <p className="text-sm">
                {RECORD_LABELS[p.record_type]}: <b className="text-accent">{p.record_type === 'max_set_volume' ? fmtVolume(p.value) : p.record_type === 'max_reps_at_weight' ? `${p.reps} reps × ${fmtKg(p.weight_kg)}` : fmtKg(p.value)}</b>
                {p.previous_value ? <span className="text-muted"> (antes {p.record_type === 'max_reps_at_weight' ? p.previous_value : fmtKg(p.previous_value)})</span> : null}
              </p>
            </motion.div>
          ))}
        </div>
      ) : (
        <div className="space-y-2">
          {[...best.entries()].map(([exId, m]) => (
            <Card key={exId} className="py-3">
              <Link to={`/exercises/${exId}`} className="font-semibold">{map.get(exId)?.name_es ?? 'Ejercicio'}</Link>
              <div className="mt-1.5 grid grid-cols-3 gap-2 text-center">
                <div><p className="text-[11px] text-muted">Peso máx.</p><p className="tabular font-bold">{fmtKg(m.get('max_weight')?.value)}</p></div>
                <div><p className="text-[11px] text-muted">1RM est.</p><p className="tabular font-bold text-accent">{fmtKg(m.get('max_e1rm')?.value)}</p></div>
                <div><p className="text-[11px] text-muted">Mejor serie</p><p className="tabular font-bold">{m.get('max_set_volume') ? fmtVolume(m.get('max_set_volume')!.value) : '—'}</p></div>
              </div>
            </Card>
          ))}
        </div>
      )}
    </>
  );
}

// ------------------------------------------------------------------ Cuerpo
function BodyTab() {
  const today = localDate();
  const profile = useProfile();
  const [weeks, setWeeks] = useState(12);
  const bw = useQuery({ queryKey: [...qk.stats, 'bw-trend', weeks], queryFn: () => statsRepo.bodyweightTrend(addDays(today, -weeks * 7)) });
  const bwAll = useQuery({ queryKey: [...qk.stats, 'bw-trend', 'eta'], queryFn: () => statsRepo.bodyweightTrend(addDays(today, -60)) });
  const measures = useQuery({ queryKey: [...qk.tracking, 'measures'], queryFn: () => trackingRepo.listMeasurements() });
  const target = profile.data?.training.target_weight_kg ?? null;
  const eta = weightGoalEta(bwAll.data ?? [], target, today);
  const waist = (measures.data ?? []).filter((m) => m.waist_cm).map((m) => ({ date: short(m.local_date), iso: m.local_date, waist: Number(m.waist_cm) })).sort((a, b) => a.iso.localeCompare(b.iso));

  return (
    <>
      <ChipGroup options={[{ value: 4, label: '4 sem' }, { value: 12, label: '12 sem' }, { value: 26, label: '6 meses' }, { value: 52, label: '1 año' }]} value={weeks} onChange={(v) => setWeeks(v as number)} />

      <SectionTitle action={<Link to="/settings/training" className="text-sm text-accent">Editar meta</Link>}>Meta de peso</SectionTitle>
      <Card className="relative overflow-hidden">
        <div aria-hidden className="absolute -right-10 -top-10 h-32 w-32 rounded-full bg-accent/15 blur-2xl" />
        {eta.current === null ? (
          <p className="text-sm text-muted">Registra tu peso varios días para calcular tu ritmo.</p>
        ) : (
          <div className="relative grid grid-cols-3 gap-2 text-center">
            <div>
              <p className="text-[11px] uppercase text-muted">Actual (7 d)</p>
              <p className="tabular text-xl font-black">{fmtKg(eta.current)}</p>
            </div>
            <div>
              <p className="text-[11px] uppercase text-muted">Ritmo</p>
              <p className="tabular text-xl font-black">{eta.ratePerWeek === null ? '—' : `${eta.ratePerWeek > 0 ? '+' : ''}${eta.ratePerWeek}`}</p>
              <p className="text-[11px] text-muted">kg/semana</p>
            </div>
            <div>
              <p className="text-[11px] uppercase text-muted">Meta</p>
              <p className="tabular text-xl font-black text-accent">{target ? fmtKg(target) : '—'}</p>
            </div>
            <p className="col-span-3 mt-2 text-sm">
              {!target
                ? 'Define tu peso objetivo para ver cuándo llegarías.'
                : eta.etaDate
                  ? <>Al ritmo actual llegas en <b>~{eta.weeks} semanas</b> ({formatDay(eta.etaDate)}).</>
                  : eta.remaining !== null && Math.abs(eta.remaining) < 0.3
                    ? '¡Estás en tu meta! 🎯'
                    : 'Tu tendencia aún no va hacia la meta. Revisa calorías y constancia.'}
            </p>
          </div>
        )}
      </Card>

      <SectionTitle action={<Link to="/track?tab=weight" className="text-sm text-accent">Registrar</Link>}>Peso corporal</SectionTitle>
      {bw.isPending ? (
        <Skeleton className="h-56" />
      ) : (bw.data ?? []).length < 2 ? (
        <p className="px-1 text-sm text-muted">Registra tu peso al menos dos días para ver la tendencia.</p>
      ) : (
        <Card>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={bw.data!.map((r) => ({ date: short(r.local_date), weight: r.weight_kg, avg: r.avg_7d }))} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                <CartesianGrid stroke={chart.grid} vertical={false} />
                <XAxis dataKey="date" {...axisProps} minTickGap={24} />
                <YAxis {...axisProps} domain={['dataMin - 1', 'dataMax + 1']} width={52} tickFormatter={(v: number) => v.toFixed(0)} />
                <Tooltip {...tooltipProps} formatter={(v, n) => [fmtKg(Number(v)), n]} />
                <Legend wrapperStyle={{ color: chart.tick, fontSize: 12 }} />
                <Line dataKey="weight" name="Peso diario" stroke={chart.series[0]} strokeWidth={0} dot={{ r: 4, fill: chart.series[0], strokeWidth: 2, stroke: chart.surface }} activeDot={{ r: 6 }} />
                <Line type="monotone" dataKey="avg" name="Media 7 días" stroke={chart.series[1]} strokeWidth={2} dot={false} />
                {target ? <ReferenceLine y={target} stroke={chart.tick} strokeDasharray="4 4" label={{ value: 'Objetivo', fill: chart.tick, fontSize: 11, position: 'insideTopRight' }} /> : null}
              </LineChart>
            </ResponsiveContainer>
          </div>
        </Card>
      )}

      <SectionTitle action={<Link to="/track?tab=measures" className="text-sm text-accent">Medir</Link>}>Cintura</SectionTitle>
      {measures.isPending ? (
        <Skeleton className="h-44" />
      ) : waist.length < 2 ? (
        <p className="px-1 text-sm text-muted">Mide tu cintura cada 1 o 2 semanas: junto al peso es la mejor señal de recomposición.</p>
      ) : (
        <Card>
          <p className="mb-1 text-sm">
            {fmtNumCm(waist[0]!.waist)} → <b>{fmtNumCm(waist[waist.length - 1]!.waist)}</b>{' '}
            <span className={waist[waist.length - 1]!.waist <= waist[0]!.waist ? 'text-success' : 'text-warning'}>
              ({waist[waist.length - 1]!.waist - waist[0]!.waist > 0 ? '+' : ''}
              {Math.round((waist[waist.length - 1]!.waist - waist[0]!.waist) * 10) / 10} cm)
            </span>
          </p>
          <div className="h-40">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={waist} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                <CartesianGrid stroke={chart.grid} vertical={false} />
                <XAxis dataKey="date" {...axisProps} minTickGap={24} />
                <YAxis {...axisProps} domain={['dataMin - 2', 'dataMax + 2']} width={44} tickFormatter={(v: number) => v.toFixed(0)} />
                <Tooltip {...tooltipProps} formatter={(v) => [`${v} cm`, 'Cintura']} />
                <Line type="monotone" dataKey="waist" name="Cintura" stroke={chart.series[2]} strokeWidth={2} dot={{ r: 4 }} />
              </LineChart>
            </ResponsiveContainer>
          </div>
          <p className="mt-1 text-xs text-muted">Si el peso se mantiene y la cintura baja, estás ganando músculo y perdiendo grasa.</p>
        </Card>
      )}
    </>
  );
}

const fmtNumCm = (n: number) => `${Math.round(n * 10) / 10} cm`;

// ------------------------------------------------------------------ Logros
const TIER_STYLE = {
  bronze: 'from-[#c07a3c] to-[#7a4520]',
  silver: 'from-[#d8dbe2] to-[#7d828f]',
  gold: 'from-[#ffd56a] to-[#c98a14]',
  iron: 'from-[#ffb23f] via-[#ff6a2b] to-[#ff3d2e]',
} as const;

function AwardsTab() {
  const today = localDate();
  const sessions = useQuery({ queryKey: [...qk.stats, 'sessions-lite'], queryFn: () => statsRepo.sessionsLite() });
  const prs = useQuery({ queryKey: [...qk.stats, 'prs'], queryFn: () => statsRepo.allPRs() });
  const streaks = useQuery({ queryKey: [...qk.stats, 'streaks', today], queryFn: () => statsRepo.streaks(today) });
  if (sessions.isPending || prs.isPending || streaks.isPending) return <Skeleton className="h-80" />;
  const list = sessions.data ?? [];
  const items = achievements({
    totalSessions: list.length,
    totalVolumeKg: list.reduce((a, s) => a + s.total_volume_kg, 0),
    totalPrs: (prs.data ?? []).length,
    bestWeekStreak: streaks.data?.training_best_weeks ?? 0,
    bestStepStreak: streaks.data?.steps_best_days ?? 0,
    longestSessionMin: Math.max(0, ...list.map((s) => Math.round(s.duration_seconds / 60))),
    earlySessions: list.filter((s) => new Date(s.started_at).getHours() < 7).length,
  });
  const unlocked = items.filter((i) => i.unlocked).length;
  return (
    <>
      <Card className="relative mb-3 overflow-hidden text-center">
        <div aria-hidden className="absolute inset-x-0 -top-16 mx-auto h-40 w-40 rounded-full bg-accent/20 blur-3xl" />
        <p className="relative text-5xl font-black">
          <CountUp value={unlocked} />
          <span className="text-xl text-muted">/{items.length}</span>
        </p>
        <p className="relative text-sm text-muted">medallas desbloqueadas</p>
      </Card>
      <Stagger className="grid grid-cols-2 gap-2" gap={0.03}>
        {items.map((a) => (
          <StaggerItem key={a.id}>
            <div className={cn('card-sheen flex h-full flex-col items-center gap-1.5 rounded-2xl bg-surface p-3 text-center', !a.unlocked && 'opacity-60')}>
              <div className={cn('flex h-14 w-14 items-center justify-center rounded-full bg-gradient-to-br text-2xl shadow-lg', a.unlocked ? TIER_STYLE[a.tier] : 'from-surface-3 to-surface-2 grayscale')}>
                <span>{a.icon}</span>
              </div>
              <p className="text-sm font-bold leading-tight">{a.title}</p>
              <p className="text-[11px] leading-tight text-muted">{a.description}</p>
              {!a.unlocked && (
                <div className="mt-auto h-1.5 w-full overflow-hidden rounded-full bg-surface-3">
                  <div className="h-full rounded-full bg-ember" style={{ width: `${Math.round((a.progress / a.goal) * 100)}%` }} />
                </div>
              )}
            </div>
          </StaggerItem>
        ))}
      </Stagger>
    </>
  );
}

function WeeklyBars({ rows, dataKey, name, target }: { rows: WeeklySummaryRow[]; dataKey: 'sessions' | 'total_volume_kg'; name: string; target?: number }) {
  const data = rows.map((r) => ({ week: short(r.week_start), value: dataKey === 'total_volume_kg' ? Math.round(r.total_volume_kg) : r.sessions }));
  return (
    <Card>
      <div className="h-44">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 8, right: 4, left: -12, bottom: 0 }}>
            <CartesianGrid stroke={chart.grid} vertical={false} />
            <XAxis dataKey="week" {...axisProps} />
            <YAxis {...axisProps} width={48} allowDecimals={false} tickFormatter={(v: number) => (v >= 1000 ? `${Math.round(v / 1000)}k` : String(v))} />
            <Tooltip {...tooltipProps} cursor={{ fill: '#ffffff10' }} formatter={(v) => [dataKey === 'total_volume_kg' ? fmtVolume(Number(v)) : String(v), name]} />
            {target !== undefined && <ReferenceLine y={target} stroke={chart.tick} strokeDasharray="4 4" />}
            <Bar dataKey="value" name={name} fill={chart.series[0]} radius={[4, 4, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </div>
      {target !== undefined && <p className="mt-1 text-xs text-muted">Línea punteada: tu meta de {target} sesiones por semana.</p>}
    </Card>
  );
}

function MuscleVolume() {
  const names = useMuscleNames();
  const thisWeek = startOfWeek(localDate());
  const lastWeek = addDays(thisWeek, -7);
  const q = useQuery({ queryKey: [...qk.stats, 'muscle', lastWeek], queryFn: () => statsRepo.muscleVolume(lastWeek) });
  const [which, setWhich] = useState<'this' | 'last'>('this');
  const [view, setView] = useState<'map' | 'bars'>('map');
  if (q.isPending) return <Skeleton className="h-64" />;
  const week = which === 'this' ? thisWeek : lastWeek;
  const data = (q.data ?? [])
    .filter((r) => r.week_start === week && r.effective_sets > 0)
    .sort((a, b) => b.effective_sets - a.effective_sets)
    .map((r) => ({ muscle: names.get(r.muscle_key) ?? r.muscle_key, sets: Math.round(r.effective_sets * 10) / 10 }));
  return (
    <Card>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <ChipGroup options={[{ value: 'this', label: 'Esta semana' }, { value: 'last', label: 'Pasada' }] as const} value={which} onChange={(v) => setWhich(v as 'this' | 'last')} />
        <ChipGroup options={[{ value: 'map', label: 'Mapa' }, { value: 'bars', label: 'Barras' }] as const} value={view} onChange={(v) => setView(v as 'map' | 'bars')} />
      </div>
      {view === 'map' ? (
        <MuscleMap sets={new Map((q.data ?? []).filter((r) => r.week_start === week).map((r) => [r.muscle_key, r.effective_sets]))} names={names} />
      ) : data.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted">Sin series registradas esa semana.</p>
      ) : (
        <div style={{ height: Math.max(160, data.length * 30) }}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data} layout="vertical" margin={{ top: 0, right: 16, left: 8, bottom: 0 }}>
              <CartesianGrid stroke={chart.grid} horizontal={false} />
              <XAxis type="number" {...axisProps} allowDecimals={false} />
              <YAxis type="category" dataKey="muscle" {...axisProps} width={96} />
              <Tooltip {...tooltipProps} cursor={{ fill: '#ffffff10' }} formatter={(v) => [`${v} series`, 'Efectivas']} />
              <ReferenceLine x={10} stroke={chart.tick} strokeDasharray="4 4" />
              <Bar dataKey="sets" name="Series efectivas" fill={chart.series[2]} radius={[0, 4, 4, 0]} barSize={18} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
      <p className="mt-2 text-xs text-muted">Series efectivas: directas cuentan 1, secundarias 0,5. Línea punteada en 10: mínimo semanal típico para crecer.</p>
    </Card>
  );
}

function ExerciseProgression() {
  const map = useExerciseMap();
  const top = useQuery({ queryKey: [...qk.stats, 'top-exercises'], queryFn: () => statsRepo.topExercises(15) });
  const [id, setId] = useState<string | null>(null);
  useEffect(() => {
    if (!id && top.data?.[0]) setId(top.data[0].exercise_id);
  }, [top.data, id]);
  const q = useQuery({ queryKey: [...qk.stats, 'exercise', id], queryFn: () => statsRepo.exerciseProgress(id!), enabled: !!id });
  if (top.isPending) return <Skeleton className="h-64" />;
  if (!top.data?.length) return <p className="px-1 text-sm text-muted">Entrena unas semanas para ver la progresión de tus ejercicios.</p>;
  const data = (q.data ?? []).map((r) => ({ date: short(r.local_date), top: r.top_weight_kg, e1rm: r.best_e1rm }));
  const first = q.data?.[0];
  const last = q.data?.[q.data.length - 1];
  return (
    <Card>
      <Select value={id ?? ''} onChange={(e) => setId(e.target.value)}>
        {top.data.map((t) => (
          <option key={t.exercise_id} value={t.exercise_id}>
            {map.get(t.exercise_id)?.name_es ?? 'Ejercicio'} ({t.sessions})
          </option>
        ))}
      </Select>
      {first && last && first !== last && last.best_e1rm && first.best_e1rm && (
        <p className="mt-2 text-sm">
          1RM estimado: {fmtKg(first.best_e1rm)} → <b>{fmtKg(last.best_e1rm)}</b>{' '}
          <span className={last.best_e1rm >= first.best_e1rm ? 'text-success' : 'text-danger'}>
            ({last.best_e1rm >= first.best_e1rm ? '+' : ''}
            {Math.round(((last.best_e1rm - first.best_e1rm) / first.best_e1rm) * 1000) / 10}%)
          </span>
        </p>
      )}
      <div className="mt-3 h-56">
        {data.length < 2 ? (
          <p className="py-10 text-center text-sm text-muted">Necesitas al menos dos sesiones de este ejercicio.</p>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={data} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
              <CartesianGrid stroke={chart.grid} vertical={false} />
              <XAxis dataKey="date" {...axisProps} minTickGap={24} />
              <YAxis {...axisProps} domain={['auto', 'auto']} width={52} />
              <Tooltip {...tooltipProps} formatter={(v, n) => [fmtKg(Number(v)), n]} />
              <Legend wrapperStyle={{ color: chart.tick, fontSize: 12 }} />
              <Line type="monotone" dataKey="top" name="Peso máximo" stroke={chart.series[0]} strokeWidth={2} dot={{ r: 4 }} />
              <Line type="monotone" dataKey="e1rm" name="1RM estimado" stroke={chart.series[1]} strokeWidth={2} dot={{ r: 4 }} connectNulls />
            </LineChart>
          </ResponsiveContainer>
        )}
      </div>
    </Card>
  );
}
