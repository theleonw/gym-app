import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { useParams } from 'react-router';
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { qk, useCatalog, useEquipmentNames, useFavorites, useMuscleNames } from '@/data/queries';
import { catalogRepo } from '@/data/repositories/catalog.repo';
import { statsRepo } from '@/data/repositories/stats.repo';
import { workoutsRepo } from '@/data/repositories/workouts.repo';
import { axisProps, chart, tooltipProps } from '@/shared/charts/theme';
import { formatDay } from '@/shared/lib/dates';
import { fmtKg, fmtVolume } from '@/shared/lib/format';
import { PATTERN_LABELS, RECORD_LABELS } from '@/shared/lib/labels';
import { Badge, Button, Card, EmptyState, Icon, IconButton, Page, SectionTitle, Skeleton, TextArea, useToast } from '@/shared/ui';
import { ExerciseThumb } from './ExerciseThumb';

export function ExerciseDetailPage() {
  const { id = '' } = useParams();
  const catalog = useCatalog();
  const muscleNames = useMuscleNames();
  const equipNames = useEquipmentNames();
  const favs = useFavorites();
  const qc = useQueryClient();
  const toast = useToast();
  const e = catalog.data?.exercises.find((x) => x.id === id);

  const needsMedia = !!e && !e.media_gif_url && !e.media_image_url;
  const media = useQuery({ queryKey: ['exercise-media', id], queryFn: () => catalogRepo.resolveMedia(id), enabled: needsMedia, staleTime: Infinity, retry: 0 });
  const progress = useQuery({ queryKey: [...qk.stats, 'exercise', id], queryFn: () => statsRepo.exerciseProgress(id) });
  const prs = useQuery({ queryKey: [...qk.history, 'prs', id], queryFn: () => workoutsRepo.exercisePRs(id) });
  const note = useQuery({ queryKey: ['exercise-note', id], queryFn: () => catalogRepo.getNote(id) });
  const [noteText, setNoteText] = useState('');
  useEffect(() => setNoteText(note.data?.note ?? ''), [note.data]);
  const saveNote = useMutation({
    mutationFn: () => catalogRepo.saveNote(id, noteText),
    onSuccess: () => toast.success('Nota guardada'),
    onError: (err) => toast.error(err),
  });

  if (catalog.isPending) return <Page back title=" "><Skeleton className="h-64" /></Page>;
  if (!e) return <Page back title="Ejercicio"><EmptyState title="No encontrado" message="Este ejercicio ya no existe o no tienes acceso." /></Page>;

  const isFav = (favs.data ?? []).includes(e.id);
  const gif = e.media_gif_url ?? media.data?.media_gif_url ?? null;
  const img = e.media_image_url ?? media.data?.media_image_url ?? null;
  const primary = e.muscles.filter((m) => m.role === 'primary');
  const secondary = e.muscles.filter((m) => m.role === 'secondary');
  const data = (progress.data ?? []).map((r) => ({ date: formatDay(r.local_date), top: r.top_weight_kg, e1rm: r.best_e1rm }));

  async function toggleFav() {
    qc.setQueryData<string[]>(qk.favorites, (prev = []) => (isFav ? prev.filter((x) => x !== id) : [...prev, id]));
    await catalogRepo.setFavorite(id, !isFav).catch((err) => {
      toast.error(err);
      void qc.invalidateQueries({ queryKey: qk.favorites });
    });
  }

  return (
    <Page
      back
      title={e.name_es}
      subtitle={PATTERN_LABELS[e.movement_pattern]}
      actions={
        <IconButton label="Favorito" onClick={() => void toggleFav()}>
          <Icon name="star" className={isFav ? 'fill-warning text-warning' : 'text-muted'} />
        </IconButton>
      }
    >
      <div className="overflow-hidden rounded-3xl bg-white">
        {gif || img ? (
          <img src={gif ?? img ?? ''} alt={e.name_es} className="mx-auto max-h-72 w-full object-contain" />
        ) : (
          <div className="flex h-48 items-center justify-center bg-surface">
            {media.isFetching ? <p className="text-sm text-muted">Buscando demostración…</p> : <ExerciseThumb src={null} className="h-20 w-20" />}
          </div>
        )}
      </div>
      {e.media_video_url && (
        <a href={e.media_video_url} target="_blank" rel="noreferrer" className="mt-2 block text-center text-sm text-accent">
          Ver video
        </a>
      )}

      <div className="mt-3 flex flex-wrap gap-1.5">
        {primary.map((m) => (
          <Badge key={m.muscle_key} tone="accent">{muscleNames.get(m.muscle_key) ?? m.muscle_key}</Badge>
        ))}
        {secondary.map((m) => (
          <Badge key={m.muscle_key}>{muscleNames.get(m.muscle_key) ?? m.muscle_key}</Badge>
        ))}
      </div>
      <p className="mt-2 text-sm text-muted">
        {e.mechanic === 'compound' ? 'Compuesto' : 'Aislamiento'} · {e.equipment.map((k) => equipNames.get(k) ?? k).join(', ') || 'Peso corporal'}
        {e.is_unilateral ? ' · Unilateral' : ''}
      </p>

      {e.instructions.length > 0 && (
        <>
          <SectionTitle>Ejecución</SectionTitle>
          <Card>
            <ol className="list-decimal space-y-2 pl-5 text-sm">
              {e.instructions.map((s, i) => (
                <li key={i}>{s}</li>
              ))}
            </ol>
          </Card>
        </>
      )}
      {e.cues.length > 0 && (
        <>
          <SectionTitle>Claves técnicas</SectionTitle>
          <Card className="space-y-2">
            {e.cues.map((c, i) => (
              <p key={i} className="flex gap-2 text-sm">
                <Icon name="check" size={18} className="shrink-0 text-success" /> {c}
              </p>
            ))}
          </Card>
        </>
      )}
      {e.common_mistakes.length > 0 && (
        <>
          <SectionTitle>Errores comunes</SectionTitle>
          <Card className="space-y-2">
            {e.common_mistakes.map((c, i) => (
              <p key={i} className="flex gap-2 text-sm">
                <Icon name="x" size={18} className="shrink-0 text-danger" /> {c}
              </p>
            ))}
          </Card>
        </>
      )}

      <SectionTitle>Tu progreso</SectionTitle>
      {data.length >= 2 ? (
        <Card>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={data} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                <CartesianGrid stroke={chart.grid} vertical={false} />
                <XAxis dataKey="date" {...axisProps} minTickGap={24} />
                <YAxis {...axisProps} domain={['auto', 'auto']} unit=" kg" width={64} />
                <Tooltip {...tooltipProps} formatter={(v) => fmtKg(Number(v))} />
                <Legend wrapperStyle={{ color: chart.tick, fontSize: 12 }} />
                <Line type="monotone" dataKey="top" name="Peso máximo" stroke={chart.series[0]} strokeWidth={2} dot={{ r: 4 }} />
                <Line type="monotone" dataKey="e1rm" name="1RM estimado" stroke={chart.series[1]} strokeWidth={2} dot={{ r: 4 }} connectNulls />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </Card>
      ) : (
        <p className="px-1 text-sm text-muted">{data.length === 1 ? 'Una sesión registrada. La gráfica aparece desde la segunda.' : 'Aún no has registrado este ejercicio.'}</p>
      )}

      {prs.data && prs.data.length > 0 && (
        <>
          <SectionTitle>Récords</SectionTitle>
          <Card className="space-y-2">
            {prs.data.slice(0, 8).map((p) => (
              <div key={p.id} className="flex items-center justify-between gap-2 text-sm">
                <span>
                  {RECORD_LABELS[p.record_type]} <span className="text-muted">· {formatDay(p.achieved_at.slice(0, 10))}</span>
                </span>
                <span className="tabular font-bold">
                  {p.record_type === 'max_set_volume' ? fmtVolume(p.value) : fmtKg(p.value)}
                  {p.weight_kg !== null && p.reps !== null && p.record_type !== 'max_weight' ? <span className="font-normal text-muted"> ({p.weight_kg}×{p.reps})</span> : null}
                </span>
              </div>
            ))}
          </Card>
        </>
      )}

      <SectionTitle>Mi nota</SectionTitle>
      <TextArea rows={3} value={noteText} onChange={(ev) => setNoteText(ev.target.value)} placeholder="Ajuste del asiento, agarre, molestias…" />
      <Button variant="secondary" className="mt-2" loading={saveNote.isPending} onClick={() => saveNote.mutate()} disabled={noteText === (note.data?.note ?? '')}>
        Guardar nota
      </Button>
    </Page>
  );
}
