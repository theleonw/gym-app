import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { qk, useExerciseMap, useMuscleNames, useProfile } from '@/data/queries';
import { statsRepo } from '@/data/repositories/stats.repo';
import type { WeeklySummaryRow } from '@/data/types';
import { FeatureGate } from '@/features/billing/FeatureGate';
import { axisProps, chart, tooltipProps } from '@/shared/charts/theme';
import { addDays, localDate, startOfWeek } from '@/shared/lib/dates';
import { fmtInt, fmtKg, fmtVolume } from '@/shared/lib/format';
import { Card, ChipGroup, EmptyState, Page, SectionTitle, Select, Skeleton, Stat } from '@/shared/ui';

const short = (iso: string) => `${iso.slice(8)}/${iso.slice(5, 7)}`;

function delta(cur: number, prev: number | undefined, unit = ''): string | undefined {
  if (prev === undefined) return undefined;
  const d = cur - prev;
  if (d === 0) return 'igual que la anterior';
  return `${d > 0 ? '+' : ''}${Math.round(d * 10) / 10}${unit} vs anterior`;
}

export function ProgressPage() {
  const today = localDate();
  const profile = useProfile();
  const [weeks, setWeeks] = useState(8);
  const summary = useQuery({ queryKey: [...qk.stats, 'weekly', weeks, today], queryFn: () => statsRepo.weeklySummary(weeks, today) });
  const bw = useQuery({ queryKey: [...qk.stats, 'bw-trend', weeks], queryFn: () => statsRepo.bodyweightTrend(addDays(today, -weeks * 7)) });
  const rows = summary.data ?? [];
  const cur = rows[rows.length - 1];
  const prev = rows[rows.length - 2];
  const target = profile.data?.training.days_per_week ?? 4;

  return (
    <Page title="Progreso">
      <ChipGroup options={[{ value: 4, label: '4 semanas' }, { value: 8, label: '8 semanas' }, { value: 12, label: '12 semanas' }, { value: 26, label: '6 meses' }]} value={weeks} onChange={(v) => setWeeks(v as number)} />

      {summary.isPending ? (
        <Skeleton className="mt-4 h-40" />
      ) : !cur ? (
        <div className="mt-4">
          <EmptyState icon="chart" title="Sin datos todavía" message="Completa entrenos y registra tu peso para ver tu progreso." />
        </div>
      ) : (
        <>
          <SectionTitle>Esta semana</SectionTitle>
          <div className="grid grid-cols-2 gap-2">
            <Stat label="Sesiones" value={`${cur.sessions}/${target}`} sub={delta(cur.sessions, prev?.sessions)} accent={cur.sessions >= target} />
            <Stat label="Series efectivas" value={cur.working_sets} sub={delta(cur.working_sets, prev?.working_sets)} />
            <Stat label="Volumen" value={fmtVolume(cur.total_volume_kg)} sub={prev ? delta(Math.round(cur.total_volume_kg), Math.round(prev.total_volume_kg), ' kg') : undefined} />
            <Stat label="Récords" value={cur.prs} />
            <Stat label="Cardio" value={`${cur.cardio_minutes} min`} sub={`${fmtInt(cur.cardio_kcal)} kcal`} />
            <Stat label="Pasos/día" value={cur.avg_steps ? fmtInt(cur.avg_steps) : '—'} sub={`${cur.step_goal_days}/${cur.logged_step_days} días con meta`} />
          </div>

          <SectionTitle>Adherencia</SectionTitle>
          <WeeklyBars rows={rows} dataKey="sessions" name="Sesiones" target={target} />

          <SectionTitle>Volumen semanal</SectionTitle>
          <WeeklyBars rows={rows} dataKey="total_volume_kg" name="Volumen (kg)" />
        </>
      )}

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
                {profile.data?.training.target_weight_kg ? <ReferenceLine y={profile.data.training.target_weight_kg} stroke={chart.tick} strokeDasharray="4 4" label={{ value: 'Objetivo', fill: chart.tick, fontSize: 11, position: 'insideTopRight' }} /> : null}
              </LineChart>
            </ResponsiveContainer>
          </div>
        </Card>
      )}

      <SectionTitle>Series por músculo</SectionTitle>
      <FeatureGate feature="advanced_analytics">
        <MuscleVolume />
      </FeatureGate>

      <SectionTitle>Progresión de cargas</SectionTitle>
      <FeatureGate feature="advanced_analytics">
        <ExerciseProgression />
      </FeatureGate>
    </Page>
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
  if (q.isPending) return <Skeleton className="h-64" />;
  const week = which === 'this' ? thisWeek : lastWeek;
  const data = (q.data ?? [])
    .filter((r) => r.week_start === week && r.effective_sets > 0)
    .sort((a, b) => b.effective_sets - a.effective_sets)
    .map((r) => ({ muscle: names.get(r.muscle_key) ?? r.muscle_key, sets: Math.round(r.effective_sets * 10) / 10 }));
  return (
    <Card>
      <ChipGroup options={[{ value: 'this', label: 'Esta semana' }, { value: 'last', label: 'Semana pasada' }] as const} value={which} onChange={(v) => setWhich(v as 'this' | 'last')} className="mb-3" />
      {data.length === 0 ? (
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
