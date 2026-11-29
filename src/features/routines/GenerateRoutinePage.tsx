import { useMutation, useQueryClient } from '@tanstack/react-query';
import { motion } from 'motion/react';
import { LogoMark } from '@/shared/brand/Logo';
import { useNow } from '@/shared/lib/useNow';
import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { qk, useCatalog, useExerciseMap, useFeature, useProfile, useRoutine } from '@/data/queries';
import { routinesRepo } from '@/data/repositories/routines.repo';
import { aiService, type AdaptReason } from '@/data/services/ai.service';
import type { AiRoutineResponse } from '@/domain/routine/routine-schema';
import { FeatureGate } from '@/features/billing/FeatureGate';
import { WEEKDAY_NAMES } from '@/shared/lib/dates';
import { Badge, Button, Card, ChipGroup, Icon, Label, NumberStepper, Page, SectionTitle, TextArea, useToast } from '@/shared/ui';

const REASONS: { value: AdaptReason; label: string }[] = [
  { value: 'fatigue', label: 'Estoy fatigado' },
  { value: 'less_time', label: 'Tengo menos tiempo' },
  { value: 'lagging_muscle', label: 'Músculo rezagado' },
  { value: 'new_mesocycle', label: 'Nuevo mesociclo' },
  { value: 'injury', label: 'Molestia / lesión' },
  { value: 'custom', label: 'Otro' },
];

const SPLITS = [
  { value: 'auto', label: 'Que decida la IA' },
  { value: 'upper_lower', label: 'Torso / Pierna' },
  { value: 'ppl', label: 'Push / Pull / Legs' },
  { value: 'full_body', label: 'Full body' },
  { value: 'upper_lower_ppl', label: 'Híbrido T/P + PPL' },
] as const;

export function GenerateRoutinePage() {
  const [params] = useSearchParams();
  const adaptId = params.get('adapt');
  const profile = useProfile();
  const catalog = useCatalog();
  const base = useRoutine(adaptId ?? '');
  const navigate = useNavigate();
  const qc = useQueryClient();
  const toast = useToast();
  const feature = useFeature(adaptId ? 'ai_routine_adaptation' : 'ai_routine_generation');

  const t = profile.data?.training;
  const [days, setDays] = useState<number | null>(null);
  const [minutes, setMinutes] = useState<number | null>(null);
  const [focus, setFocus] = useState<string[] | null>(null);
  const [split, setSplit] = useState<string>('auto');
  const [reason, setReason] = useState<AdaptReason>('fatigue');
  const [notes, setNotes] = useState('');
  const [result, setResult] = useState<AiRoutineResponse | null>(null);

  const daysV = days ?? t?.days_per_week ?? 4;
  const minutesV = minutes ?? t?.session_minutes_max ?? 75;
  const focusV = focus ?? t?.priority_muscles ?? [];
  const muscles = (catalog.data?.muscles ?? []).map((m) => ({ value: m.key, label: m.name_es }));

  const gen = useMutation({
    mutationFn: () =>
      adaptId
        ? aiService.generateRoutine({ mode: 'adapt', routine_id: adaptId, reason, notes: notes.trim() || undefined, focus_muscles: focusV, available_minutes: reason === 'less_time' ? minutesV : undefined } as Parameters<typeof aiService.generateRoutine>[0])
        : aiService.generateRoutine({ mode: 'generate', days_per_week: daysV, session_minutes: minutesV, focus_muscles: focusV, notes: notes.trim() || undefined, split_preference: split === 'auto' ? undefined : split } as Parameters<typeof aiService.generateRoutine>[0]),
    onSuccess: (r) => {
      setResult(r);
      void qc.invalidateQueries({ queryKey: qk.entitlements });
    },
    onError: (e) => toast.error(e),
  });

  const save = useMutation({
    mutationFn: (r: AiRoutineResponse) => routinesRepo.save({ ...r.routine, activate: true }),
    onSuccess: (id) => {
      void qc.invalidateQueries({ queryKey: qk.routines });
      void qc.invalidateQueries({ queryKey: ['routine'] });
      void qc.invalidateQueries({ queryKey: qk.entitlements });
      toast.success('Rutina guardada y activada');
      navigate(`/routines/${id}`, { replace: true });
    },
    onError: (e) => toast.error(e),
  });

  if (result) return <Preview result={result} onBack={() => setResult(null)} onSave={() => save.mutate(result)} saving={save.isPending} onRegenerate={() => gen.mutate()} regenerating={gen.isPending} />;

  return (
    <Page back title={adaptId ? 'Adaptar con IA' : 'Generar rutina con IA'} subtitle={adaptId ? base.data?.name : 'Basada en tu perfil, equipo y lesiones'}>
      {gen.isPending ? (
        <GeneratingState adapting={!!adaptId} />
      ) : (
        <div className="space-y-5">
          {adaptId ? (
            <div>
              <Label>¿Por qué adaptarla?</Label>
              <ChipGroup options={REASONS} value={reason} onChange={(v) => setReason(v as AdaptReason)} />
            </div>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-3">
                <NumberStepper label="Días por semana" value={daysV} onChange={setDays} min={2} max={7} size="md" />
                <NumberStepper label="Minutos por sesión" value={minutesV} onChange={setMinutes} min={30} max={180} step={5} size="md" />
              </div>
              <div>
                <Label>División</Label>
                <ChipGroup options={SPLITS} value={split} onChange={(v) => setSplit(v as string)} />
              </div>
            </>
          )}
          {(adaptId === null || reason === 'less_time') && adaptId !== null && (
            <NumberStepper label="Minutos disponibles" value={minutesV} onChange={setMinutes} min={20} max={180} step={5} size="md" />
          )}
          {(!adaptId || reason === 'lagging_muscle' || reason === 'new_mesocycle') && (
            <div>
              <Label hint="La IA les dará más volumen">Músculos prioritarios</Label>
              <ChipGroup multiple options={muscles} value={focusV} onChange={(v) => setFocus(v as string[])} />
            </div>
          )}
          <TextArea
            label="Indicaciones extra (opcional)"
            rows={3}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder={adaptId ? 'Ej. me duele el hombro derecho en press por encima de la cabeza' : 'Ej. quiero hacer hip thrust y no me gusta el peso muerto convencional'}
          />
          <FeatureGate feature={adaptId ? 'ai_routine_adaptation' : 'ai_routine_generation'}>
            <Button size="xl" block icon={<Icon name="sparkles" />} onClick={() => gen.mutate()} disabled={!profile.data}>
              {adaptId ? 'Adaptar rutina' : 'Generar rutina'}
            </Button>
            {feature.remaining !== null && <p className="mt-2 text-center text-xs text-muted">Te quedan {feature.remaining} este mes</p>}
          </FeatureGate>
        </div>
      )}
    </Page>
  );
}

function Preview({ result, onBack, onSave, saving, onRegenerate, regenerating }: { result: AiRoutineResponse; onBack: () => void; onSave: () => void; saving: boolean; onRegenerate: () => void; regenerating: boolean }) {
  const map = useExerciseMap();
  const r = result.routine;
  return (
    <Page title={r.name} subtitle={`${r.days.length} días · vista previa`} back={false} actions={<Button variant="ghost" size="sm" onClick={onBack}>Editar pedido</Button>}>
      <Card className="border border-accent/30">
        <p className="flex items-center gap-2 text-sm font-semibold text-accent">
          <Icon name="sparkles" size={18} /> Por qué esta rutina
        </p>
        <p className="mt-2 whitespace-pre-line text-sm">{result.rationale}</p>
        {result.weekly_volume_notes && <p className="mt-2 whitespace-pre-line text-sm text-muted">{result.weekly_volume_notes}</p>}
      </Card>
      {result.unresolved_exercises.length > 0 && (
        <p className="mt-2 rounded-2xl bg-warning/10 p-3 text-sm text-warning">
          No encontré en tu catálogo: {result.unresolved_exercises.join(', ')}. Se omitieron.
        </p>
      )}
      {r.days.map((d, i) => (
        <div key={i}>
          <SectionTitle action={d.weekday ? <Badge>{WEEKDAY_NAMES[d.weekday - 1]}</Badge> : undefined}>
            {d.name}
            {d.estimated_minutes ? ` · ~${d.estimated_minutes} min` : ''}
          </SectionTitle>
          <Card className="divide-y divide-border/50 py-1">
            {d.focus && <p className="pb-2 text-sm text-muted">{d.focus}</p>}
            {d.exercises.map((e, j) => (
              <div key={j} className="flex items-center justify-between gap-2 py-2">
                <div className="min-w-0">
                  <p className="truncate font-semibold">{map.get(e.exercise_id)?.name_es ?? 'Ejercicio'}</p>
                  {e.notes && <p className="truncate text-xs text-muted">{e.notes}</p>}
                </div>
                <div className="tabular shrink-0 text-right text-sm">
                  <p>
                    {e.target_sets}×{e.rep_min}-{e.rep_max}
                  </p>
                  <p className="text-xs text-muted">
                    {e.target_rir !== null && e.target_rir !== undefined ? `RIR ${e.target_rir} · ` : ''}
                    {Math.round(e.rest_seconds / 60 * 10) / 10} min
                  </p>
                </div>
              </div>
            ))}
          </Card>
        </div>
      ))}
      <div className="safe-bottom fixed inset-x-0 bottom-16 z-20 mx-auto flex max-w-xl gap-2 bg-bg/95 px-4 py-3">
        <Button variant="secondary" size="lg" loading={regenerating} onClick={onRegenerate} icon={<Icon name="refresh" />}>
          Otra
        </Button>
        <Button size="lg" block loading={saving} onClick={onSave} icon={<Icon name="check" />}>
          Guardar y activar
        </Button>
      </div>
      <div className="h-24" />
    </Page>
  );
}

const GEN_STEPS = ['Leyendo tu perfil, equipo y lesiones', 'Repartiendo volumen por músculo', 'Eligiendo ejercicios y orden', 'Ajustando series, reps y descansos', 'Revisando que todo cuadre'];

function GeneratingState({ adapting }: { adapting: boolean }) {
  const [t0] = useState(() => Date.now());
  const now = useNow(1000);
  const secs = Math.max(0, Math.round((now - t0) / 1000));
  const step = Math.min(GEN_STEPS.length - 1, Math.floor(secs / 4));
  return (
    <div className="flex flex-col items-center gap-5 py-14 text-center">
      <motion.div animate={{ rotate: [0, 6, -6, 0], scale: [1, 1.06, 1] }} transition={{ duration: 1.6, repeat: Infinity, ease: 'easeInOut' }}>
        <LogoMark size={72} />
      </motion.div>
      <p className="text-lg font-bold">{adapting ? 'Ajustando tu rutina…' : 'Diseñando tu rutina…'}</p>
      <ul className="w-full max-w-xs space-y-2 text-left text-sm">
        {GEN_STEPS.map((label, i) => (
          <motion.li key={label} initial={{ opacity: 0, x: -8 }} animate={{ opacity: i <= step ? 1 : 0.35, x: 0 }} transition={{ delay: i * 0.08 }} className="flex items-center gap-2">
            <span className={i < step ? 'text-success' : i === step ? 'text-accent' : 'text-muted'}>{i < step ? '✓' : i === step ? '●' : '○'}</span>
            {label}
          </motion.li>
        ))}
      </ul>
      <p className="tabular text-xs text-muted">{secs} s · suele tardar entre 10 y 30 segundos</p>
    </div>
  );
}
