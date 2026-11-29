import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { qk, useProfile } from '@/data/queries';
import { profileRepo } from '@/data/repositories/profile.repo';
import type { BiologicalSex, TrainingGoal } from '@/data/types';
import { GOAL_LABELS } from '@/shared/lib/labels';
import { Button, ChipGroup, FullScreenLoader, Input, Label, NumberStepper, Page, TextArea, useToast } from '@/shared/ui';

const SEX: { value: BiologicalSex; label: string }[] = [
  { value: 'male', label: 'Hombre' },
  { value: 'female', label: 'Mujer' },
  { value: 'other', label: 'Otro' },
  { value: 'prefer_not_to_say', label: 'Prefiero no decir' },
];

export function ProfileSettingsPage() {
  const q = useProfile();
  const qc = useQueryClient();
  const toast = useToast();
  const [name, setName] = useState('');
  const [sex, setSex] = useState<BiologicalSex | null>(null);
  const [birth, setBirth] = useState('');
  const [height, setHeight] = useState<number | null>(null);
  const [goal, setGoal] = useState<TrainingGoal>('recomposition');
  const [target, setTarget] = useState<number | null>(null);
  const [fat, setFat] = useState<number | null>(null);
  const [notes, setNotes] = useState('');

  useEffect(() => {
    if (!q.data) return;
    const { profile: p, training: t } = q.data;
    setName(p.display_name ?? '');
    setSex(p.sex);
    setBirth(p.birth_date ?? '');
    setHeight(p.height_cm === null ? null : Number(p.height_cm));
    setGoal(t.goal);
    setTarget(t.target_weight_kg === null ? null : Number(t.target_weight_kg));
    setFat(t.target_body_fat_pct === null ? null : Number(t.target_body_fat_pct));
    setNotes(t.composition_goal_notes ?? '');
  }, [q.data]);

  const save = useMutation({
    mutationFn: async () => {
      await profileRepo.updateProfile({ display_name: name.trim() || null, sex, birth_date: birth || null, height_cm: height });
      await profileRepo.updateTraining({ goal, target_weight_kg: target, target_body_fat_pct: fat, composition_goal_notes: notes.trim() || null });
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: qk.profile });
      toast.success('Perfil actualizado');
    },
    onError: (e) => toast.error(e),
  });

  if (!q.data) return <FullScreenLoader />;
  return (
    <Page back title="Perfil y objetivo">
      <div className="space-y-4">
        <Input label="Nombre" value={name} onChange={(e) => setName(e.target.value)} />
        <div>
          <Label>Sexo</Label>
          <ChipGroup options={SEX} value={sex} onChange={(v) => setSex(v as BiologicalSex)} />
        </div>
        <Input label="Fecha de nacimiento" type="date" value={birth} onChange={(e) => setBirth(e.target.value)} />
        <NumberStepper label="Estatura" value={height} onChange={setHeight} min={120} max={230} suffix="cm" size="md" />
        <div>
          <Label>Objetivo</Label>
          <ChipGroup options={Object.entries(GOAL_LABELS).map(([value, label]) => ({ value: value as TrainingGoal, label }))} value={goal} onChange={(v) => setGoal(v as TrainingGoal)} />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <NumberStepper label="Peso objetivo" value={target} onChange={setTarget} step={0.5} decimals={1} min={30} max={300} suffix="kg" size="md" placeholder="—" />
          <NumberStepper label="% grasa objetivo" value={fat} onChange={setFat} step={0.5} decimals={1} min={3} max={50} size="md" placeholder="—" />
        </div>
        <TextArea label="Notas del objetivo" rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Ej. bajar grasa abdominal manteniendo fuerza en básicos" />
        <Button size="lg" block loading={save.isPending} onClick={() => save.mutate()}>
          Guardar
        </Button>
      </div>
    </Page>
  );
}
