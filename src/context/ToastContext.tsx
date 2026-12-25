import { createContext, useCallback, useContext, useState, type ReactNode } from "react";
import { Check, TriangleAlert } from "lucide-react";

interface ToastItem {
  id: number;
  message: string;
  tone: "ok" | "error";
}

const ToastContext = createContext<(message: string, tone?: "ok" | "error") => void>(() => undefined);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const push = useCallback((message: string, tone: "ok" | "error" = "ok") => {
    const id = Date.now() + Math.random();
    setItems((current) => [...current, { id, message, tone }]);
    window.setTimeout(() => setItems((current) => current.filter((item) => item.id !== id)), 4200);
  }, []);
  return (
    <ToastContext.Provider value={push}>
      {children}
      <div className="fixed left-[calc(0.75rem+env(safe-area-inset-left))] right-[calc(0.75rem+env(safe-area-inset-right))] bottom-[calc(5.5rem+var(--safe-bottom))] z-[70] flex flex-col gap-2 lg:bottom-[calc(1rem+var(--safe-bottom))] lg:left-auto lg:right-4 lg:w-[min(92vw,360px)]">
        {items.map((item) => (
          <div key={item.id} role={item.tone === "error" ? "alert" : "status"} className={`toast-in flex items-center gap-3 rounded-2xl border px-4 py-3 text-sm shadow-lg ${item.tone === "error" ? "border-expense/40 bg-surface text-expense" : "border-line bg-surface text-ink"}`}>
            <span className={`pop grid h-7 w-7 shrink-0 place-items-center rounded-full ${item.tone === "error" ? "bg-expense-soft text-expense" : "bg-income text-surface"}`}>
              {item.tone === "error" ? <TriangleAlert size={15} /> : <Check size={15} strokeWidth={3} className="check-draw" />}
            </span>
            <span className="min-w-0">{item.message}</span>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  return useContext(ToastContext);
}
