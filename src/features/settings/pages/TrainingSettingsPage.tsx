import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { qk, useCatalog, useProfile } from '@/data/queries';
import { profileRepo } from '@/data/repositories/profile.repo';
import type { ExperienceLevel, Injury, MovementPattern, UserSettings } from '@/data/types';
import { WEEKDAY_NAMES } from '@/shared/lib/dates';
import { EXPERIENCE_LABELS, PATTERN_LABELS } from '@/shared/lib/labels';
import { Button, Card, ChipGroup, FullScreenLoader, Icon, IconButton, Input, Label, NumberStepper, Page, SectionTitle, Sheet, Toggle, useConfirm, useToast } from '@/shared/ui';

export function TrainingSettingsPage() {
  const q = useProfile();
  const catalog = useCatalog();
  const qc = useQueryClient();
  const toast = useToast();
  const confirm = useConfirm();
  const [exp, setExp] = useState<ExperienceLevel>('intermediate');
  const [days, setDays] = useState<number | null>(4);
  const [minMin, setMinMin] = useState<number | null>(60);
  const [maxMin, setMaxMin] = useState<number | null>(90);
  const [weekdays, setWeekdays] = useState<number[]>([]);
  const [priority, setPriority] = useState<string[]>([]);
  const [equipment, setEquipment] = useState<string[]>([]);
  const [settings, setSettings] = useState<UserSettings | null>(null);
  const [injury, setInjury] = useState<(Omit<Injury, 'id'> & { id?: string }) | null>(null);

  useEffect(() => {
    if (!q.data) return;
    const t = q.data.training;
    setExp(t.experience_level);
    setDays(t.days_per_week);
    setMinMin(t.session_minutes_min);
    setMaxMin(t.session_minutes_max);
    setWeekdays(t.preferred_weekdays);
    setPriority(t.priority_muscles);
    setEquipment(q.data.equipment);
    setSettings(q.data.settings);
  }, [q.data]);

  const refresh = () => void qc.invalidateQueries({ queryKey: qk.profile });
  const save = useMutation({
    mutationFn: async () => {
      await profileRepo.updateTraining({
        experience_level: exp,
        days_per_week: days ?? 4,
        session_minutes_min: Math.min(minMin ?? 60, maxMin ?? 90),
        session_minutes_max: Math.max(minMin ?? 60, maxMin ?? 90),
        preferred_weekdays: [...weekdays].sort(),
        priority_muscles: priority,
      });
      await profileRepo.setEquipment(equipment);
      if (settings) {
        const { user_id: _u, ...rest } = settings;
        await profileRepo.updateSettings(rest);
      }
    },
    onSuccess: () => {
      refresh();
      toast.success('Ajustes guardados');
    },
    onError: (e) => toast.error(e),
  });
  const saveInjury = useMutation({
    mutationFn: (i: Omit<Injury, 'id'> & { id?: string }) => profileRepo.saveInjury(i),
    onSuccess: () => {
      refresh();
      setInjury(null);
    },
    onError: (e) => toast.error(e),
  });
  const delInjury = useMutation({ mutationFn: (id: string) => profileRepo.deleteInjury(id), onSuccess: refresh, onError: (e) => toast.error(e) });

  if (!q.data || !settings) return <FullScreenLoader />;
  const muscles = (catalog.data?.muscles ?? []).map((m) => ({ value: m.key, label: m.name_es }));
  const equip = (catalog.data?.equipment ?? []).map((e) => ({ value: e.key, label: e.name_es }));
  const patterns = (Object.keys(PATTERN_LABELS) as MovementPattern[]).filter((p) => p !== 'other').map((p) => ({ value: p, label: PATTERN_LABELS[p] }));
  const setS = (patch: Partial<UserSettings>) => setSettings({ ...settings, ...patch });

  return (
    <Page back title="Entreno y equipo">
      <div className="space-y-4">
        <div>
          <Label>Experiencia</Label>
          <ChipGroup options={Object.entries(EXPERIENCE_LABELS).map(([value, label]) => ({ value: value as ExperienceLevel, label }))} value={exp} onChange={(v) => setExp(v as ExperienceLevel)} />
        </div>
        <NumberStepper label="Días por semana" value={days} onChange={setDays} min={1} max={7} size="md" />
        <div className="grid grid-cols-2 gap-3">
          <NumberStepper label="Sesión mín. (min)" value={minMin} onChange={setMinMin} min={20} max={240} step={5} size="md" />
          <NumberStepper label="Sesión máx. (min)" value={maxMin} onChange={setMaxMin} min={20} max={240} step={5} size="md" />
        </div>
        <div>
          <Label>Días preferidos</Label>
          <ChipGroup multiple options={WEEKDAY_NAMES.map((n, i) => ({ value: i + 1, label: n.slice(0, 3) }))} value={weekdays} onChange={(v) => setWeekdays(v as number[])} />
        </div>
        <div>
          <Label>Músculos prioritarios</Label>
          <ChipGroup multiple options={muscles} value={priority} onChange={(v) => setPriority(v as string[])} />
        </div>
      </div>

      <SectionTitle>Equipo disponible</SectionTitle>
      <ChipGroup multiple options={equip} value={equipment} onChange={(v) => setEquipment(v as string[])} />

      <SectionTitle>Temporizador y registro</SectionTitle>
      <Card className="divide-y divide-border/50 py-0">
        <Toggle label="Iniciar descanso al completar serie" checked={settings.auto_start_rest_timer} onChange={(v) => setS({ auto_start_rest_timer: v })} />
        <Toggle label="Sonido al terminar el descanso" checked={settings.timer_sound_enabled} onChange={(v) => setS({ timer_sound_enabled: v })} />
        <Toggle label="Vibración" checked={settings.timer_vibration_enabled} onChange={(v) => setS({ timer_vibration_enabled: v })} />
        <Toggle label="Mantener pantalla encendida" description="Mientras el entreno está abierto" checked={settings.keep_screen_awake} onChange={(v) => setS({ keep_screen_awake: v })} />
      </Card>
      <div className="mt-3 grid grid-cols-2 gap-3">
        <NumberStepper label="Descanso por defecto (s)" value={settings.default_rest_seconds} onChange={(v) => setS({ default_rest_seconds: v })} min={15} max={600} step={15} size="md" />
        <NumberStepper label="Incremento de peso (kg)" value={settings.weight_increment_kg} onChange={(v) => setS({ weight_increment_kg: v })} min={0.5} max={10} step={0.5} decimals={1} size="md" />
      </div>

      <Button size="lg" block className="mt-5" loading={save.isPending} onClick={() => save.mutate()}>
        Guardar cambios
      </Button>

      <SectionTitle action={<Button size="sm" variant="ghost" icon={<Icon name="plus" size={18} />} onClick={() => setInjury({ body_part: '', description: null, severity: 2, avoid_patterns: [], avoid_exercise_ids: [], is_active: true })}>Agregar</Button>}>
        Lesiones y molestias
      </SectionTitle>
      {q.data.injuries.length === 0 ? (
        <p className="px-1 text-sm text-muted">Sin lesiones registradas. La IA y las alternativas evitan los movimientos que marques aquí.</p>
      ) : (
        <div className="space-y-2">
          {q.data.injuries.map((i) => (
            <Card key={i.id} className="flex items-center gap-2 py-3">
              <button type="button" className="min-w-0 flex-1 text-left" onClick={() => setInjury(i)}>
                <p className={`font-semibold ${i.is_active ? '' : 'text-muted line-through'}`}>{i.body_part}</p>
                <p className="truncate text-xs text-muted">
                  Severidad {i.severity}/5{i.avoid_patterns.length ? ` · evita ${i.avoid_patterns.map((p) => PATTERN_LABELS[p]).join(', ')}` : ''}
                </p>
              </button>
              <IconButton
                label="Eliminar"
                onClick={async () => {
                  if (await confirm({ title: `¿Eliminar ${i.body_part}?`, confirmLabel: 'Eliminar', danger: true })) delInjury.mutate(i.id);
                }}
              >
                <Icon name="trash" size={20} className="text-muted" />
              </IconButton>
            </Card>
          ))}
        </div>
      )}

      <Sheet
        open={injury !== null}
        onClose={() => setInjury(null)}
        title={injury?.id ? 'Editar lesión' : 'Nueva lesión'}
        footer={
          <Button size="lg" block loading={saveInjury.isPending} disabled={!injury?.body_part.trim()} onClick={() => injury && saveInjury.mutate({ ...injury, body_part: injury.body_part.trim() })}>
            Guardar
          </Button>
        }
      >
        {injury && (
          <div className="space-y-4">
            <Input label="Zona" value={injury.body_part} onChange={(e) => setInjury({ ...injury, body_part: e.target.value })} placeholder="Hombro derecho, lumbar…" />
            <NumberStepper label="Severidad (1-5)" value={injury.severity} onChange={(v) => setInjury({ ...injury, severity: v })} min={1} max={5} size="md" />
            <div>
              <Label>Movimientos a evitar</Label>
              <ChipGroup multiple options={patterns} value={injury.avoid_patterns} onChange={(v) => setInjury({ ...injury, avoid_patterns: v as MovementPattern[] })} />
            </div>
            <Input label="Descripción" value={injury.description ?? ''} onChange={(e) => setInjury({ ...injury, description: e.target.value || null })} />
            <Toggle label="Activa" description="Desactívala cuando ya no moleste" checked={injury.is_active} onChange={(v) => setInjury({ ...injury, is_active: v })} />
          </div>
        )}
      </Sheet>
    </Page>
  );
}
