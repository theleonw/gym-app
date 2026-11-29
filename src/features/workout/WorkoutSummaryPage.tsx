import { useQuery } from '@tanstack/react-query';
import { Link, useLocation, useParams } from 'react-router';
import { kvCache } from '@/data/offline/db';
import { workoutsRepo } from '@/data/repositories/workouts.repo';
import type { SessionSummary } from '@/data/types';
import { formatDuration } from '@/domain/timer/rest-timer';
import { fmtKg, fmtVolume } from '@/shared/lib/format';
import { RECORD_LABELS } from '@/shared/lib/labels';
import { Button, Card, ErrorState, Icon, Page, SectionTitle, Skeleton, Stat } from '@/shared/ui';

export function WorkoutSummaryPage() {
  const { id = '' } = useParams();
  const location = useLocation();
  const fromState = (location.state as { summary?: SessionSummary } | null)?.summary;
  const q = useQuery({
    queryKey: ['summary', id],
    initialData: fromState,
    staleTime: fromState ? 30_000 : 0,
    queryFn: async () => {
      try {
        const s = await workoutsRepo.summary(id);
        await kvCache.set(`summary:${id}`, s);
        return s;
      } catch (e) {
        const cached = await kvCache.get<SessionSummary>(`summary:${id}`);
        if (cached) return cached;
        throw e;
      }
    },
  });

  if (q.isPending || (!q.isError && !q.data)) return <Page title="Resumen"><Skeleton className="h-60" /></Page>;
  if (q.isError) return <Page title="Resumen" back="/"><ErrorState error={q.error} onRetry={() => void q.refetch()} /></Page>;
  const s = q.data!;

  return (
    <Page title="¡Entreno completado!" subtitle={s.name}>
      <div className="grid grid-cols-2 gap-2">
        <Stat label="Duración" value={formatDuration(s.duration_seconds)} accent />
        <Stat label="Volumen" value={fmtVolume(s.total_volume_kg)} />
        <Stat label="Series efectivas" value={s.working_sets} />
        <Stat label="Récords" value={s.pr_count} />
      </div>

      {s.personal_records.length > 0 && (
        <>
          <SectionTitle>Récords personales</SectionTitle>
          <Card className="space-y-3 border border-warning/30">
            {s.personal_records.map((p, i) => (
              <div key={i} className="flex items-center gap-3">
                <span className="text-2xl">🏆</span>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold">{p.name_es}</p>
                  <p className="text-xs text-muted">
                    {RECORD_LABELS[p.record_type]}
                    {p.weight_kg !== null && p.reps !== null ? ` · ${p.weight_kg} kg × ${p.reps}` : ''}
                  </p>
                </div>
                <div className="tabular text-right">
                  <p className="font-bold">{p.record_type === 'max_set_volume' ? fmtVolume(p.value) : fmtKg(p.value)}</p>
                  {p.previous_value !== null && <p className="text-xs text-muted">antes {p.record_type === 'max_set_volume' ? fmtVolume(p.previous_value) : fmtKg(p.previous_value)}</p>}
                </div>
              </div>
            ))}
          </Card>
        </>
      )}

      <SectionTitle>Ejercicios</SectionTitle>
      <Card className="divide-y divide-border/50 py-1">
        {s.exercises.map((e) => (
          <div key={e.exercise_id} className="flex items-center justify-between gap-2 py-2">
            <div className="min-w-0">
              <p className="truncate font-semibold">{e.name_es}</p>
              <p className="text-xs text-muted">
                {e.sets_completed} series · máx {fmtKg(e.top_weight_kg)}
                {e.best_e1rm ? ` · 1RM≈${fmtKg(e.best_e1rm)}` : ''}
              </p>
            </div>
            <span className="tabular shrink-0 text-sm">{fmtVolume(e.volume_kg)}</span>
          </div>
        ))}
      </Card>

      <div className="mt-6 grid grid-cols-2 gap-2">
        <Link to={`/history/${s.session_id}`}>
          <Button variant="secondary" block icon={<Icon name="list" size={20} />}>
            Detalle
          </Button>
        </Link>
        <Link to="/" replace>
          <Button block icon={<Icon name="home" size={20} />}>
            Inicio
          </Button>
        </Link>
      </div>
    </Page>
  );
}
