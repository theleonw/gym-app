import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate, useParams } from 'react-router';
import { qk, useExerciseMap } from '@/data/queries';
import { workoutsRepo } from '@/data/repositories/workouts.repo';
import { formatDuration } from '@/domain/timer/rest-timer';
import { estimate1RM } from '@/domain/metrics/metrics';
import { formatLongDay, formatTime } from '@/shared/lib/dates';
import { fmtKg, fmtVolume } from '@/shared/lib/format';
import { SET_TYPE_LABELS } from '@/shared/lib/labels';
import { Card, ErrorState, Icon, IconButton, Page, Skeleton, Stat, useConfirm, useToast } from '@/shared/ui';

export function SessionDetailPage() {
  const { id = '' } = useParams();
  const q = useQuery({ queryKey: qk.session(id), queryFn: () => workoutsRepo.detail(id) });
  const map = useExerciseMap();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const toast = useToast();
  const confirm = useConfirm();
  const del = useMutation({
    mutationFn: () => workoutsRepo.deleteSession(id),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: qk.history });
      void qc.invalidateQueries({ queryKey: qk.stats });
      toast.success('Entreno eliminado');
      navigate('/history', { replace: true });
    },
    onError: (e) => toast.error(e),
  });

  if (q.isPending) return <Page back title=" "><Skeleton className="h-60" /></Page>;
  if (q.isError) return <Page back title="Entreno"><ErrorState error={q.error} onRetry={() => void q.refetch()} /></Page>;
  const s = q.data;

  return (
    <Page
      back
      title={s.name}
      subtitle={`${formatLongDay(s.local_date)} · ${formatTime(s.started_at)}`}
      actions={
        <IconButton
          label="Eliminar entreno"
          onClick={async () => {
            if (await confirm({ title: '¿Eliminar este entreno?', message: 'Se borran sus series. No se puede deshacer.', confirmLabel: 'Eliminar', danger: true })) del.mutate();
          }}
        >
          <Icon name="trash" className="text-danger" />
        </IconButton>
      }
    >
      <div className="grid grid-cols-3 gap-2">
        <Stat label="Duración" value={formatDuration(s.duration_seconds ?? 0)} />
        <Stat label="Series" value={s.working_sets ?? 0} />
        <Stat label="Volumen" value={fmtVolume(s.total_volume_kg)} />
      </div>
      {(s.perceived_exertion || s.notes) && (
        <Card className="mt-2 text-sm">
          {s.perceived_exertion && <p>RPE de la sesión: <b>{s.perceived_exertion}</b>/10</p>}
          {s.notes && <p className="mt-1 text-muted">{s.notes}</p>}
        </Card>
      )}
      <div className="mt-4 space-y-3">
        {s.exercises.map((e) => {
          const info = map.get(e.exercise_id);
          const swappedFrom = e.replaced_from_exercise_id ? map.get(e.replaced_from_exercise_id) : undefined;
          let n = 0;
          return (
            <Card key={e.id}>
              <p className="font-bold">{info?.name_es ?? 'Ejercicio'}</p>
              {swappedFrom && <p className="text-xs text-muted">En lugar de {swappedFrom.name_es}</p>}
              {e.notes && <p className="text-xs text-muted">{e.notes}</p>}
              <div className="mt-2 space-y-1">
                {e.sets.filter((x) => x.is_completed).map((x) => {
                  const warm = x.set_type === 'warmup';
                  if (!warm) n++;
                  const e1 = warm ? null : estimate1RM(x.weight_kg, x.reps);
                  return (
                    <div key={x.id} className="tabular grid grid-cols-[2rem_1fr_auto] items-center gap-2 text-sm">
                      <span className={warm ? 'text-warning' : 'text-muted'}>{warm ? SET_TYPE_LABELS.warmup.short : x.set_type === 'working' ? n : SET_TYPE_LABELS[x.set_type].short}</span>
                      <span>
                        {fmtKg(x.weight_kg)} × {x.reps}
                        {x.rir !== null ? <span className="text-muted"> · RIR {x.rir}</span> : null}
                      </span>
                      <span className="text-xs text-muted">{e1 ? `1RM≈${fmtKg(e1)}` : ''}</span>
                    </div>
                  );
                })}
              </div>
            </Card>
          );
        })}
      </div>
    </Page>
  );
}
