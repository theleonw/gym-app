import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { qk } from '@/data/queries';
import { trackingRepo } from '@/data/repositories/tracking.repo';
import type { CardioIntensity, CardioType } from '@/data/types';
import { CARDIO_LABELS, estimateCardioKcal, INTENSITY_LABELS } from '@/domain/cardio/calories';
import { formatDay, localDate } from '@/shared/lib/dates';
import { fmtInt, fmtNum } from '@/shared/lib/format';
import { Button, Card, ChipGroup, EmptyState, Icon, IconButton, Label, NumberStepper, SectionTitle, Select, Skeleton, TextArea, useConfirm, useToast } from '@/shared/ui';
import { afterLocalWrite } from './sync';

export function CardioTab() {
  const qc = useQueryClient();
  const toast = useToast();
  const confirm = useConfirm();
  const list = useQuery({ queryKey: [...qk.tracking, 'cardio'], queryFn: () => trackingRepo.listCardio(30) });
  const bw = useQuery({ queryKey: [...qk.tracking, 'latest-weight'], queryFn: () => trackingRepo.latestWeight() });
  const [type, setType] = useState<CardioType>('treadmill');
  const [intensity, setIntensity] = useState<CardioIntensity>('moderate');
  const [minutes, setMinutes] = useState<number | null>(30);
  const [distance, setDistance] = useState<number | null>(null);
  const [speed, setSpeed] = useState<number | null>(null);
  const [incline, setIncline] = useState<number | null>(null);
  const [hr, setHr] = useState<number | null>(null);
  const [kcal, setKcal] = useState<number | null>(null);
  const [notes, setNotes] = useState('');

  const weight = bw.data ?? 75;
  const estimated = estimateCardioKcal({ type, intensity, durationSeconds: (minutes ?? 0) * 60, bodyweightKg: weight, inclinePct: incline });

  const save = useMutation({
    mutationFn: async () => {
      const startedAt = new Date(Date.now() - (minutes ?? 0) * 60_000).toISOString();
      await trackingRepo.saveCardio({
        workout_session_id: null,
        cardio_type: type,
        intensity,
        local_date: localDate(),
        started_at: startedAt,
        duration_seconds: (minutes ?? 0) * 60,
        distance_km: distance,
        speed_kmh: speed,
        incline_pct: incline,
        resistance_level: null,
        avg_heart_rate: hr,
        rpe: null,
        calories_kcal: kcal ?? estimated,
        calories_estimated: kcal === null,
        notes: notes.trim() || null,
      });
      await afterLocalWrite(qc);
    },
    onSuccess: () => {
      toast.success('Cardio registrado');
      setNotes('');
      setKcal(null);
    },
    onError: (e) => toast.error(e),
  });
  const del = useMutation({
    mutationFn: async (id: string) => {
      await trackingRepo.deleteCardio(id);
      await afterLocalWrite(qc);
    },
    onError: (e) => toast.error(e),
  });

  return (
    <div>
      <Card className="space-y-4">
        <Select label="Tipo" value={type} onChange={(e) => setType(e.target.value as CardioType)}>
          {Object.entries(CARDIO_LABELS).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </Select>
        <div>
          <Label>Intensidad</Label>
          <ChipGroup options={Object.entries(INTENSITY_LABELS).map(([value, label]) => ({ value: value as CardioIntensity, label }))} value={intensity} onChange={(v) => setIntensity(v as CardioIntensity)} />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <NumberStepper label="Minutos" value={minutes} onChange={setMinutes} min={1} max={600} step={5} size="md" />
          <NumberStepper label="Distancia (km)" value={distance} onChange={setDistance} step={0.1} decimals={2} max={300} size="md" placeholder="—" />
          {(type === 'treadmill' || type === 'stationary_bike' || type === 'outdoor_run' || type === 'outdoor_bike') && (
            <NumberStepper label="Velocidad (km/h)" value={speed} onChange={setSpeed} step={0.5} decimals={1} max={60} size="md" placeholder="—" />
          )}
          {type === 'treadmill' && <NumberStepper label="Inclinación (%)" value={incline} onChange={setIncline} step={0.5} decimals={1} max={30} size="md" placeholder="—" />}
          <NumberStepper label="FC media" value={hr} onChange={setHr} step={1} min={40} max={220} size="md" placeholder="—" />
          <NumberStepper label="kcal (opcional)" value={kcal} onChange={setKcal} step={10} max={5000} size="md" placeholder={String(estimated)} />
        </div>
        <p className="text-xs text-muted">
          Estimado: ~{fmtInt(estimated)} kcal (MET × {fmtNum(weight)} kg{bw.data ? '' : ', peso por defecto'}). Si tu máquina o reloj marca otra cifra, escríbela.
        </p>
        <TextArea label="Notas" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
        <Button size="lg" block loading={save.isPending} disabled={!minutes} onClick={() => save.mutate()}>
          Guardar cardio
        </Button>
      </Card>

      <SectionTitle>Recientes</SectionTitle>
      {list.isPending ? (
        <Skeleton className="h-24" />
      ) : (list.data ?? []).length === 0 ? (
        <EmptyState icon="heart" title="Sin cardio registrado" />
      ) : (
        <div className="space-y-2">
          {list.data!.map((c) => (
            <Card key={c.id} className="flex items-center gap-3 py-3">
              <div className="min-w-0 flex-1">
                <p className="font-semibold">
                  {CARDIO_LABELS[c.cardio_type]} · {Math.round(c.duration_seconds / 60)} min
                </p>
                <p className="text-xs capitalize text-muted">
                  {formatDay(c.local_date)} · {INTENSITY_LABELS[c.intensity]}
                  {c.distance_km ? ` · ${fmtNum(Number(c.distance_km))} km` : ''}
                  {c.calories_kcal ? ` · ${fmtInt(c.calories_kcal)} kcal${c.calories_estimated ? ' (est.)' : ''}` : ''}
                </p>
              </div>
              <IconButton
                label="Eliminar"
                onClick={async () => {
                  if (await confirm({ title: '¿Eliminar este cardio?', confirmLabel: 'Eliminar', danger: true })) del.mutate(c.id);
                }}
              >
                <Icon name="trash" size={20} className="text-muted" />
              </IconButton>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
