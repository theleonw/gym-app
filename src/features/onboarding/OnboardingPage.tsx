import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import { qk, useCatalog, useProfile } from '@/data/queries';
import { profileRepo } from '@/data/repositories/profile.repo';
import { trackingRepo } from '@/data/repositories/tracking.repo';
import type { BiologicalSex, ExperienceLevel, MovementPattern, TrainingGoal } from '@/data/types';
import { localDate, WEEKDAY_NAMES } from '@/shared/lib/dates';
import { EXPERIENCE_LABELS, GOAL_LABELS, PATTERN_LABELS } from '@/shared/lib/labels';
import { Button, Card, ChipGroup, FullScreenLoader, Icon, Input, Label, NumberStepper, TextArea, Toggle, useToast } from '@/shared/ui';

interface InjuryDraft {
  body_part: string;
  severity: number;
  avoid_patterns: MovementPattern[];
}

const STEPS = ['Tú', 'Objetivo', 'Entreno', 'Equipo', 'Lesiones', 'Listo'] as const;

const INJURY_PRESETS: { label: string; patterns: MovementPattern[] }[] = [
  { label: 'Hombro', patterns: ['vertical_push'] },
  { label: 'Lumbar', patterns: ['hinge'] },
  { label: 'Rodilla', patterns: ['lunge'] },
  { label: 'Codo', patterns: [] },
  { label: 'Muñeca', patterns: [] },
];

export function OnboardingPage() {
  const { data: bundle, isPending } = useProfile();
  const { data: catalog } = useCatalog();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const toast = useToast();

  const [step, setStep] = useState(0);
  const [saving, setSaving] = useState(false);

  const [name, setName] = useState('');
  const [sex, setSex] = useState<BiologicalSex | null>(null);
  const [birth, setBirth] = useState('');
  const [height, setHeight] = useState<number | null>(175);
  const [weight, setWeight] = useState<number | null>(80);

  const [goal, setGoal] = useState<TrainingGoal>('recomposition');
  const [experience, setExperience] = useState<ExperienceLevel>('intermediate');
  const [targetWeight, setTargetWeight] = useState<number | null>(null);
  const [targetBf, setTargetBf] = useState<number | null>(null);
  const [goalNotes, setGoalNotes] = useState('');

  const [days, setDays] = useState(5);
  const [minMinutes, setMinMinutes] = useState(80);
  const [maxMinutes, setMaxMinutes] = useState(90);
  const [weekdays, setWeekdays] = useState<number[]>([1, 2, 3, 4, 5]);
  const [priority, setPriority] = useState<string[]>([]);

  const [equipment, setEquipment] = useState<string[]>([]);
  const [onlyStandard, setOnlyStandard] = useState(true);

  const [injuries, setInjuries] = useState<InjuryDraft[]>([]);
  const [stepsGoal, setStepsGoal] = useState(10000);

  useEffect(() => {
    if (!bundle) return;
    setName(bundle.profile.display_name ?? '');
    setSex(bundle.profile.sex);
    setBirth(bundle.profile.birth_date ?? '');
    if (bundle.profile.height_cm) setHeight(Number(bundle.profile.height_cm));
    setGoal(bundle.training.goal);
    setExperience(bundle.training.experience_level);
    setDays(bundle.training.days_per_week);
    setMinMinutes(bundle.training.session_minutes_min);
    setMaxMinutes(bundle.training.session_minutes_max);
    if (bundle.training.preferred_weekdays.length) setWeekdays(bundle.training.preferred_weekdays);
    setPriority(bundle.training.priority_muscles);
    setStepsGoal(bundle.settings.daily_steps_goal);
  }, [bundle]);

  const gymEquipment = useMemo(() => (catalog?.equipment ?? []).filter((e) => e.category !== 'cardio'), [catalog]);
  useEffect(() => {
    if (equipment.length === 0 && gymEquipment.length) {
      setEquipment(bundle?.equipment.length ? bundle.equipment : gymEquipment.filter((e) => e.is_standard).map((e) => e.key));
    }
  }, [gymEquipment, bundle, equipment.length]);

  if (isPending || !catalog) return <FullScreenLoader label="Preparando tu perfil…" />;

  const canNext = step !== 0 || (name.trim().length > 0 && height !== null && weight !== null);

  const finish = async (thenGenerate: boolean) => {
    setSaving(true);
    try {
      await profileRepo.updateProfile({ display_name: name.trim(), sex, birth_date: birth || null, height_cm: height });
      await profileRepo.updateTraining({
        goal,
        experience_level: experience,
        days_per_week: days,
        session_minutes_min: Math.min(minMinutes, maxMinutes),
        session_minutes_max: Math.max(minMinutes, maxMinutes),
        preferred_weekdays: [...weekdays].sort(),
        priority_muscles: priority,
        start_weight_kg: weight,
        target_weight_kg: targetWeight,
        target_body_fat_pct: targetBf,
        composition_goal_notes: goalNotes.trim() || null,
        only_standard_equipment: onlyStandard,
      });
      await profileRepo.updateSettings({ daily_steps_goal: stepsGoal });
      await profileRepo.setEquipment(equipment);
      for (const inj of injuries) {
        await profileRepo.saveInjury({ ...inj, description: null, avoid_exercise_ids: [], is_active: true });
      }
      if (weight) {
        await trackingRepo.addWeight({ measured_at: new Date().toISOString(), local_date: localDate(), weight_kg: weight, body_fat_pct: null, conditions: null, notes: 'Peso inicial' });
      }
      await profileRepo.completeOnboarding();
      await qc.invalidateQueries({ queryKey: qk.profile });
      navigate(thenGenerate ? '/routines/generate' : '/', { replace: true });
    } catch (err) {
      toast.error(err);
    } finally {
      setSaving(false);
    }
  };

  return (
    <main className="safe-top safe-bottom mx-auto flex min-h-full max-w-xl flex-col px-5 pb-6">
      <div className="flex gap-1.5 py-4">
        {STEPS.map((s, i) => (
          <div key={s} className={`h-1.5 flex-1 rounded-full ${i <= step ? 'bg-accent' : 'bg-surface-2'}`} />
        ))}
      </div>
      <p className="text-sm text-muted">
        Paso {step + 1} de {STEPS.length}
      </p>

      <div className="flex flex-1 flex-col gap-5 py-4">
        {step === 0 && (
          <>
            <h1 className="text-3xl font-black">Cuéntanos de ti</h1>
            <Input label="Nombre" value={name} onChange={(e) => setName(e.target.value)} />
            <div>
              <Label>Sexo (para estimaciones)</Label>
              <ChipGroup
                options={[
                  { value: 'male' as const, label: 'Hombre' },
                  { value: 'female' as const, label: 'Mujer' },
                  { value: 'other' as const, label: 'Otro' },
                  { value: 'prefer_not_to_say' as const, label: 'Prefiero no decir' },
                ]}
                value={sex}
                onChange={(v) => setSex(v as BiologicalSex)}
              />
            </div>
            <Input label="Fecha de nacimiento" type="date" value={birth} onChange={(e) => setBirth(e.target.value)} max={localDate()} />
            <div className="grid grid-cols-2 gap-3">
              <NumberStepper label="Estatura (cm)" value={height} onChange={setHeight} min={120} max={230} />
              <NumberStepper label="Peso actual (kg)" value={weight} onChange={setWeight} step={0.5} decimals={1} min={30} max={300} />
            </div>
          </>
        )}

        {step === 1 && (
          <>
            <h1 className="text-3xl font-black">Tu objetivo</h1>
            <ChipGroup options={Object.entries(GOAL_LABELS).map(([value, label]) => ({ value: value as TrainingGoal, label }))} value={goal} onChange={(v) => setGoal(v as TrainingGoal)} />
            <div>
              <Label>Experiencia entrenando</Label>
              <ChipGroup options={Object.entries(EXPERIENCE_LABELS).map(([value, label]) => ({ value: value as ExperienceLevel, label }))} value={experience} onChange={(v) => setExperience(v as ExperienceLevel)} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <NumberStepper label="Peso objetivo (kg)" value={targetWeight} onChange={setTargetWeight} step={0.5} decimals={1} min={30} max={300} placeholder="—" />
              <NumberStepper label="% grasa objetivo" value={targetBf} onChange={setTargetBf} step={0.5} decimals={1} min={4} max={50} placeholder="—" />
            </div>
            <TextArea label="Meta estética o notas (opcional)" placeholder="Ej: marcar abdomen, hombros más anchos, bajar cintura…" value={goalNotes} onChange={(e) => setGoalNotes(e.target.value)} />
          </>
        )}

        {step === 2 && (
          <>
            <h1 className="text-3xl font-black">Tu semana</h1>
            <NumberStepper label="Días de entreno por semana" value={days} onChange={(v) => setDays(Math.round(v))} min={1} max={7} />
            <div className="grid grid-cols-2 gap-3">
              <NumberStepper label="Sesión mínima (min)" value={minMinutes} onChange={setMinMinutes} step={5} min={20} max={180} />
              <NumberStepper label="Sesión máxima (min)" value={maxMinutes} onChange={setMaxMinutes} step={5} min={20} max={180} />
            </div>
            <div>
              <Label hint={`${weekdays.length} seleccionados`}>Días preferidos</Label>
              <ChipGroup multiple options={WEEKDAY_NAMES.map((n, i) => ({ value: i + 1, label: n.slice(0, 3) }))} value={weekdays} onChange={(v) => setWeekdays(v as number[])} />
            </div>
            <div>
              <Label hint="opcional">Músculos a priorizar</Label>
              <ChipGroup multiple options={catalog.muscles.map((m) => ({ value: m.key, label: m.name_es }))} value={priority} onChange={(v) => setPriority((v as string[]).slice(0, 4))} />
            </div>
          </>
        )}

        {step === 3 && (
          <>
            <h1 className="text-3xl font-black">Tu gimnasio</h1>
            <p className="text-muted">Marca lo que tienes disponible. La IA y las sugerencias solo usarán esto.</p>
            <Card className="py-1">
              <Toggle checked={onlyStandard} onChange={setOnlyStandard} label="Solo equipamiento común" description="Evita máquinas raras que no hay en gimnasios normales." />
            </Card>
            {(['free_weight', 'bodyweight', 'cable', 'machine', 'accessory'] as const).map((cat) => {
              const items = gymEquipment.filter((e) => e.category === cat && (!onlyStandard || e.is_standard));
              if (!items.length) return null;
              const label = { free_weight: 'Peso libre', bodyweight: 'Peso corporal', cable: 'Poleas', machine: 'Máquinas', accessory: 'Accesorios' }[cat];
              return (
                <div key={cat}>
                  <Label>{label}</Label>
                  <ChipGroup multiple options={items.map((e) => ({ value: e.key, label: e.name_es }))} value={equipment} onChange={(v) => setEquipment(v as string[])} />
                </div>
              );
            })}
          </>
        )}

        {step === 4 && (
          <>
            <h1 className="text-3xl font-black">Lesiones o molestias</h1>
            <p className="text-muted">Evitaremos los movimientos que las agravan. Puedes saltar este paso.</p>
            <div className="flex flex-wrap gap-2">
              {INJURY_PRESETS.map((p) => (
                <Button
                  key={p.label}
                  variant="secondary"
                  size="sm"
                  icon={<Icon name="plus" size={16} />}
                  onClick={() => setInjuries((prev) => [...prev, { body_part: p.label, severity: 2, avoid_patterns: p.patterns }])}
                >
                  {p.label}
                </Button>
              ))}
            </div>
            {injuries.map((inj, i) => (
              <Card key={`${inj.body_part}-${i}`} className="flex flex-col gap-3">
                <div className="flex items-center gap-2">
                  <Input value={inj.body_part} onChange={(e) => setInjuries((prev) => prev.map((x, j) => (j === i ? { ...x, body_part: e.target.value } : x)))} />
                  <button type="button" aria-label="Quitar" className="p-2 text-danger" onClick={() => setInjuries((prev) => prev.filter((_, j) => j !== i))}>
                    <Icon name="trash" />
                  </button>
                </div>
                <div>
                  <Label>Severidad</Label>
                  <ChipGroup
                    options={[1, 2, 3, 4, 5].map((n) => ({ value: n, label: ['Leve', 'Molesta', 'Moderada', 'Fuerte', 'Severa'][n - 1] }))}
                    value={inj.severity}
                    onChange={(v) => setInjuries((prev) => prev.map((x, j) => (j === i ? { ...x, severity: v as number } : x)))}
                  />
                </div>
                <div>
                  <Label>Movimientos a evitar</Label>
                  <ChipGroup
                    multiple
                    options={(Object.keys(PATTERN_LABELS) as MovementPattern[]).filter((p) => p !== 'other').map((p) => ({ value: p, label: PATTERN_LABELS[p] }))}
                    value={inj.avoid_patterns}
                    onChange={(v) => setInjuries((prev) => prev.map((x, j) => (j === i ? { ...x, avoid_patterns: v as MovementPattern[] } : x)))}
                  />
                </div>
              </Card>
            ))}
          </>
        )}

        {step === 5 && (
          <>
            <h1 className="text-3xl font-black">¡Todo listo, {name.split(' ')[0]}!</h1>
            <NumberStepper label="Meta de pasos diarios" value={stepsGoal} onChange={(v) => setStepsGoal(Math.round(v))} step={500} min={1000} max={40000} />
            <Card className="flex flex-col gap-2 text-sm text-muted">
              <span>
                Objetivo: <b className="text-text">{GOAL_LABELS[goal]}</b>
              </span>
              <span>
                {days} días/semana · {minMinutes}-{maxMinutes} min por sesión
              </span>
              <span>{equipment.length} equipos disponibles · {injuries.length} lesiones registradas</span>
            </Card>
            <Button size="xl" block loading={saving} icon={<Icon name="sparkles" />} onClick={() => void finish(true)}>
              Generar mi rutina con IA
            </Button>
            <Button variant="secondary" size="lg" block disabled={saving} onClick={() => void finish(false)}>
              Prefiero armarla yo
            </Button>
          </>
        )}
      </div>

      {step < 5 && (
        <div className="flex gap-3">
          {step > 0 && (
            <Button variant="secondary" size="lg" onClick={() => setStep((s) => s - 1)}>
              Atrás
            </Button>
          )}
          <Button size="lg" block disabled={!canNext} onClick={() => setStep((s) => s + 1)}>
            {step === 4 && injuries.length === 0 ? 'Saltar' : 'Siguiente'}
          </Button>
        </div>
      )}
    </main>
  );
}
