import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Link } from "react-router";
import {
  qk,
  useActiveRoutine,
  useExerciseMap,
  useProfile,
} from "@/data/queries";
import { pickTodayDay } from "@/data/repositories/routines.repo";
import { statsRepo } from "@/data/repositories/stats.repo";
import { trackingRepo } from "@/data/repositories/tracking.repo";
import { workoutsRepo } from "@/data/repositories/workouts.repo";
import { useStartWorkout } from "@/features/workout/useStartWorkout";
import { useWorkout } from "@/features/workout/store";
import {
  formatDay,
  formatLongDay,
  isoWeekday,
  localDate,
  WEEKDAY_NAMES,
} from "@/shared/lib/dates";
import { CountUp, Ring, Stagger, StaggerItem } from "@/shared/motion";
import { fmtInt, fmtKg, fmtVolume } from "@/shared/lib/format";
import { RECORD_LABELS } from "@/shared/lib/labels";
import {
  Button,
  Card,
  Icon,
  NumberStepper,
  Page,
  ProgressBar,
  SectionTitle,
  Sheet,
  Skeleton,
  Stat,
  useToast,
} from "@/shared/ui";

export function HomePage() {
  const today = localDate();
  const profile = useProfile();
  const routine = useActiveRoutine();
  const map = useExerciseMap();
  const active = useWorkout((s) => s.workout);
  const { start, starting, ready } = useStartWorkout();
  const lastDay = useQuery({
    queryKey: [...qk.history, "last-day"],
    queryFn: () => workoutsRepo.lastCompletedDayId(),
  });
  const streaks = useQuery({
    queryKey: [...qk.stats, "streaks", today],
    queryFn: () => statsRepo.streaks(today),
  });
  const week = useQuery({
    queryKey: [...qk.stats, "weekly", 1, today],
    queryFn: () => statsRepo.weeklySummary(1, today),
  });
  const prs = useQuery({
    queryKey: [...qk.history, "recent-prs"],
    queryFn: () => workoutsRepo.recentPRs(3),
  });
  const lastSession = useQuery({
    queryKey: [...qk.history, "last-session"],
    queryFn: () => workoutsRepo.history(1),
  });
  const last = lastSession.data?.[0];
  const [sheet, setSheet] = useState<"steps" | "weight" | null>(null);

  const name = profile.data?.profile.display_name?.split(" ")[0];
  const day =
    routine.data && lastDay.isSuccess
      ? pickTodayDay(routine.data, isoWeekday(), lastDay.data)
      : null;
  const s = streaks.data;
  const w = week.data?.[week.data.length - 1];

  return (
    <Page
      title={name ? `Hola, ${name}` : "Hoy"}
      subtitle={formatLongDay(today)}
    >
      <Stagger>
        <StaggerItem>
          <Card className="relative mb-3 overflow-hidden">
            <div
              aria-hidden
              className="absolute -right-16 -top-16 h-44 w-44 rounded-full bg-accent/15 blur-3xl"
            />
            <div className="relative grid grid-cols-3 gap-2 text-center">
              <div className="flex flex-col items-center gap-1.5">
                <Ring
                  value={s?.training_sessions_this_week ?? 0}
                  max={
                    s?.training_target_per_week ??
                    profile.data?.training.days_per_week ??
                    4
                  }
                  size={78}
                  stroke={8}
                >
                  <span className="tabular text-lg font-black">
                    <CountUp value={s?.training_sessions_this_week ?? 0} />
                    <span className="text-xs text-muted">
                      /
                      {s?.training_target_per_week ??
                        profile.data?.training.days_per_week ??
                        4}
                    </span>
                  </span>
                </Ring>
                <span className="text-[11px] font-semibold uppercase tracking-wide text-muted">
                  Entrenos
                </span>
              </div>
              <button
                type="button"
                onClick={() => setSheet("steps")}
                className="pressable flex flex-col items-center gap-1.5"
              >
                <Ring
                  value={s?.steps_today ?? 0}
                  max={
                    s?.steps_goal_today ??
                    profile.data?.settings.daily_steps_goal ??
                    10000
                  }
                  size={78}
                  stroke={8}
                >
                  <span className="tabular text-sm font-black">
                    <CountUp
                      value={(s?.steps_today ?? 0) / 1000}
                      decimals={1}
                    />
                    k
                  </span>
                </Ring>
                <span className="text-[11px] font-semibold uppercase tracking-wide text-muted">
                  Pasos
                </span>
              </button>
              <div className="flex flex-col items-center gap-1.5">
                <Ring
                  value={s?.training_current_weeks ?? 0}
                  max={Math.max(4, s?.training_best_weeks ?? 0)}
                  size={78}
                  stroke={8}
                >
                  <span className="tabular text-lg font-black">
                    🔥
                    <CountUp value={s?.training_current_weeks ?? 0} />
                  </span>
                </Ring>
                <span className="text-[11px] font-semibold uppercase tracking-wide text-muted">
                  Racha (sem)
                </span>
              </div>
            </div>
          </Card>
        </StaggerItem>
        <StaggerItem>
          {active ? (
            <Card className="border border-accent/40 bg-accent/10 animate-glow">
              <p className="text-sm font-semibold text-accent">
                Entreno en curso
              </p>
              <p className="mt-1 text-xl font-bold">{active.session.name}</p>
              <p className="text-sm text-muted">
                {active.exercises.reduce(
                  (a, e) => a + e.sets.filter((x) => x.is_completed).length,
                  0,
                )}{" "}
                series completadas
              </p>
              <Link to="/workout">
                <Button
                  size="lg"
                  block
                  className="mt-3"
                  icon={<Icon name="play" />}
                >
                  Continuar
                </Button>
              </Link>
            </Card>
          ) : routine.isPending ? (
            <Skeleton className="h-44" />
          ) : !routine.data ? (
            <Card>
              <p className="text-lg font-bold">Aún no tienes rutina activa</p>
              <p className="mt-1 text-sm text-muted">
                Genera una con IA según tu perfil o créala a mano.
              </p>
              <div className="mt-3 flex gap-2">
                <Link to="/routines/generate" className="flex-1">
                  <Button block icon={<Icon name="sparkles" />}>
                    Generar con IA
                  </Button>
                </Link>
                <Button
                  variant="secondary"
                  loading={starting}
                  disabled={!ready}
                  onClick={() => void start({ name: "Entreno libre" })}
                >
                  Entreno libre
                </Button>
              </div>
            </Card>
          ) : day ? (
            <Card>
              <p className="text-sm text-muted">{routine.data.name}</p>
              <p className="mt-1 text-2xl font-bold">{day.name}</p>
              {day.focus && <p className="text-sm text-muted">{day.focus}</p>}
              <ul className="mt-3 space-y-1 text-sm">
                {day.exercises.slice(0, 6).map((e) => (
                  <li key={e.id} className="flex justify-between gap-2">
                    <span className="truncate">
                      {map.get(e.exercise_id)?.name_es ?? "Ejercicio"}
                    </span>
                    <span className="tabular shrink-0 text-muted">
                      {e.target_sets}×
                      {e.rep_min === e.rep_max
                        ? e.rep_min
                        : `${e.rep_min}-${e.rep_max}`}
                    </span>
                  </li>
                ))}
                {day.exercises.length > 6 && (
                  <li className="text-muted">
                    +{day.exercises.length - 6} más
                  </li>
                )}
              </ul>
              <Button
                size="xl"
                block
                className="mt-4"
                loading={starting}
                disabled={!ready}
                icon={<Icon name="play" />}
                onClick={() => void start({ routine: routine.data!, day })}
              >
                Empezar entreno
              </Button>
              <Link
                to={`/routines/${routine.data.id}`}
                className="mt-2 block text-center text-sm text-muted"
              >
                Elegir otro día
              </Link>
            </Card>
          ) : (
            <Card>
              <p className="text-sm text-muted">{routine.data.name}</p>
              <p className="mt-1 text-xl font-bold">
                Hoy {WEEKDAY_NAMES[isoWeekday() - 1]?.toLowerCase()} es día de
                descanso
              </p>
              <p className="text-sm text-muted">
                Camina, estira y registra tus pasos. Si igual quieres entrenar,
                elige un día.
              </p>
              <Link to={`/routines/${routine.data.id}`}>
                <Button variant="secondary" block className="mt-3">
                  Elegir día
                </Button>
              </Link>
            </Card>
          )}
        </StaggerItem>
        {!active && last && (
          <StaggerItem>
            <Card className="mt-2 flex items-center gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-accent/12 text-accent">
                <Icon name="refresh" size={22} />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-xs text-muted">Repetir último entreno</p>
                <p className="truncate font-bold">{last.name}</p>
                <p className="text-[11px] text-muted">
                  {formatDay(last.local_date)}
                </p>
              </div>
              <Button
                size="sm"
                variant="secondary"
                loading={starting}
                disabled={!ready}
                onClick={() => void start({ repeatSessionId: last.id })}
              >
                Repetir
              </Button>
            </Card>
          </StaggerItem>
        )}
      </Stagger>

      <SectionTitle>Rachas</SectionTitle>
      <div className="grid grid-cols-2 gap-2">
        <Stat
          label="Semanas entrenando"
          value={s ? <CountUp value={s.training_current_weeks} /> : "—"}
          sub={s ? `Mejor: ${s.training_best_weeks}` : undefined}
          accent
        />
        <Stat
          label="Días meta de pasos"
          value={s ? <CountUp value={s.steps_current_days} /> : "—"}
          sub={s ? `Mejor: ${s.steps_best_days}` : undefined}
        />
      </div>

      <SectionTitle>Hoy</SectionTitle>
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => setSheet("steps")}
          className="pressable card-sheen rounded-3xl bg-surface p-4 text-left"
        >
          <div className="flex items-center gap-2 text-sm text-muted">
            <Icon name="footprints" size={18} /> Pasos
          </div>
          <p className="tabular mt-1 text-2xl font-bold">
            {fmtInt(s?.steps_today ?? 0)}
          </p>
          <ProgressBar
            value={s?.steps_today ?? 0}
            max={s?.steps_goal_today ?? 10000}
            className="mt-2 h-2"
          />
          <p className="mt-1 text-xs text-muted">
            Meta{" "}
            {fmtInt(
              s?.steps_goal_today ??
                profile.data?.settings.daily_steps_goal ??
                10000,
            )}
          </p>
        </button>
        <button
          type="button"
          onClick={() => setSheet("weight")}
          className="pressable card-sheen rounded-3xl bg-surface p-4 text-left"
        >
          <div className="flex items-center gap-2 text-sm text-muted">
            <Icon name="scale" size={18} /> Peso
          </div>
          <p className="tabular mt-1 text-2xl font-bold">
            {w?.avg_bodyweight_kg ? fmtKg(w.avg_bodyweight_kg) : "—"}
          </p>
          <p className="mt-1 text-xs text-muted">
            Media de la semana · toca para registrar
          </p>
        </button>
      </div>
      <div className="mt-2 grid grid-cols-2 gap-2">
        <Link to="/track?tab=cardio">
          <Button
            variant="secondary"
            block
            icon={<Icon name="heart" size={20} />}
          >
            Cardio
          </Button>
        </Link>
        <Link to="/track?tab=measures">
          <Button
            variant="secondary"
            block
            icon={<Icon name="ruler" size={20} />}
          >
            Medidas
          </Button>
        </Link>
      </div>

      {w && (
        <>
          <SectionTitle
            action={
              <Link to="/progress" className="text-sm text-accent">
                Ver progreso
              </Link>
            }
          >
            Esta semana
          </SectionTitle>
          <div className="grid grid-cols-3 gap-2">
            <Stat label="Sesiones" value={<CountUp value={w.sessions} />} />
            <Stat label="Series" value={<CountUp value={w.working_sets} />} />
            <Stat
              label="Volumen"
              value={<CountUp value={w.total_volume_kg} format={fmtVolume} />}
            />
          </div>
        </>
      )}

      {prs.data && prs.data.length > 0 && (
        <>
          <SectionTitle>Últimos récords</SectionTitle>
          <Card className="space-y-2">
            {prs.data.map((p) => (
              <div key={p.id} className="flex items-center gap-3">
                <Icon name="trophy" className="text-warning" size={20} />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold">
                    {map.get(p.exercise_id)?.name_es ?? "Ejercicio"}
                  </p>
                  <p className="text-xs text-muted">
                    {RECORD_LABELS[p.record_type]}
                  </p>
                </div>
                <span className="tabular font-bold">
                  {p.record_type === "max_set_volume"
                    ? fmtVolume(p.value)
                    : fmtKg(p.value)}
                </span>
              </div>
            ))}
          </Card>
        </>
      )}

      <div className="mt-6 grid grid-cols-2 gap-2">
        <Link to="/history">
          <Button
            variant="outline"
            block
            icon={<Icon name="calendar" size={20} />}
          >
            Historial
          </Button>
        </Link>
        <Link to="/exercises">
          <Button variant="outline" block icon={<Icon name="book" size={20} />}>
            Ejercicios
          </Button>
        </Link>
      </div>

      <QuickStepsSheet
        open={sheet === "steps"}
        onClose={() => setSheet(null)}
        current={s?.steps_today ?? 0}
        goal={profile.data?.settings.daily_steps_goal ?? 10000}
      />
      <QuickWeightSheet
        open={sheet === "weight"}
        onClose={() => setSheet(null)}
      />
    </Page>
  );
}

function QuickStepsSheet({
  open,
  onClose,
  current,
  goal,
}: {
  open: boolean;
  onClose: () => void;
  current: number;
  goal: number;
}) {
  const [steps, setSteps] = useState<number | null>(current || null);
  const qc = useQueryClient();
  const toast = useToast();
  const m = useMutation({
    mutationFn: () => trackingRepo.setSteps(localDate(), steps ?? 0, goal),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: qk.stats });
      void qc.invalidateQueries({ queryKey: qk.tracking });
      toast.success("Pasos guardados");
      onClose();
    },
    onError: (e) => toast.error(e),
  });
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Pasos de hoy"
      footer={
        <Button
          size="lg"
          block
          loading={m.isPending}
          onClick={() => m.mutate()}
        >
          Guardar
        </Button>
      }
    >
      <NumberStepper
        value={steps}
        onChange={setSteps}
        step={500}
        max={150000}
        label="Pasos totales del día"
      />
      <p className="mt-2 text-sm text-muted">
        Escribe el total que marca tu reloj o teléfono. Reemplaza el valor del
        día.
      </p>
    </Sheet>
  );
}

function QuickWeightSheet({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const latest = useQuery({
    queryKey: [...qk.tracking, "latest-weight"],
    queryFn: () => trackingRepo.latestWeight(),
    enabled: open,
  });
  const [kg, setKg] = useState<number | null>(null);
  const qc = useQueryClient();
  const toast = useToast();
  const value = kg ?? latest.data ?? null;
  const m = useMutation({
    mutationFn: () =>
      trackingRepo.addWeight({
        measured_at: new Date().toISOString(),
        local_date: localDate(),
        weight_kg: value ?? 0,
        body_fat_pct: null,
        conditions: "fasted_morning",
        notes: null,
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: qk.stats });
      void qc.invalidateQueries({ queryKey: qk.tracking });
      toast.success("Peso registrado");
      setKg(null);
      onClose();
    },
    onError: (e) => toast.error(e),
  });
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Peso corporal"
      footer={
        <Button
          size="lg"
          block
          loading={m.isPending}
          disabled={!value || value < 25}
          onClick={() => m.mutate()}
        >
          Guardar
        </Button>
      }
    >
      <NumberStepper
        value={value}
        onChange={setKg}
        step={0.1}
        decimals={1}
        min={25}
        max={350}
        suffix="kg"
        label="En ayunas, después del baño"
      />
      <Link
        to="/track?tab=weight"
        onClick={onClose}
        className="mt-3 block text-center text-sm text-accent"
      >
        Ver tendencia completa
      </Link>
    </Sheet>
  );
}
