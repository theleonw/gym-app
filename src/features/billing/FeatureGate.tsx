import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { useFeature } from '@/data/queries';
import type { FeatureKey } from '@/data/types';
import { Button, Card, Icon } from '@/shared/ui';

const COPY: Partial<Record<FeatureKey, { title: string; body: string }>> = {
  advanced_analytics: { title: 'Estadísticas avanzadas', body: 'Volumen por músculo, comparativas de mesociclos y progresión de e1RM.' },
  data_export: { title: 'Exportar datos', body: 'Descarga todo tu historial en CSV o JSON.' },
  ai_routine_generation: { title: 'Rutinas con IA', body: 'Alcanzaste el límite de generaciones de este mes.' },
  ai_routine_adaptation: { title: 'Adaptar con IA', body: 'Alcanzaste el límite de adaptaciones de este mes.' },
  ai_exercise_swap: { title: 'Reemplazo con IA', body: 'Alcanzaste el límite de reemplazos con IA de este mes.' },
  progress_photos: { title: 'Fotos de progreso', body: 'Guarda y compara tu evolución visual.' },
};

/** Muestra el contenido si la feature está disponible; si no, una tarjeta de mejora de plan. */
export function FeatureGate({ feature, children, fallback }: { feature: FeatureKey; children: ReactNode; fallback?: ReactNode }) {
  const access = useFeature(feature);
  if (access.allowed) return <>{children}</>;
  if (fallback !== undefined) return <>{fallback}</>;
  return <UpgradeCard feature={feature} />;
}

export function UpgradeCard({ feature }: { feature: FeatureKey }) {
  const copy = COPY[feature] ?? { title: 'Función premium', body: 'Disponible en el plan Premium.' };
  return (
    <Card className="flex flex-col items-start gap-3 border border-accent/30">
      <div className="flex items-center gap-2 text-accent">
        <Icon name="lock" size={20} />
        <span className="font-bold">{copy.title}</span>
      </div>
      <p className="text-sm text-muted">{copy.body}</p>
      <Link to="/settings/plan">
        <Button size="sm">Ver planes</Button>
      </Link>
    </Card>
  );
}
