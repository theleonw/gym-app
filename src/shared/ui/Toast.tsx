import {
  createContext,
  useCallback,
  useContext,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { AnimatePresence, motion } from "motion/react";
import { createPortal } from "react-dom";
import { toAppError } from "@/core/errors/app-error";
import { cn } from "./cn";

type Tone = "info" | "success" | "error";
interface ToastItem {
  id: number;
  message: string;
  tone: Tone;
}
interface ToastApi {
  show: (message: string, tone?: Tone) => void;
  error: (err: unknown) => void;
  success: (message: string) => void;
}

const ToastContext = createContext<ToastApi | null>(null);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const seq = useRef(0);
  const show = useCallback((message: string, tone: Tone = "info") => {
    const id = ++seq.current;
    setItems((prev) => [...prev.slice(-2), { id, message, tone }]);
    setTimeout(
      () => setItems((prev) => prev.filter((t) => t.id !== id)),
      tone === "error" ? 5000 : 3000,
    );
  }, []);
  const api: ToastApi = {
    show,
    success: (m) => show(m, "success"),
    error: (err) => show(toAppError(err).userMessage, "error"),
  };
  return (
    <ToastContext.Provider value={api}>
      {children}
      {createPortal(
        <div className="pointer-events-none fixed inset-x-0 top-0 z-[60] flex flex-col items-center gap-2 p-4 pt-[calc(env(safe-area-inset-top)+12px)]">
          <AnimatePresence initial={false}>
            {items.map((t) => (
              <motion.div
                key={t.id}
                role="status"
                layout
                initial={{ opacity: 0, y: -24, scale: 0.92 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -16, scale: 0.95 }}
                transition={{ type: "spring", stiffness: 460, damping: 32 }}
                className={cn(
                  "pointer-events-auto max-w-md rounded-2xl px-4 py-3 text-sm font-semibold shadow-[0_12px_32px_-8px_rgb(0_0_0/0.6)]",
                  t.tone === "error" && "bg-danger text-black",
                  t.tone === "success" && "bg-success text-black",
                  t.tone === "info" && "glass text-text ring-1 ring-white/10",
                )}
              >
                {t.message}
              </motion.div>
            ))}
          </AnimatePresence>
        </div>,
        document.body,
      )}
    </ToastContext.Provider>
  );
}

export function useToast(): ToastApi {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error("useToast fuera de ToastProvider");
  return ctx;
}
