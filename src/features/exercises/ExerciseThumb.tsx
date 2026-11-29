import { useState } from 'react';
import { cn, Icon } from '@/shared/ui';

export function ExerciseThumb({ src, className }: { src: string | null | undefined; className?: string }) {
  const [broken, setBroken] = useState(false);
  return (
    <div className={cn('flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-surface-2 text-muted', className)}>
      {src && !broken ? <img src={src} alt="" loading="lazy" className="h-full w-full object-cover" onError={() => setBroken(true)} /> : <Icon name="dumbbell" size={22} />}
    </div>
  );
}
