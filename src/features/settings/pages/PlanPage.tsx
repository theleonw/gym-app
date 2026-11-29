import { useQuery } from '@tanstack/react-query';
import { useEntitlements } from '@/data/queries';
import { entitlementsRepo } from '@/data/repositories/entitlements.repo';
import type { FeatureKey } from '@/data/types';
import { Badge, Card, ErrorState, Icon, Page, ProgressBar, SectionTitle, Skeleton } from '@/shared/ui';

const FEATURE_LABELS: Record<FeatureKey, string> = {
  ai_routine_generation: 'Rutinas generadas con IA',
  ai_routine_adaptation: 'Adaptaciones con IA',
  ai_exercise_swap: 'Reemplazos con IA',
  ai_progression_analysis: 'Análisis de progresión con IA',
  saved_routines: 'Rutinas guardadas',
  custom_exercises: 'Ejercicios personalizados',
  advanced_analytics: 'Estadísticas avanzadas',
  data_export: 'Exportar datos',
  progress_photos: 'Fotos de progreso',
  health_connect_sync: 'Sincronizar con Health Connect',
};

export function PlanPage() {
  const ent = useEntitlements();
  const plans = useQuery({ queryKey: ['plans'], queryFn: () => entitlementsRepo.plans() });
  const planId = ent.data?.[0]?.plan_id;
  const current = plans.data?.find((p) => p.id === planId);

  return (
    <Page back title="Plan y límites">
      {ent.isPending ? (
        <Skeleton className="h-60" />
      ) : ent.isError ? (
        <ErrorState error={ent.error} onRetry={() => void ent.refetch()} />
      ) : (
        <>
          <Card className="border border-accent/30">
            <p className="text-sm text-muted">Tu plan</p>
            <p className="text-2xl font-black capitalize">{current?.name ?? (planId === 'founder' ? 'Fundador' : planId)}</p>
            {planId === 'founder' && <p className="mt-1 text-sm text-muted">Cuenta del creador: todas las funciones sin límites.</p>}
          </Card>
          <SectionTitle>Funciones</SectionTitle>
          <Card className="divide-y divide-border/50 py-1">
            {ent.data.map((e) => (
              <div key={e.feature_key} className="py-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-2 text-sm font-medium">
                    <Icon name={e.enabled ? 'check' : 'lock'} size={18} className={e.enabled ? 'text-success' : 'text-muted'} />
                    {FEATURE_LABELS[e.feature_key] ?? e.feature_key}
                  </span>
                  {e.kind === 'quota' && e.enabled ? (
                    <span className="tabular text-sm text-muted">
                      {e.quota_limit === null ? 'Ilimitado' : `${e.used}/${e.quota_limit}${e.quota_period === 'month' ? ' al mes' : ''}`}
                    </span>
                  ) : (
                    <Badge tone={e.enabled ? 'success' : 'default'}>{e.enabled ? 'Incluido' : 'Premium'}</Badge>
                  )}
                </div>
                {e.kind === 'quota' && e.enabled && e.quota_limit !== null && <ProgressBar value={e.used} max={e.quota_limit} className="mt-2 h-1.5" />}
              </div>
            ))}
          </Card>
          {plans.data && plans.data.length > 0 && (
            <>
              <SectionTitle>Planes</SectionTitle>
              <div className="space-y-2">
                {plans.data.map((p) => (
                  <Card key={p.id} className={p.id === planId ? 'border border-accent/40' : ''}>
                    <div className="flex items-center justify-between">
                      <p className="font-bold">{p.name}</p>
                      <p className="tabular text-sm">{p.price_cents === 0 ? 'Gratis' : `${(p.price_cents / 100).toLocaleString('es-CO', { style: 'currency', currency: p.currency })}${p.billing_period === 'month' ? '/mes' : p.billing_period === 'year' ? '/año' : ''}`}</p>
                    </div>
                    {p.description && <p className="mt-1 text-sm text-muted">{p.description}</p>}
                  </Card>
                ))}
              </div>
              <p className="mt-3 px-1 text-xs text-muted">Los pagos aún no están habilitados en la app; los planes se asignan desde Supabase.</p>
            </>
          )}
        </>
      )}
    </Page>
  );
}
