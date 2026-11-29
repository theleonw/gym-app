import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import { qk, useExerciseMap, useRoutine } from '@/data/queries';
import { routinesRepo } from '@/data/repositories/routines.repo';
import type { ExerciseFull, RoutineDayFull, RoutineExercise, RoutineFull } from '@/data/types';
import { ExercisePicker } from '@/features/exercises/ExercisePicker';
import { ExerciseThumb } from '@/features/exercises/ExerciseThumb';
import { useStartWorkout } from '@/features/workout/useStartWorkout';
import { WEEKDAY_NAMES } from '@/shared/lib/dates';
import { Badge, Button, Card, ErrorState, Icon, IconButton, Input, NumberStepper, Page, Select, Sheet, Skeleton, TextArea, useConfirm, useToast } from '@/shared/ui';

export function RoutineEditorPage() {
  const { id = '' } = useParams();
  const routine = useRoutine(id);
  const qc = useQueryClient();
  const toast = useToast();
  const navigate = useNavigate();
  const [nameOpen, setNameOpen] = useState(false);

  const refresh = () => {
    void qc.invalidateQueries({ queryKey: qk.routine(id) });
    void qc.invalidateQueries({ queryKey: qk.activeRoutine });
    void qc.invalidateQueries({ queryKey: qk.routines });
  };
  const run = useMutation({
    mutationFn: (fn: () => Promise<unknown>) => fn(),
    onSuccess: refresh,
    onError: (e) => {
      toast.error(e);
      refresh();
    },
  });

  if (routine.isPending) return <Page back title=" "><Skeleton className="h-40" /></Page>;
  if (routine.isError) return <Page back title="Rutina"><ErrorState error={routine.error} onRetry={() => void routine.refetch()} /></Page>;
  const r = routine.data;

  return (
    <Page
      back="/routines"
      title={r.name}
      subtitle={`${r.days.length} días · ${r.days.reduce((a, d) => a + d.exercises.length, 0)} ejercicios`}
      actions={
        <IconButton label="Renombrar" onClick={() => setNameOpen(true)}>
          <Icon name="edit" />
        </IconButton>
      }
    >
      <div className="flex gap-2">
        {r.is_active ? (
          <Badge tone="accent" className="h-9 px-3">Rutina activa</Badge>
        ) : (
          !r.is_template && (
            <Button size="sm" onClick={() => run.mutate(() => routinesRepo.activate(r.id))} icon={<Icon name="check" size={18} />}>
              Activar
            </Button>
          )
        )}
        <Button size="sm" variant="secondary" icon={<Icon name="sparkles" size={18} />} onClick={() => navigate(`/routines/generate?adapt=${r.id}`)}>
          Adaptar con IA
        </Button>
      </div>
      {r.description && <p className="mt-3 text-sm text-muted">{r.description}</p>}

      <div className="mt-4 space-y-3">
        {r.days.map((d, i) => (
          <DayCard key={d.id} routine={r} day={d} index={i} run={(fn) => run.mutate(fn)} />
        ))}
      </div>
      <Button
        variant="outline"
        block
        className="mt-4"
        icon={<Icon name="plus" />}
        disabled={r.days.length >= 7}
        onClick={() => run.mutate(() => routinesRepo.addDay(r.id, `Día ${r.days.length + 1}`, r.days.length))}
      >
        Agregar día
      </Button>
      <RenameSheet open={nameOpen} onClose={() => setNameOpen(false)} routine={r} onSave={(name, description) => run.mutate(() => routinesRepo.update(r.id, { name, description }))} />
    </Page>
  );
}

function DayCard({ routine, day, index, run }: { routine: RoutineFull; day: RoutineDayFull; index: number; run: (fn: () => Promise<unknown>) => void }) {
  const map = useExerciseMap();
  const confirm = useConfirm();
  const { start, starting, ready } = useStartWorkout();
  const [open, setOpen] = useState(index === 0);
  const [picker, setPicker] = useState<{ mode: 'add' } | { mode: 'swap'; ex: RoutineExercise } | null>(null);
  const [edit, setEdit] = useState<RoutineExercise | null>(null);
  const [dayEdit, setDayEdit] = useState(false);
  const days = routine.days;

  const moveDay = (dir: -1 | 1) => {
    const ids = days.map((d) => d.id);
    const j = index + dir;
    if (j < 0 || j >= ids.length) return;
    [ids[index], ids[j]] = [ids[j]!, ids[index]!];
    run(() => routinesRepo.reorderDays(routine.id, ids));
  };
  const moveEx = (k: number, dir: -1 | 1) => {
    const ids = day.exercises.map((e) => e.id);
    const j = k + dir;
    if (j < 0 || j >= ids.length) return;
    [ids[k], ids[j]] = [ids[j]!, ids[k]!];
    run(() => routinesRepo.reorderExercises(day.id, ids));
  };
  const onPick = (e: ExerciseFull) => {
    if (picker?.mode === 'swap') run(() => routinesRepo.updateExercise(picker.ex.id, { exercise_id: e.id }));
    else
      run(() =>
        routinesRepo.addExercise(day.id, e.id, day.exercises.length, {
          rep_min: e.mechanic === 'compound' ? 6 : 10,
          rep_max: e.mechanic === 'compound' ? 10 : 15,
          rest_seconds: e.default_rest_seconds ?? (e.mechanic === 'compound' ? 150 : 90),
        }),
      );
    setPicker(null);
  };

  return (
    <Card className="p-0">
      <div className="flex items-center gap-1 p-3">
        <button type="button" className="min-w-0 flex-1 text-left" onClick={() => setOpen(!open)}>
          <p className="truncate text-lg font-bold">{day.name}</p>
          <p className="truncate text-xs text-muted">
            {day.weekday ? `${WEEKDAY_NAMES[day.weekday - 1]} · ` : ''}
            {day.exercises.length} ejercicios · {day.exercises.reduce((a, e) => a + e.target_sets, 0)} series
            {day.focus ? ` · ${day.focus}` : ''}
          </p>
        </button>
        <IconButton label="Editar día" onClick={() => setDayEdit(true)}>
          <Icon name="settings" size={20} />
        </IconButton>
        <IconButton label={open ? 'Contraer' : 'Expandir'} onClick={() => setOpen(!open)}>
          <Icon name={open ? 'chevronUp' : 'chevronDown'} />
        </IconButton>
      </div>
      {open && (
        <div className="border-t border-border/60 px-3 pb-3">
          {day.exercises.map((re, k) => {
            const e = map.get(re.exercise_id);
            return (
              <div key={re.id} className="flex items-center gap-2 border-b border-border/40 py-2 last:border-0">
                <ExerciseThumb src={e?.thumbnail_url ?? e?.media_image_url} className="h-10 w-10" />
                <button type="button" className="min-w-0 flex-1 text-left" onClick={() => setEdit(re)}>
                  <p className="truncate font-semibold">{e?.name_es ?? 'Ejercicio'}</p>
                  <p className="tabular text-xs text-muted">
                    {re.warmup_sets > 0 ? `${re.warmup_sets}C + ` : ''}
                    {re.target_sets}×{re.rep_min}-{re.rep_max}
                    {re.target_rir !== null ? ` · RIR ${re.target_rir}` : ''} · {re.rest_seconds}s
                  </p>
                </button>
                <div className="flex flex-col">
                  <button type="button" aria-label="Subir" className="p-1 text-muted disabled:opacity-30" disabled={k === 0} onClick={() => moveEx(k, -1)}>
                    <Icon name="chevronUp" size={18} />
                  </button>
                  <button type="button" aria-label="Bajar" className="p-1 text-muted disabled:opacity-30" disabled={k === day.exercises.length - 1} onClick={() => moveEx(k, 1)}>
                    <Icon name="chevronDown" size={18} />
                  </button>
                </div>
              </div>
            );
          })}
          <div className="mt-2 flex gap-2">
            <Button variant="secondary" size="sm" icon={<Icon name="plus" size={18} />} onClick={() => setPicker({ mode: 'add' })}>
              Ejercicio
            </Button>
            <Button size="sm" className="ml-auto" disabled={!ready || day.exercises.length === 0} loading={starting} icon={<Icon name="play" size={18} />} onClick={() => void start({ routine, day })}>
              Entrenar este día
            </Button>
          </div>
        </div>
      )}

      <ExercisePicker open={picker !== null} onClose={() => setPicker(null)} onPick={onPick} title={picker?.mode === 'swap' ? 'Cambiar por…' : 'Agregar ejercicio'} />
      <ExerciseEditSheet
        ex={edit}
        name={edit ? (map.get(edit.exercise_id)?.name_es ?? '') : ''}
        onClose={() => setEdit(null)}
        onSave={(patch) => {
          if (edit) run(() => routinesRepo.updateExercise(edit.id, patch));
          setEdit(null);
        }}
        onSwap={() => {
          if (edit) setPicker({ mode: 'swap', ex: edit });
          setEdit(null);
        }}
        onDelete={() => {
          if (edit) run(() => routinesRepo.deleteExercise(edit, day.exercises));
          setEdit(null);
        }}
      />
      <DayEditSheet
        open={dayEdit}
        day={day}
        onClose={() => setDayEdit(false)}
        canUp={index > 0}
        canDown={index < days.length - 1}
        onMove={(dir) => {
          moveDay(dir);
          setDayEdit(false);
        }}
        onSave={(patch) => {
          run(() => routinesRepo.updateDay(day.id, patch));
          setDayEdit(false);
        }}
        onDuplicate={() => {
          run(() => routinesRepo.duplicateDay(day.id));
          setDayEdit(false);
        }}
        onDelete={async () => {
          setDayEdit(false);
          if (await confirm({ title: `¿Eliminar ${day.name}?`, message: 'Se eliminan sus ejercicios de la rutina. El historial no se toca.', confirmLabel: 'Eliminar', danger: true }))
            run(() => routinesRepo.deleteDay(day, days));
        }}
      />
    </Card>
  );
}

function ExerciseEditSheet({ ex, name, onClose, onSave, onSwap, onDelete }: { ex: RoutineExercise | null; name: string; onClose: () => void; onSave: (p: Partial<RoutineExercise>) => void; onSwap: () => void; onDelete: () => void }) {
  const [v, setV] = useState<RoutineExercise | null>(ex);
  useEffect(() => setV(ex), [ex]);
  if (!v) return null;
  const set = (patch: Partial<RoutineExercise>) => setV({ ...v, ...patch });
  return (
    <Sheet
      open={ex !== null}
      onClose={onClose}
      title={name}
      footer={
        <Button
          size="lg"
          block
          disabled={v.rep_min > v.rep_max}
          onClick={() => onSave({ target_sets: v.target_sets, warmup_sets: v.warmup_sets, rep_min: v.rep_min, rep_max: v.rep_max, target_rir: v.target_rir, rest_seconds: v.rest_seconds, notes: v.notes?.trim() || null, tempo: v.tempo })}
        >
          Guardar
        </Button>
      }
    >
      <div className="grid grid-cols-2 gap-3">
        <NumberStepper label="Series efectivas" value={v.target_sets} onChange={(n) => set({ target_sets: n })} min={1} max={12} size="md" />
        <NumberStepper label="Calentamiento" value={v.warmup_sets} onChange={(n) => set({ warmup_sets: n })} min={0} max={6} size="md" />
        <NumberStepper label="Reps mín." value={v.rep_min} onChange={(n) => set({ rep_min: n })} min={1} max={100} size="md" />
        <NumberStepper label="Reps máx." value={v.rep_max} onChange={(n) => set({ rep_max: n })} min={1} max={100} size="md" />
        <NumberStepper label="RIR objetivo" value={v.target_rir} onChange={(n) => set({ target_rir: n })} min={0} max={5} step={0.5} decimals={1} size="md" />
        <NumberStepper label="Descanso (s)" value={v.rest_seconds} onChange={(n) => set({ rest_seconds: n })} min={10} max={900} step={15} size="md" />
      </div>
      {v.rep_min > v.rep_max && <p className="mt-2 text-sm text-danger">Las reps mínimas no pueden superar las máximas.</p>}
      <Input className="mt-3" label="Tempo (opcional, ej. 3010)" value={v.tempo ?? ''} maxLength={4} onChange={(e) => set({ tempo: /^[0-9X]{4}$/.test(e.target.value.toUpperCase()) ? e.target.value.toUpperCase() : e.target.value ? v.tempo : null })} />
      <TextArea className="mt-3" label="Notas" rows={2} value={v.notes ?? ''} onChange={(e) => set({ notes: e.target.value })} />
      <div className="mt-4 grid grid-cols-2 gap-2">
        <Button variant="secondary" icon={<Icon name="swap" size={20} />} onClick={onSwap}>
          Cambiar
        </Button>
        <Button variant="danger" icon={<Icon name="trash" size={20} />} onClick={onDelete}>
          Quitar
        </Button>
      </div>
    </Sheet>
  );
}

function DayEditSheet({ open, day, onClose, onSave, onDuplicate, onDelete, onMove, canUp, canDown }: { open: boolean; day: RoutineDayFull; onClose: () => void; onSave: (p: Partial<RoutineDayFull>) => void; onDuplicate: () => void; onDelete: () => void; onMove: (d: -1 | 1) => void; canUp: boolean; canDown: boolean }) {
  const [name, setName] = useState(day.name);
  const [focus, setFocus] = useState(day.focus ?? '');
  const [weekday, setWeekday] = useState<number | null>(day.weekday);
  useEffect(() => {
    if (open) {
      setName(day.name);
      setFocus(day.focus ?? '');
      setWeekday(day.weekday);
    }
  }, [open, day]);
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Editar día"
      footer={
        <Button size="lg" block disabled={!name.trim()} onClick={() => onSave({ name: name.trim(), focus: focus.trim() || null, weekday })}>
          Guardar
        </Button>
      }
    >
      <div className="space-y-3">
        <Input label="Nombre" value={name} onChange={(e) => setName(e.target.value)} />
        <Input label="Enfoque" value={focus} onChange={(e) => setFocus(e.target.value)} placeholder="Ej. Pecho y hombro, énfasis en pecho superior" />
        <Select label="Día de la semana" value={weekday ?? ''} onChange={(e) => setWeekday(e.target.value ? Number(e.target.value) : null)}>
          <option value="">Sin asignar (rota en orden)</option>
          {WEEKDAY_NAMES.map((n, i) => (
            <option key={n} value={i + 1}>
              {n}
            </option>
          ))}
        </Select>
        <div className="grid grid-cols-2 gap-2">
          <Button variant="secondary" disabled={!canUp} icon={<Icon name="arrowUp" size={18} />} onClick={() => onMove(-1)}>
            Subir
          </Button>
          <Button variant="secondary" disabled={!canDown} icon={<Icon name="arrowDown" size={18} />} onClick={() => onMove(1)}>
            Bajar
          </Button>
          <Button variant="secondary" icon={<Icon name="copy" size={18} />} onClick={onDuplicate}>
            Duplicar
          </Button>
          <Button variant="danger" icon={<Icon name="trash" size={18} />} onClick={onDelete}>
            Eliminar
          </Button>
        </div>
      </div>
    </Sheet>
  );
}

function RenameSheet({ open, onClose, routine, onSave }: { open: boolean; onClose: () => void; routine: RoutineFull; onSave: (name: string, description: string | null) => void }) {
  const [name, setName] = useState(routine.name);
  const [desc, setDesc] = useState(routine.description ?? '');
  useEffect(() => {
    if (open) {
      setName(routine.name);
      setDesc(routine.description ?? '');
    }
  }, [open, routine]);
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Rutina"
      footer={
        <Button
          size="lg"
          block
          disabled={!name.trim()}
          onClick={() => {
            onSave(name.trim(), desc.trim() || null);
            onClose();
          }}
        >
          Guardar
        </Button>
      }
    >
      <Input label="Nombre" value={name} onChange={(e) => setName(e.target.value)} />
      <TextArea className="mt-3" label="Descripción" rows={3} value={desc} onChange={(e) => setDesc(e.target.value)} />
    </Sheet>
  );
}
