import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Bar, BarChart, CartesianGrid, Cell, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { qk, useProfile } from '@/data/queries';
import { profileRepo } from '@/data/repositories/profile.repo';
import { statsRepo } from '@/data/repositories/stats.repo';
import { trackingRepo } from '@/data/repositories/tracking.repo';
import { axisProps, chart, tooltipProps } from '@/shared/charts/theme';
import { addDays, localDate } from '@/shared/lib/dates';
import { fmtInt } from '@/shared/lib/format';
import { Button, Card, NumberStepper, ProgressBar, SectionTitle, Stat, useToast } from '@/shared/ui';
import { afterLocalWrite } from './sync';

export function StepsTab() {
  const today = localDate();
  const from = addDays(today, -29);
  const profile = useProfile();
  const qc = useQueryClient();
  const toast = useToast();
  const list = useQuery({ queryKey: [...qk.tracking, 'steps', from], queryFn: () => trackingRepo.listSteps(from, today) });
  const streaks = useQuery({ queryKey: [...qk.stats, 'streaks', today], queryFn: () => statsRepo.streaks(today) });
  const goalSetting = profile.data?.settings.daily_steps_goal ?? 10000;
  const todayRow = list.data?.find((d) => d.local_date === today);
  const [steps, setSteps] = useState<number | null>(null);
  const [goal, setGoal] = useState<number | null>(null);
  useEffect(() => setSteps(todayRow?.steps ?? null), [todayRow?.steps]);

  const save = useMutation({
    mutationFn: async () => {
      if (goal !== null && goal !== goalSetting) {
        await profileRepo.updateSettings({ daily_steps_goal: goal });
        void qc.invalidateQueries({ queryKey: qk.profile });
      }
      await trackingRepo.setSteps(today, steps ?? 0, goal ?? goalSetting);
      await afterLocalWrite(qc);
    },
    onSuccess: () => toast.success('Pasos guardados'),
    onError: (e) => toast.error(e),
  });

  const byDate = new Map((list.data ?? []).map((d) => [d.local_date, d]));
  const data = Array.from({ length: 30 }, (_, i) => {
    const d = addDays(from, i);
    const row = byDate.get(d);
    return { date: d.slice(8), steps: row?.steps ?? 0, goal: row?.goal_steps ?? goalSetting };
  });
  const logged = (list.data ?? []).filter((d) => d.steps > 0);
  const avg = logged.length ? Math.round(logged.reduce((a, d) => a + d.steps, 0) / logged.length) : null;
  const s = streaks.data;
  const effectiveGoal = goal ?? goalSetting;

  return (
    <div>
      <Card>
        <NumberStepper label="Pasos de hoy" value={steps} onChange={setSteps} step={500} max={150000} />
        <ProgressBar value={steps ?? 0} max={effectiveGoal} className="mt-3" />
        <p className="mt-1 text-xs text-muted">
          {fmtInt(steps ?? 0)} de {fmtInt(effectiveGoal)} · {steps && steps >= effectiveGoal ? '¡Meta cumplida!' : `faltan ${fmtInt(Math.max(0, effectiveGoal - (steps ?? 0)))}`}
        </p>
        <div className="mt-3">
          <NumberStepper label="Meta diaria" value={effectiveGoal} onChange={setGoal} step={500} min={1000} max={50000} size="md" />
        </div>
        <Button size="lg" block className="mt-3" loading={save.isPending} onClick={() => save.mutate()}>
          Guardar
        </Button>
      </Card>

      <div className="mt-3 grid grid-cols-3 gap-2">
        <Stat label="Racha" value={s?.steps_current_days ?? '—'} sub="días" accent />
        <Stat label="Mejor racha" value={s?.steps_best_days ?? '—'} sub="días" />
        <Stat label="Media 30 d" value={avg ? fmtInt(avg) : '—'} />
      </div>

      <SectionTitle>Últimos 30 días</SectionTitle>
      <Card>
        <div className="h-52">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data} margin={{ top: 8, right: 4, left: -12, bottom: 0 }}>
              <CartesianGrid stroke={chart.grid} vertical={false} />
              <XAxis dataKey="date" {...axisProps} interval={4} />
              <YAxis {...axisProps} width={48} tickFormatter={(v: number) => (v >= 1000 ? `${Math.round(v / 1000)}k` : String(v))} />
              <Tooltip {...tooltipProps} cursor={{ fill: '#ffffff10' }} formatter={(v) => [fmtInt(Number(v)), 'Pasos']} />
              <ReferenceLine y={effectiveGoal} stroke={chart.tick} strokeDasharray="4 4" />
              <Bar dataKey="steps" name="Pasos" radius={[4, 4, 0, 0]}>
                {data.map((d) => (
                  <Cell key={d.date} fill={d.steps >= d.goal ? chart.good : chart.series[0]} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
        <p className="mt-2 text-xs text-muted">Verde: meta cumplida. Línea punteada: meta actual.</p>
      </Card>
    </div>
  );
}
