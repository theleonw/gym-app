import type { ReactNode } from 'react';
import { useMuscleNames } from '@/data/queries';
import type { ExerciseFull } from '@/data/types';
import { ExerciseThumb } from './ExerciseThumb';

export function ExerciseRow({ e, onClick, right }: { e: ExerciseFull; onClick?: () => void; right?: ReactNode }) {
  const names = useMuscleNames();
  const primary = e.muscles.filter((m) => m.role === 'primary').map((m) => names.get(m.muscle_key) ?? m.muscle_key);
  return (
    <div className="flex items-center gap-3 rounded-2xl px-1 py-2 transition-colors active:bg-surface-2">
      <button type="button" onClick={onClick} className="flex min-w-0 flex-1 items-center gap-3 py-1 text-left">
        <ExerciseThumb src={e.thumbnail_url ?? e.media_image_url} />
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold">{e.name_es}</p>
          <p className="truncate text-xs text-muted">
            {primary.join(', ') || '—'}
            {e.owner_id ? ' · Personal' : ''}
          </p>
        </div>
      </button>
      {right}
    </div>
  );
}
