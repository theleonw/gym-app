import { useMutation, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useCatalog, useExerciseMap, useFeature, useProfile } from '@/data/queries';
import { catalogRepo } from '@/data/repositories/catalog.repo';
import { aiService } from '@/data/services/ai.service';
import type { ExerciseFull } from '@/data/types';
import { ExercisePicker } from '@/features/exercises/ExercisePicker';
import { ExerciseRow } from '@/features/exercises/ExerciseRow';
import { Badge, Button, ChipGroup, Icon, Sheet, Spinner, useToast } from '@/shared/ui';

const REASONS = [
  { value: 'Máquina ocupada', label: 'Ocupado' },
  { value: 'No tengo ese equipo', label: 'Sin equipo' },
  { value: 'Me molesta / duele', label: 'Molestia' },
  { value: 'Quiero variar', label: 'Variar' },
] as const;

export function SwapSheet({ open, onClose, exerciseId, exerciseName, sessionId, onPick }: { open: boolean; onClose: () => void; exerciseId: string; exerciseName: string; sessionId: string; onPick: (e: ExerciseFull) => void }) {
  const catalog = useCatalog();
  const profile = useProfile();
  const map = useExerciseMap();
  const toast = useToast();
  const ai = useFeature('ai_exercise_swap');
  const [reason, setReason] = useState<string>(REASONS[0].value);
  const [library, setLibrary] = useState(false);
  const avoid = (profile.data?.injuries ?? []).filter((i) => i.is_active).flatMap((i) => i.avoid_patterns);
  const alts = useQuery({
    queryKey: ['alternatives', exerciseId],
    enabled: open && !!catalog.data,
    queryFn: () => catalogRepo.suggestAlternatives(exerciseId, { catalog: catalog.data!, myEquipment: profile.data?.equipment ?? [], avoidPatterns: avoid }),
  });
  const aiSwap = useMutation({
    mutationFn: () => aiService.swapExercise({ workout_exercise_name: exerciseName, exercise_id: exerciseId, reason, session_id: sessionId }),
    onError: (e) => toast.error(e),
  });
  const pick = (e: ExerciseFull | undefined) => {
    if (!e) return;
    onPick(e);
    aiSwap.reset();
  };

  return (
    <>
      <Sheet open={open && !library} onClose={onClose} title={`Cambiar ${exerciseName}`} full>
        <ChipGroup options={REASONS} value={reason} onChange={(v) => setReason(v as string)} />

        {aiSwap.data ? (
          <div className="mt-4 space-y-2">
            <p className="flex items-center gap-2 text-sm font-semibold text-accent">
              <Icon name="sparkles" size={18} /> Sugerencias de la IA
            </p>
            {aiSwap.data.options.map((o) => {
              const e = map.get(o.exercise_id);
              if (!e) return null;
              return (
                <button key={o.exercise_id} type="button" onClick={() => pick(e)} className="block w-full rounded-2xl bg-surface-2 p-3 text-left active:bg-border">
                  <p className="font-semibold">{e.name_es}</p>
                  <p className="mt-1 text-sm text-muted">{o.reason}</p>
                  {o.suggested_weight_note && <p className="mt-1 text-xs text-accent">{o.suggested_weight_note}</p>}
                </button>
              );
            })}
          </div>
        ) : (
          <Button
            variant="outline"
            block
            className="mt-4"
            disabled={!ai.allowed}
            loading={aiSwap.isPending}
            icon={<Icon name="sparkles" size={20} />}
            onClick={() => aiSwap.mutate()}
          >
            {ai.allowed ? `Pedir a la IA${ai.remaining !== null ? ` (${ai.remaining} restantes)` : ''}` : 'IA: límite del plan alcanzado'}
          </Button>
        )}

        <p className="mb-1 mt-5 text-sm font-semibold uppercase tracking-wider text-muted">Alternativas rápidas</p>
        {alts.isPending ? (
          <div className="flex justify-center py-6">
            <Spinner />
          </div>
        ) : (
          <div className="divide-y divide-border/50">
            {(alts.data ?? []).slice(0, 10).map((a) => {
              const e = map.get(a.exercise_id);
              if (!e) return null;
              return (
                <ExerciseRow
                  key={a.exercise_id}
                  e={e}
                  onClick={() => pick(e)}
                  right={
                    <div className="flex flex-col items-end gap-1">
                      {a.same_pattern && <Badge tone="accent">Mismo patrón</Badge>}
                      {!a.equipment_available && <Badge tone="warning">Otro equipo</Badge>}
                    </div>
                  }
                />
              );
            })}
            {alts.data?.length === 0 && <p className="py-4 text-sm text-muted">No hay alternativas claras. Busca en la biblioteca.</p>}
          </div>
        )}
        <Button variant="secondary" block className="mt-4" icon={<Icon name="search" size={20} />} onClick={() => setLibrary(true)}>
          Buscar en la biblioteca
        </Button>
      </Sheet>
      <ExercisePicker
        open={open && library}
        title="Cambiar por…"
        onClose={() => setLibrary(false)}
        onPick={(e) => {
          setLibrary(false);
          pick(e);
        }}
      />
    </>
  );
}
