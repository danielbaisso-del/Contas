import { useEffect, useRef, useState, type CSSProperties } from "react";
import { formatBRL } from "@/lib/money";
import { cx } from "@/lib/utils";

export function prefersReducedMotion(): boolean {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** Posição do item na lista, lida pela classe row-in. */
export function order(index: number): CSSProperties {
  return { "--i": index } as CSSProperties;
}

/** Valor que corre do número anterior até o novo. O leitor de tela recebe só o valor final. */
export function CountUp({ cents, tone = "neutral", className }: { cents: number; tone?: "neutral" | "income" | "expense" | "auto"; className?: string }) {
  const [shown, setShown] = useState(() => (prefersReducedMotion() ? cents : 0));
  const current = useRef(shown);

  useEffect(() => {
    const from = current.current;
    if (from === cents) return;
    if (prefersReducedMotion()) {
      current.current = cents;
      setShown(cents);
      return;
    }
    const startedAt = performance.now();
    let frame = 0;
    const step = (now: number) => {
      const progress = Math.min(1, Math.max(0, (now - startedAt) / 700));
      current.current = Math.round(from + (cents - from) * (1 - (1 - progress) ** 3));
      setShown(current.current);
      if (progress < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [cents]);

  const resolved = tone === "auto" ? (cents > 0 ? "income" : cents < 0 ? "expense" : "neutral") : tone;
  return (
    <span className={cx("tabular-nums", resolved === "income" && "text-income", resolved === "expense" && "text-expense", className)}>
      <span aria-hidden="true">{formatBRL(shown)}</span>
      <span className="sr-only">{formatBRL(cents)}</span>
    </span>
  );
}

export function Skeleton() {
  return (
    <div role="status" className="space-y-4">
      <span className="sr-only">Organizando seus dados...</span>
      <div className="shimmer h-8 w-40 rounded-xl bg-line" />
      <div className="shimmer h-28 rounded-3xl bg-line" />
      <div className="shimmer h-80 rounded-3xl bg-line" />
    </div>
  );
}
