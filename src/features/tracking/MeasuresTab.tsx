import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { qk } from '@/data/queries';
import { trackingRepo } from '@/data/repositories/tracking.repo';
import type { BodyMeasurement } from '@/data/types';
import { formatDay, localDate } from '@/shared/lib/dates';
import { Button, Card, EmptyState, Icon, IconButton, NumberStepper, SectionTitle, Skeleton, TextArea, useConfirm, useToast } from '@/shared/ui';

type Field = Exclude<keyof BodyMeasurement, 'id' | 'local_date' | 'notes'>;
const FIELDS: { key: Field; label: string }[] = [
  { key: 'waist_cm', label: 'Cintura' },
  { key: 'chest_cm', label: 'Pecho' },
  { key: 'shoulders_cm', label: 'Hombros' },
  { key: 'hips_cm', label: 'Cadera' },
  { key: 'arm_right_cm', label: 'Brazo der.' },
  { key: 'arm_left_cm', label: 'Brazo izq.' },
  { key: 'thigh_right_cm', label: 'Muslo der.' },
  { key: 'thigh_left_cm', label: 'Muslo izq.' },
  { key: 'calf_cm', label: 'Pantorrilla' },
  { key: 'forearm_cm', label: 'Antebrazo' },
  { key: 'neck_cm', label: 'Cuello' },
];

const empty = (): Record<Field, number | null> => Object.fromEntries(FIELDS.map((f) => [f.key, null])) as Record<Field, number | null>;

export function MeasuresTab() {
  const qc = useQueryClient();
  const toast = useToast();
  const confirm = useConfirm();
  const list = useQuery({ queryKey: [...qk.tracking, 'measures'], queryFn: () => trackingRepo.listMeasurements() });
  const [form, setForm] = useState<Record<Field, number | null> | null>(null);
  const [notes, setNotes] = useState('');
  const rows = list.data ?? [];
  const last = rows[0];

  const startForm = () => {
    const base = empty();
    if (last) for (const f of FIELDS) base[f.key] = last[f.key] === null ? null : Number(last[f.key]);
    setForm(base);
    setNotes('');
  };

  const save = useMutation({
    mutationFn: () => trackingRepo.saveMeasurement({ ...(form ?? empty()), local_date: localDate(), notes: notes.trim() || null }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: qk.tracking });
      toast.success('Medidas guardadas');
      setForm(null);
    },
    onError: (e) => toast.error(e),
  });
  const del = useMutation({
    mutationFn: (id: string) => trackingRepo.deleteMeasurement(id),
    onSuccess: () => void qc.invalidateQueries({ queryKey: qk.tracking }),
    onError: (e) => toast.error(e),
  });

  return (
    <div>
      {form ? (
        <Card>
          <p className="mb-3 text-sm text-muted">En cm, relajado, a primera hora. Se precargan tus últimas medidas.</p>
          <div className="grid grid-cols-2 gap-3">
            {FIELDS.map((f) => (
              <NumberStepper key={f.key} label={f.label} value={form[f.key]} onChange={(v) => setForm({ ...form, [f.key]: v })} step={0.5} decimals={1} max={250} size="md" placeholder="—" />
            ))}
          </div>
          <TextArea className="mt-3" label="Notas" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
          <div className="mt-3 grid grid-cols-2 gap-2">
            <Button variant="secondary" onClick={() => setForm(null)}>
              Cancelar
            </Button>
            <Button loading={save.isPending} onClick={() => save.mutate()}>
              Guardar
            </Button>
          </div>
        </Card>
      ) : (
        <Button size="lg" block icon={<Icon name="ruler" />} onClick={startForm}>
          Registrar medidas de hoy
        </Button>
      )}

      <SectionTitle>Historial</SectionTitle>
      {list.isPending ? (
        <Skeleton className="h-32" />
      ) : rows.length === 0 ? (
        <EmptyState icon="ruler" title="Sin medidas aún" message="Mídete cada 2 a 4 semanas. La cintura es el mejor indicador de recomposición junto al peso." />
      ) : (
        <div className="space-y-2">
          {rows.map((m, i) => {
            const prev = rows[i + 1];
            return (
              <Card key={m.id}>
                <div className="flex items-center justify-between">
                  <p className="font-bold capitalize">{formatDay(m.local_date)}</p>
                  <IconButton
                    label="Eliminar"
                    onClick={async () => {
                      if (await confirm({ title: '¿Eliminar estas medidas?', confirmLabel: 'Eliminar', danger: true })) del.mutate(m.id);
                    }}
                  >
                    <Icon name="trash" size={18} className="text-muted" />
                  </IconButton>
                </div>
                <div className="tabular mt-1 grid grid-cols-2 gap-x-4 gap-y-1 text-sm">
                  {FIELDS.filter((f) => m[f.key] !== null).map((f) => {
                    const v = Number(m[f.key]);
                    const p = prev?.[f.key] != null ? Number(prev[f.key]) : null;
                    const d = p === null ? null : v - p;
                    return (
                      <div key={f.key} className="flex justify-between">
                        <span className="text-muted">{f.label}</span>
                        <span>
                          {v.toFixed(1)}
                          {d !== null && d !== 0 && <span className="ml-1 text-xs text-muted">({d > 0 ? '+' : ''}{d.toFixed(1)})</span>}
                        </span>
                      </div>
                    );
                  })}
                </div>
                {m.notes && <p className="mt-2 text-xs text-muted">{m.notes}</p>}
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
