import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { qk, useActiveRoutine, useExerciseMap, useMuscleNames, useProfile } from '@/data/queries';
import type { SetType, UserSettings, WorkoutSet } from '@/data/types';
import { sessionTotals } from '@/domain/metrics/metrics';
import { defaultIncrement, suggestProgression } from '@/domain/progression/progression';
import { formatDuration } from '@/domain/timer/rest-timer';
import { ExercisePicker } from '@/features/exercises/ExercisePicker';
import { ExerciseThumb } from '@/features/exercises/ExerciseThumb';
import { haptics } from '@/native/haptics';
import { allowScreenOff, keepScreenOn } from '@/native/keep-awake';
import { formatDay } from '@/shared/lib/dates';
import { fmtVolume } from '@/shared/lib/format';
import { RECORD_LABELS, SET_TYPE_LABELS } from '@/shared/lib/labels';
import { useNow } from '@/shared/lib/useNow';
import { Badge, Button, Card, ChipGroup, cn, EmptyState, FullScreenLoader, Icon, IconButton, Page, Sheet, TextArea, useConfirm, useToast } from '@/shared/ui';
import { Burst } from '@/shared/motion';
import { RestTimerBar } from './RestTimerBar';
import { SetRow } from './SetRow';
import { useWorkout } from './store';
import { SwapSheet } from './SwapSheet';
import { useStartWorkout } from './useStartWorkout';

export function WorkoutPage() {
  const workout = useWorkout((s) => s.workout);
  const profile = useProfile();
  if (!profile.data) return <FullScreenLoader />;
  if (!workout) return <StartPanel />;
  return <Player settings={profile.data.settings} />;
}

function StartPanel() {
  const routine = useActiveRoutine();
  const { start, starting, ready } = useStartWorkout();
  const [picker, setPicker] = useState(false);
  return (
    <Page title="Entrenar">
      {routine.data ? (
        <div className="space-y-2">
          <p className="px-1 text-sm text-muted">{routine.data.name}</p>
          {routine.data.days.map((d) => (
            <Card key={d.id} className="flex items-center gap-3">
              <div className="min-w-0 flex-1">
                <p className="truncate text-lg font-bold">{d.name}</p>
                <p className="truncate text-xs text-muted">
                  {d.exercises.length} ejercicios{d.estimated_minutes ? ` · ~${d.estimated_minutes} min` : ''}
                </p>
              </div>
              <Button disabled={!ready || d.exercises.length === 0} loading={starting} onClick={() => void start({ routine: routine.data!, day: d })} icon={<Icon name="play" size={20} />}>
                Empezar
              </Button>
            </Card>
          ))}
        </div>
      ) : (
        <EmptyState
          icon="dumbbell"
          title="Sin rutina activa"
          message="Genera una rutina o entrena libre agregando ejercicios sobre la marcha."
          action={
            <Link to="/routines/generate">
              <Button icon={<Icon name="sparkles" />}>Generar con IA</Button>
            </Link>
          }
        />
      )}
      <Button variant="outline" size="lg" block className="mt-4" disabled={!ready} onClick={() => setPicker(true)} icon={<Icon name="plus" />}>
        Entreno libre
      </Button>
      <ExercisePicker
        open={picker}
        title="Primer ejercicio"
        onClose={() => setPicker(false)}
        onPick={(e) => {
          setPicker(false);
          void start({ exercises: [e], name: 'Entreno libre' });
        }}
      />
    </Page>
  );
}

function Player({ settings }: { settings: UserSettings }) {
  const w = useWorkout((s) => s.workout)!;
  const store = useWorkout.getState();
  const map = useExerciseMap();
  const muscleNames = useMuscleNames();
  const toast = useToast();
  const now = useNow(1000);
  const [swap, setSwap] = useState(false);
  const [adding, setAdding] = useState(false);
  const [finishing, setFinishing] = useState(false);
  const [setMenu, setSetMenu] = useState<WorkoutSet | null>(null);
  const [exMenu, setExMenu] = useState(false);
  const [showMedia, setShowMedia] = useState(false);
  const [burst, setBurst] = useState(0);

  useEffect(() => {
    if (!settings.keep_screen_awake) return undefined;
    void keepScreenOn();
    return () => void allowScreenOff();
  }, [settings.keep_screen_awake]);

  const idx = Math.min(w.currentIndex, Math.max(0, w.exercises.length - 1));
  const ex = w.exercises[idx];
  const allSets = w.exercises.flatMap((e) => e.sets);
  const totals = sessionTotals(allSets);
  const pausedNow = w.pausedAt ? Math.round((now - w.pausedAt) / 1000) : 0;
  const elapsed = Math.max(0, Math.round((now - Date.parse(w.session.started_at)) / 1000) - w.session.paused_seconds - pausedNow);

  const suggestion = useMemo(
    () => (ex ? suggestProgression(ex.last, ex.rx, { increment_kg: defaultIncrement(ex.info.equipment, settings.weight_increment_kg) }) : null),
    [ex, settings.weight_increment_kg],
  );
  const lastWorking = ex?.last.filter((s) => s.set_type !== 'warmup') ?? [];
  const lastWarm = ex?.last.filter((s) => s.set_type === 'warmup') ?? [];
  const full = ex ? map.get(ex.info.id) : undefined;

  const onToggle = (s: WorkoutSet) => {
    const r = store.toggleSet(idx, s.id, settings);
    if (!r) {
      if (!s.is_completed) toast.show('Anota las repeticiones antes de completar la serie.');
      return;
    }
    if (!s.is_completed) {
      void haptics.setCompleted();
      if (r.prs.length) setBurst((b) => b + 1);
      if (r.prs.length) toast.success(`🏆 ¡Récord! ${r.prs.map((k) => RECORD_LABELS[k as keyof typeof RECORD_LABELS]).join(' · ')}`);
    }
  };

  let workingNumber = 0;
  let warmNumber = 0;

  return (
    <div className="mx-auto min-h-dvh max-w-xl pb-44">
      <Burst fire={burst} />
      <header className="safe-top glass sticky top-0 z-20 border-b border-white/5 px-3 pb-2">
        <div className="flex items-center gap-2 pt-2">
          <Link to="/" aria-label="Salir del player (el entreno sigue)" className="flex h-11 w-11 items-center justify-center rounded-full active:bg-surface-2">
            <Icon name="chevronDown" />
          </Link>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm text-muted">{w.session.name}</p>
            <p className={cn('tabular text-2xl font-black', w.pausedAt !== null && 'text-warning')}>{formatDuration(elapsed)}</p>
          </div>
          <IconButton label={w.pausedAt ? 'Reanudar entreno' : 'Pausar entreno'} onClick={store.togglePause}>
            <Icon name={w.pausedAt ? 'play' : 'pause'} />
          </IconButton>
          <Button size="sm" onClick={() => setFinishing(true)}>
            Terminar
          </Button>
        </div>
        <div className="mt-1 flex gap-3 text-xs text-muted">
          <span>
            <b className="tabular text-text">{totals.workingSets}</b>/{allSets.filter((s) => s.set_type !== 'warmup').length} series
          </span>
          <span>
            <b className="tabular text-text">{fmtVolume(totals.volumeKg)}</b> volumen
          </span>
          {w.livePRs.length > 0 && (
            <span className="text-warning">
              <b>{w.livePRs.length}</b> récords
            </span>
          )}
        </div>
        <div className="-mx-3 mt-2 flex gap-1.5 overflow-x-auto px-3 pb-1">
          {w.exercises.map((e, i) => {
            const done = e.sets.length > 0 && e.sets.every((s) => s.is_completed);
            return (
              <button
                key={e.we.id}
                type="button"
                onClick={() => store.setCurrent(i)}
                className={cn('flex h-9 shrink-0 items-center gap-1 rounded-full px-3 text-sm font-semibold', i === idx ? 'bg-accent text-black' : done ? 'bg-success/15 text-success' : 'bg-surface-2 text-muted')}
              >
                {done && <Icon name="check" size={14} />}
                {i + 1}. {e.info.name_es.split(' ').slice(0, 2).join(' ')}
              </button>
            );
          })}
          <button type="button" onClick={() => setAdding(true)} className="flex h-9 shrink-0 items-center rounded-full bg-surface-2 px-3 text-sm text-accent">
            <Icon name="plus" size={16} />
          </button>
        </div>
      </header>

      {!ex ? (
        <div className="px-4 pt-8">
          <EmptyState icon="dumbbell" title="Sin ejercicios" action={<Button onClick={() => setAdding(true)}>Agregar ejercicio</Button>} />
        </div>
      ) : (
        <div className="px-3 pt-3">
          <div className="flex items-start gap-3">
            <button type="button" onClick={() => setShowMedia(!showMedia)} aria-label="Ver demostración">
              <ExerciseThumb src={ex.info.thumbnail_url ?? ex.info.media_image_url} className="h-16 w-16" />
            </button>
            <div className="min-w-0 flex-1">
              <h2 className="text-2xl font-black leading-tight">{ex.info.name_es}</h2>
              <p className="truncate text-sm text-muted">{ex.info.primary_muscles.map((m) => muscleNames.get(m) ?? m).join(', ')}</p>
              <p className="tabular mt-0.5 text-sm">
                {ex.rx.target_sets}×{ex.rx.rep_min}-{ex.rx.rep_max}
                {ex.rx.target_rir !== null ? ` · RIR ${ex.rx.target_rir}` : ''} · {formatDuration(ex.we.rest_seconds ?? ex.rx.rest_seconds)} descanso
              </p>
            </div>
            <IconButton label="Opciones del ejercicio" onClick={() => setExMenu(true)}>
              <Icon name="menu" />
            </IconButton>
          </div>

          {showMedia && (ex.info.media_gif_url || ex.info.media_image_url) && (
            <img src={ex.info.media_gif_url ?? ex.info.media_image_url ?? ''} alt="" className="mt-3 max-h-60 w-full rounded-2xl bg-white object-contain" />
          )}
          {showMedia && ex.info.cues.length > 0 && (
            <ul className="mt-2 space-y-1 text-sm">
              {ex.info.cues.slice(0, 4).map((c, i) => (
                <li key={i} className="flex gap-2">
                  <Icon name="check" size={16} className="mt-0.5 shrink-0 text-success" />
                  {c}
                </li>
              ))}
            </ul>
          )}

          {suggestion && (
            <div className={cn('mt-3 rounded-2xl p-3 text-sm', suggestion.action === 'increase_load' ? 'bg-accent/10 text-accent' : suggestion.action === 'reduce_load' ? 'bg-warning/10 text-warning' : 'bg-surface text-text')}>
              <p className="font-semibold">{suggestion.message}</p>
              {ex.last[0] && (
                <p className="mt-1 text-xs text-muted">
                  Última vez ({formatDay(ex.last[0].performed_on)}): {lastWorking.map((s) => `${s.weight_kg}×${s.reps}`).join(', ')}
                </p>
              )}
            </div>
          )}
          {(ex.rx.notes || ex.we.notes) && <p className="mt-2 rounded-2xl bg-surface px-3 py-2 text-sm text-muted">{ex.we.notes ?? ex.rx.notes}</p>}

          <div className="mt-3 grid grid-cols-[2.25rem_3.75rem_1fr_1fr_3rem_3.25rem] gap-1.5 px-1 text-center text-[11px] font-semibold uppercase text-muted">
            <span>Serie</span>
            <span>Anterior</span>
            <span>kg</span>
            <span>Reps</span>
            <span>RIR</span>
            <span />
          </div>
          <div className="mt-1 space-y-1">
            {ex.sets.map((s) => {
              const isWarm = s.set_type === 'warmup';
              const n = isWarm ? null : ++workingNumber;
              const prev = isWarm ? lastWarm[warmNumber++] : lastWorking[(n ?? 1) - 1];
              return (
                <SetRow key={s.id} set={s} number={n} last={prev} onChange={(p) => store.updateSet(idx, s.id, p)} onToggle={() => onToggle(s)} onMenu={() => setSetMenu(s)} />
              );
            })}
          </div>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <Button variant="secondary" icon={<Icon name="plus" size={20} />} onClick={() => store.addSet(idx)}>
              Serie
            </Button>
            <Button variant="secondary" icon={<Icon name="swap" size={20} />} onClick={() => setSwap(true)}>
              Cambiar
            </Button>
          </div>
          <div className="mt-2 grid grid-cols-2 gap-2">
            <Button variant="ghost" disabled={idx === 0} onClick={() => store.setCurrent(idx - 1)} icon={<Icon name="chevronLeft" size={20} />}>
              Anterior
            </Button>
            {idx < w.exercises.length - 1 ? (
              <Button variant="ghost" onClick={() => store.setCurrent(idx + 1)}>
                Siguiente <Icon name="chevronRight" size={20} />
              </Button>
            ) : (
              <Button variant="ghost" onClick={() => setAdding(true)} icon={<Icon name="plus" size={20} />}>
                Ejercicio
              </Button>
            )}
          </div>
          {!settings.auto_start_rest_timer && (
            <Button variant="outline" block className="mt-2" icon={<Icon name="timer" size={20} />} onClick={() => store.startRest(ex.we.rest_seconds ?? ex.rx.rest_seconds, ex.info.name_es, settings.timer_sound_enabled)}>
              Iniciar descanso
            </Button>
          )}
        </div>
      )}

      <RestTimerBar settings={settings} />

      {ex && (
        <SwapSheet
          open={swap}
          onClose={() => setSwap(false)}
          exerciseId={ex.info.id}
          exerciseName={ex.info.name_es}
          sessionId={w.session.id}
          onPick={(e) => {
            setSwap(false);
            void store.swapExercise(idx, e).then(() => toast.success(`Cambiado por ${e.name_es}`));
          }}
        />
      )}
      <ExercisePicker
        open={adding}
        onClose={() => setAdding(false)}
        onPick={(e) => {
          setAdding(false);
          void store.addExercise(e, settings);
        }}
      />
      <SetMenuSheet
        set={setMenu}
        onClose={() => setSetMenu(null)}
        onType={(t) => {
          if (setMenu) store.updateSet(idx, setMenu.id, { set_type: t });
          setSetMenu(null);
        }}
        onDelete={() => {
          if (setMenu) store.removeSet(idx, setMenu.id);
          setSetMenu(null);
        }}
      />
      {ex && (
        <ExerciseMenuSheet
          open={exMenu}
          onClose={() => setExMenu(false)}
          note={ex.we.notes ?? ''}
          detailHref={full ? `/exercises/${full.id}` : null}
          onSaveNote={(n) => store.setExerciseNote(idx, n)}
          onRest={(sec) => {
            store.startRest(sec, ex.info.name_es, settings.timer_sound_enabled);
            setExMenu(false);
          }}
          onRemove={() => {
            store.removeExercise(idx);
            setExMenu(false);
          }}
        />
      )}
      <FinishSheet open={finishing} onClose={() => setFinishing(false)} />
    </div>
  );
}

function SetMenuSheet({ set, onClose, onType, onDelete }: { set: WorkoutSet | null; onClose: () => void; onType: (t: SetType) => void; onDelete: () => void }) {
  return (
    <Sheet open={set !== null} onClose={onClose} title="Tipo de serie">
      <div className="grid grid-cols-2 gap-2">
        {(Object.keys(SET_TYPE_LABELS) as SetType[]).map((t) => (
          <Button key={t} variant={set?.set_type === t ? 'primary' : 'secondary'} onClick={() => onType(t)}>
            {SET_TYPE_LABELS[t].long}
          </Button>
        ))}
      </div>
      <Button variant="danger" block className="mt-4" icon={<Icon name="trash" size={20} />} onClick={onDelete}>
        Eliminar serie
      </Button>
    </Sheet>
  );
}

function ExerciseMenuSheet({ open, onClose, note, onSaveNote, onRemove, onRest, detailHref }: { open: boolean; onClose: () => void; note: string; onSaveNote: (n: string) => void; onRemove: () => void; onRest: (s: number) => void; detailHref: string | null }) {
  const [text, setText] = useState(note);
  const confirm = useConfirm();
  useEffect(() => {
    if (open) setText(note);
  }, [open, note]);
  return (
    <Sheet open={open} onClose={onClose} title="Ejercicio">
      <TextArea label="Nota de hoy" rows={2} value={text} onChange={(e) => setText(e.target.value)} onBlur={() => text !== note && onSaveNote(text)} placeholder="Asiento en 4, agarre neutro…" />
      <p className="mb-2 mt-4 text-sm font-medium text-muted">Descanso manual</p>
      <div className="grid grid-cols-4 gap-2">
        {[60, 90, 120, 180].map((s) => (
          <Button key={s} variant="secondary" size="sm" onClick={() => onRest(s)}>
            {formatDuration(s)}
          </Button>
        ))}
      </div>
      <div className="mt-4 grid grid-cols-2 gap-2">
        {detailHref ? (
          <Link to={detailHref}>
            <Button variant="secondary" block icon={<Icon name="info" size={20} />}>
              Técnica
            </Button>
          </Link>
        ) : (
          <span />
        )}
        <Button
          variant="danger"
          icon={<Icon name="trash" size={20} />}
          onClick={async () => {
            if (await confirm({ title: '¿Quitar este ejercicio del entreno?', message: 'Se borran sus series de hoy.', confirmLabel: 'Quitar', danger: true })) onRemove();
          }}
        >
          Quitar
        </Button>
      </div>
    </Sheet>
  );
}

function FinishSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const w = useWorkout((s) => s.workout);
  const { finish, discard } = useWorkout.getState();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const toast = useToast();
  const confirm = useConfirm();
  const [rpe, setRpe] = useState<number | null>(null);
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  if (!w) return null;
  const sets = w.exercises.flatMap((e) => e.sets);
  const pending = sets.filter((s) => !s.is_completed).length;
  const done = sets.length - pending;

  const invalidate = () => {
    for (const k of [qk.history, qk.stats, qk.activeRoutine, qk.tracking]) void qc.invalidateQueries({ queryKey: k });
  };

  async function onFinish() {
    if (done === 0) {
      toast.show('No has completado ninguna serie. Puedes descartar el entreno.');
      return;
    }
    if (pending > 0 && !(await confirm({ title: `Quedan ${pending} series sin completar`, message: 'No se guardarán. ¿Terminar igual?', confirmLabel: 'Terminar' }))) return;
    setBusy(true);
    try {
      const id = w!.session.id;
      const summary = await finish({ rpe, notes: notes || null });
      invalidate();
      navigate(`/workout/summary/${id}`, { replace: true, state: { summary } });
    } catch (e) {
      toast.error(e);
    } finally {
      setBusy(false);
    }
  }

  async function onDiscard() {
    if (!(await confirm({ title: '¿Descartar entreno?', message: 'Se marca como abandonado y no cuenta en tus estadísticas.', confirmLabel: 'Descartar', danger: true }))) return;
    await discard();
    invalidate();
    navigate('/', { replace: true });
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Terminar entreno"
      footer={
        <div className="space-y-2">
          <Button size="xl" block loading={busy} onClick={() => void onFinish()} icon={<Icon name="check" />}>
            Guardar entreno
          </Button>
          <Button variant="ghost" block onClick={() => void onDiscard()}>
            Descartar
          </Button>
        </div>
      }
    >
      <p className="text-sm text-muted">
        {done} series completadas{pending ? ` · ${pending} pendientes` : ''}
      </p>
      <p className="mb-2 mt-4 text-sm font-medium text-muted">¿Qué tan duro fue? (RPE de la sesión)</p>
      <ChipGroup options={Array.from({ length: 10 }, (_, i) => ({ value: i + 1, label: String(i + 1) }))} value={rpe} onChange={(v) => setRpe(v as number)} />
      <TextArea className="mt-4" label="Notas" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Energía, sueño, molestias…" />
      {w.livePRs.length > 0 && (
        <div className="mt-4 flex flex-wrap gap-1.5">
          {w.livePRs.map((p) => (
            <Badge key={p.exercise_id} tone="warning">
              🏆 {p.name_es}
            </Badge>
          ))}
        </div>
      )}
    </Sheet>
  );
}
