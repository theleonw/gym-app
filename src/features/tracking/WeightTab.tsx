import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { CartesianGrid, ComposedChart, Legend, Line, ResponsiveContainer, Scatter, Tooltip, XAxis, YAxis } from 'recharts';
import { qk, useProfile } from '@/data/queries';
import { trackingRepo } from '@/data/repositories/tracking.repo';
import type { BodyWeightLog } from '@/data/types';
import { movingAverage7, weeklyRate } from '@/domain/bodyweight/trend';
import { axisProps, chart, tooltipProps } from '@/shared/charts/theme';
import { addDays, formatDay, formatTime, localDate } from '@/shared/lib/dates';
import { fmtKg } from '@/shared/lib/format';
import { Button, Card, ChipGroup, EmptyState, Icon, IconButton, Label, NumberStepper, SectionTitle, Skeleton, Stat, useConfirm, useToast } from '@/shared/ui';
import { afterLocalWrite } from './sync';

const CONDITIONS: { value: NonNullable<BodyWeightLog['conditions']>; label: string }[] = [
  { value: 'fasted_morning', label: 'En ayunas' },
  { value: 'post_meal', label: 'Después de comer' },
  { value: 'post_workout', label: 'Post entreno' },
  { value: 'evening', label: 'Noche' },
  { value: 'other', label: 'Otro' },
];

const RANGES = [
  { value: 30, label: '30 d' },
  { value: 90, label: '90 d' },
  { value: 180, label: '6 m' },
  { value: 365, label: '1 año' },
];

export function WeightTab() {
  const qc = useQueryClient();
  const toast = useToast();
  const confirm = useConfirm();
  const profile = useProfile();
  const [range, setRange] = useState(90);
  const from = addDays(localDate(), -range);
  const list = useQuery({ queryKey: [...qk.tracking, 'weights', from], queryFn: () => trackingRepo.listWeights(from) });
  const [kg, setKg] = useState<number | null>(null);
  const [fat, setFat] = useState<number | null>(null);
  const [cond, setCond] = useState<NonNullable<BodyWeightLog['conditions']>>('fasted_morning');

  const rows = list.data ?? [];
  const latest = rows[0]?.weight_kg ?? null;
  const value = kg ?? latest;

  // Un punto por día (media de las lecturas) para la tendencia.
  const perDay = new Map<string, number[]>();
  for (const r of rows) perDay.set(r.local_date, [...(perDay.get(r.local_date) ?? []), r.weight_kg]);
  const daily = [...perDay.entries()].map(([local_date, v]) => ({ local_date, weight_kg: v.reduce((a, b) => a + b, 0) / v.length }));
  const trend = movingAverage7(daily);
  const rate = weeklyRate(daily);
  const data = trend.map((p) => ({ date: p.local_date.slice(5), weight: Number(p.weight_kg.toFixed(2)), avg: p.avg7 }));
  const target = profile.data?.training.target_weight_kg ?? null;
  const lastAvg = trend[trend.length - 1]?.avg7 ?? null;

  const save = useMutation({
    mutationFn: async () => {
      await trackingRepo.addWeight({ measured_at: new Date().toISOString(), local_date: localDate(), weight_kg: value ?? 0, body_fat_pct: fat, conditions: cond, notes: null });
      await afterLocalWrite(qc);
    },
    onSuccess: () => {
      toast.success('Peso registrado');
      setKg(null);
    },
    onError: (e) => toast.error(e),
  });
  const del = useMutation({
    mutationFn: async (id: string) => {
      await trackingRepo.deleteWeight(id);
      await afterLocalWrite(qc);
    },
    onError: (e) => toast.error(e),
  });

  return (
    <div>
      <Card className="space-y-3">
        <NumberStepper label="Peso" value={value} onChange={setKg} step={0.1} decimals={1} min={25} max={350} suffix="kg" />
        <NumberStepper label="% grasa (opcional)" value={fat} onChange={setFat} step={0.5} decimals={1} min={2} max={70} size="md" placeholder="—" />
        <div>
          <Label>Condición</Label>
          <ChipGroup options={CONDITIONS} value={cond} onChange={(v) => setCond(v as typeof cond)} />
        </div>
        <Button size="lg" block loading={save.isPending} disabled={!value || value < 25} onClick={() => save.mutate()}>
          Registrar peso
        </Button>
      </Card>

      <div className="mt-3 grid grid-cols-3 gap-2">
        <Stat label="Media 7 d" value={lastAvg ? fmtKg(lastAvg) : '—'} accent />
        <Stat label="Ritmo" value={rate === null ? '—' : `${rate > 0 ? '+' : ''}${rate.toFixed(2)}`} sub="kg/semana" />
        <Stat label="Objetivo" value={target ? fmtKg(target) : '—'} sub={target && lastAvg ? `${(lastAvg - target > 0 ? '−' : '+')}${Math.abs(lastAvg - target).toFixed(1)} kg` : undefined} />
      </div>

      <SectionTitle action={<ChipGroup options={RANGES} value={range} onChange={(v) => setRange(v as number)} className="gap-1 [&>button]:min-h-8 [&>button]:px-2.5 [&>button]:text-xs" />}>Tendencia</SectionTitle>
      {list.isPending ? (
        <Skeleton className="h-56" />
      ) : data.length < 2 ? (
        <EmptyState icon="scale" title="Registra al menos dos días" message="Pésate en ayunas después del baño, 3 a 7 veces por semana. La media de 7 días elimina el ruido del agua y la comida." />
      ) : (
        <Card>
          <div className="h-60">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={data} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                <CartesianGrid stroke={chart.grid} vertical={false} />
                <XAxis dataKey="date" {...axisProps} minTickGap={24} />
                <YAxis {...axisProps} domain={['dataMin - 1', 'dataMax + 1']} width={52} tickFormatter={(v: number) => v.toFixed(0)} />
                <Tooltip {...tooltipProps} formatter={(v, name) => [fmtKg(Number(v)), name]} />
                <Legend wrapperStyle={{ color: chart.tick, fontSize: 12 }} />
                <Scatter dataKey="weight" name="Pesaje diario" fill={chart.series[0]} />
                <Line type="monotone" dataKey="avg" name="Media 7 días" stroke={chart.series[1]} strokeWidth={2} dot={false} />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </Card>
      )}

      <SectionTitle>Registros</SectionTitle>
      <div className="space-y-1">
        {rows.slice(0, 30).map((r) => (
          <div key={r.id} className="flex items-center gap-3 rounded-2xl bg-surface px-4 py-2">
            <div className="min-w-0 flex-1">
              <p className="tabular font-semibold">
                {fmtKg(r.weight_kg)}
                {r.body_fat_pct ? <span className="text-muted"> · {r.body_fat_pct}% grasa</span> : null}
              </p>
              <p className="text-xs capitalize text-muted">
                {formatDay(r.local_date)} · {formatTime(r.measured_at)}
                {r.conditions ? ` · ${CONDITIONS.find((c) => c.value === r.conditions)?.label}` : ''}
              </p>
            </div>
            <IconButton
              label="Eliminar"
              onClick={async () => {
                if (await confirm({ title: '¿Eliminar este registro?', confirmLabel: 'Eliminar', danger: true })) del.mutate(r.id);
              }}
            >
              <Icon name="trash" size={20} className="text-muted" />
            </IconButton>
          </div>
        ))}
      </div>
    </div>
  );
}
