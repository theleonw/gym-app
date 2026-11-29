import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useState } from 'react';
import { LogoMark } from '@/shared/brand/Logo';

const LETTERS = 'IronPath'.split('');

/** Intro animada al abrir la app (una vez por arranque). */
export function Splash({ onDone }: { onDone: () => void }) {
  const [show, setShow] = useState(true);
  useEffect(() => {
    const t = setTimeout(() => setShow(false), 1900);
    return () => clearTimeout(t);
  }, []);
  return (
    <AnimatePresence onExitComplete={onDone}>
      {show && (
        <motion.div
          className="fixed inset-0 z-[100] flex flex-col items-center justify-center overflow-hidden bg-bg"
          exit={{ opacity: 0, scale: 1.08, filter: 'blur(6px)' }}
          transition={{ duration: 0.5, ease: [0.65, 0, 0.35, 1] }}
          onClick={() => setShow(false)}
        >
          <motion.div
            className="absolute h-[34rem] w-[34rem] rounded-full bg-accent/25 blur-3xl"
            initial={{ scale: 0.2, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ duration: 1.4, ease: [0.16, 1, 0.3, 1] }}
          />
          <div className="relative">
            <LogoMark size={104} animate />
            <motion.div
              className="absolute -inset-3 rounded-[2rem] border-2 border-accent/60"
              initial={{ scale: 0.8, opacity: 0 }}
              animate={{ scale: [0.8, 1.25], opacity: [0, 0.8, 0] }}
              transition={{ delay: 1.05, duration: 0.9, ease: 'easeOut' }}
            />
          </div>
          <div className="relative mt-7 flex text-4xl font-extrabold tracking-tight">
            {LETTERS.map((l, i) => (
              <motion.span
                key={i}
                className={i >= 4 ? 'text-ember' : ''}
                initial={{ opacity: 0, y: 18, filter: 'blur(8px)' }}
                animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
                transition={{ delay: 0.75 + i * 0.05, duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
              >
                {l}
              </motion.span>
            ))}
          </div>
          <motion.p
            className="relative mt-3 text-sm font-medium uppercase tracking-[0.3em] text-muted"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ delay: 1.25, duration: 0.5 }}
          >
            Forja tu progreso
          </motion.p>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
