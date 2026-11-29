import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { qk, useCatalog } from '@/data/queries';
import { catalogRepo } from '@/data/repositories/catalog.repo';
import type { ExerciseFull, MovementPattern } from '@/data/types';
import { FeatureGate } from '@/features/billing/FeatureGate';
import { PATTERN_LABELS } from '@/shared/lib/labels';
import { Button, ChipGroup, Input, Label, Select, Sheet, TextArea, useToast } from '@/shared/ui';

export function CustomExerciseSheet({ open, onClose, onCreated, initialName = '' }: { open: boolean; onClose: () => void; onCreated?: (e: ExerciseFull) => void; initialName?: string }) {
  const catalog = useCatalog();
  const qc = useQueryClient();
  const toast = useToast();
  const [name, setName] = useState(initialName);
  const [pattern, setPattern] = useState<MovementPattern>('other');
  const [mechanic, setMechanic] = useState<'compound' | 'isolation'>('isolation');
  const [primary, setPrimary] = useState<string[]>([]);
  const [secondary, setSecondary] = useState<string[]>([]);
  const [equipment, setEquipment] = useState<string[]>([]);
  const [steps, setSteps] = useState('');
  const [cues, setCues] = useState('');
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (open) setName(initialName);
  }, [open, initialName]);

  const muscles = (catalog.data?.muscles ?? []).map((m) => ({ value: m.key, label: m.name_es }));
  const equip = (catalog.data?.equipment ?? []).filter((e) => e.category !== 'cardio').map((e) => ({ value: e.key, label: e.name_es }));

  async function save() {
    setSaving(true);
    try {
      const id = await catalogRepo.createCustomExercise({
        name_es: name,
        movement_pattern: pattern,
        mechanic,
        primary,
        secondary,
        equipment,
        instructions: steps.split('\n').map((s) => s.trim()),
        cues: cues.split('\n').map((s) => s.trim()),
      });
      const fresh = await qc.fetchQuery({ queryKey: qk.catalog, queryFn: () => catalogRepo.getCatalog({ force: true }), staleTime: 0 });
      void qc.invalidateQueries({ queryKey: qk.entitlements });
      const created = fresh.exercises.find((e) => e.id === id);
      toast.success('Ejercicio creado');
      if (created) onCreated?.(created);
      else onClose();
    } catch (e) {
      toast.error(e);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Nuevo ejercicio"
      full
      footer={
        <FeatureGate feature="custom_exercises">
          <Button size="lg" block loading={saving} disabled={name.trim().length < 2 || primary.length === 0} onClick={() => void save()}>
            Crear ejercicio
          </Button>
        </FeatureGate>
      }
    >
      <div className="space-y-4">
        <Input label="Nombre" value={name} onChange={(e) => setName(e.target.value)} placeholder="Ej. Press inclinado en máquina convergente" />
        <Select label="Patrón de movimiento" value={pattern} onChange={(e) => setPattern(e.target.value as MovementPattern)}>
          {Object.entries(PATTERN_LABELS).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </Select>
        <div>
          <Label>Tipo</Label>
          <ChipGroup options={[{ value: 'compound', label: 'Compuesto' }, { value: 'isolation', label: 'Aislamiento' }] as const} value={mechanic} onChange={(v) => setMechanic(v as 'compound' | 'isolation')} />
        </div>
        <div>
          <Label>Músculos principales</Label>
          <ChipGroup multiple options={muscles} value={primary} onChange={(v) => setPrimary(v as string[])} />
        </div>
        <div>
          <Label>Músculos secundarios</Label>
          <ChipGroup multiple options={muscles.filter((m) => !primary.includes(m.value))} value={secondary} onChange={(v) => setSecondary(v as string[])} />
        </div>
        <div>
          <Label>Equipo</Label>
          <ChipGroup multiple options={equip} value={equipment} onChange={(v) => setEquipment(v as string[])} />
        </div>
        <TextArea label="Pasos (uno por línea)" rows={4} value={steps} onChange={(e) => setSteps(e.target.value)} />
        <TextArea label="Claves técnicas (una por línea)" rows={3} value={cues} onChange={(e) => setCues(e.target.value)} />
      </div>
    </Sheet>
  );
}
