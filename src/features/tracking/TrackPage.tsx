import { useSearchParams } from 'react-router';
import { cn, Page } from '@/shared/ui';
import { CardioTab } from './CardioTab';
import { MeasuresTab } from './MeasuresTab';
import { StepsTab } from './StepsTab';
import { WeightTab } from './WeightTab';

const TABS = [
  { key: 'steps', label: 'Pasos' },
  { key: 'cardio', label: 'Cardio' },
  { key: 'weight', label: 'Peso' },
  { key: 'measures', label: 'Medidas' },
] as const;
type Tab = (typeof TABS)[number]['key'];

export function TrackPage() {
  const [params, setParams] = useSearchParams();
  const tab = (TABS.find((t) => t.key === params.get('tab'))?.key ?? 'steps') as Tab;
  return (
    <Page title="Seguimiento" back>
      <div className="mb-4 grid grid-cols-4 gap-1 rounded-2xl bg-surface p-1">
        {TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => setParams({ tab: t.key }, { replace: true })}
            className={cn('h-10 rounded-xl text-sm font-semibold', tab === t.key ? 'bg-accent text-black' : 'text-muted')}
          >
            {t.label}
          </button>
        ))}
      </div>
      {tab === 'steps' && <StepsTab />}
      {tab === 'cardio' && <CardioTab />}
      {tab === 'weight' && <WeightTab />}
      {tab === 'measures' && <MeasuresTab />}
    </Page>
  );
}
