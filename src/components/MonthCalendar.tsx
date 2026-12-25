import { useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { amountLines, type LaunchItem } from "@/domain/launches";
import { calendarCells, formatDateBR, formatMonthLabel, monthKey, shiftMonth } from "@/lib/dates";
import { cx } from "@/lib/utils";

const WEEK = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"];

export function MonthCalendar({ month, onMonth, selected, onSelect, today, items, highlight }: {
  month: string;
  onMonth: (month: string) => void;
  selected: string;
  onSelect: (day: string) => void;
  today: string;
  items: LaunchItem[];
  /** Dia que acabou de receber um lançamento: o quadrinho pisca uma vez. */
  highlight?: string | null;
}) {
  const cells = useMemo(() => calendarCells(month), [month]);
  const byDay = useMemo(() => {
    const days = new Map<string, LaunchItem[]>();
    for (const item of items) days.set(item.date, [...(days.get(item.date) ?? []), item]);
    return days;
  }, [items]);
  const previous = useRef(month);
  const [direction, setDirection] = useState("");
  const touch = useRef<{ x: number; y: number } | null>(null);

  if (previous.current !== month) {
    setDirection(month > previous.current ? "month-next" : "month-prev");
    previous.current = month;
  }

  return (
    <section aria-label="Calendário do mês" className="rounded-3xl border border-line bg-surface p-2 min-[360px]:p-3 sm:p-4">
      <div className="mb-3 flex items-center justify-between gap-2">
        <button className="press grid h-10 w-10 place-items-center rounded-xl border border-line" onClick={() => onMonth(shiftMonth(month, -1))} aria-label="Mês anterior"><ChevronLeft size={18} /></button>
        <div className="flex items-center gap-2">
          <span key={month} aria-live="polite" className="fade-in whitespace-nowrap font-semibold">{formatMonthLabel(month)}</span>
          {month !== monthKey(today) || selected !== today ? <button className="press min-h-9 rounded-full bg-accent/10 px-3 text-xs font-semibold text-accent" onClick={() => { onMonth(monthKey(today)); onSelect(today); }}>Hoje</button> : null}
        </div>
        <button className="press grid h-10 w-10 place-items-center rounded-xl border border-line" onClick={() => onMonth(shiftMonth(month, 1))} aria-label="Próximo mês"><ChevronRight size={18} /></button>
      </div>
      <div
        className="touch-pan-y overflow-hidden"
        onTouchStart={(event) => { const point = event.touches[0]; touch.current = point ? { x: point.clientX, y: point.clientY } : null; }}
        onTouchEnd={(event) => {
          const start = touch.current;
          const point = event.changedTouches[0];
          touch.current = null;
          if (!start || !point) return;
          const x = point.clientX - start.x;
          if (Math.abs(x) < 60 || Math.abs(x) < Math.abs(point.clientY - start.y) * 1.5) return;
          onMonth(shiftMonth(month, x < 0 ? 1 : -1));
        }}
      >
        <div className="grid grid-cols-7 gap-0.5 min-[360px]:gap-1 text-center text-xs text-muted">{WEEK.map((day) => <span key={day}>{day}</span>)}</div>
        <div key={month} className={cx("mt-2 grid grid-cols-7 gap-0.5 min-[360px]:gap-1", direction)}>
          {cells.map((cell) => {
            const found = byDay.get(cell.iso) ?? [];
            const packed: { id: string; lines: string[]; income: boolean }[] = [];
            let used = 0;
            let hidden = 0;
            for (const [index, item] of found.entries()) {
              const lines = amountLines(item.amountCents, item.kind);
              if (used + lines.length <= 2) {
                packed.push({ id: `${index}-${item.id}`, lines, income: item.kind === "income" });
                used += lines.length;
              } else hidden += 1;
            }
            const active = cell.iso === selected;
            return (
              <button key={cell.iso} aria-pressed={active} onClick={() => onSelect(cell.iso)} aria-label={`${formatDateBR(cell.iso)}${cell.iso === today ? ", hoje" : ""}${found.length ? `, ${found.length} lançamento${found.length > 1 ? "s" : ""}` : ""}`} className={cx("press flex min-h-[4.6rem] flex-col min-w-0 rounded-xl border px-0.5 py-1 text-left min-[400px]:rounded-2xl min-[400px]:px-1 sm:min-h-[5.2rem] sm:p-2", active ? "border-accent bg-accent/10" : "border-transparent hover:border-line", !active && cell.inMonth && "bg-surface-2", !cell.inMonth && "opacity-40", cell.iso === highlight && "flash")}>
                <span className={cx("grid h-5 min-w-5 place-items-center self-start rounded-full px-1 text-xs", cell.iso === today && "bg-accent font-semibold text-white")}>{Number(cell.iso.slice(8))}</span>
                <span className="mt-0.5 overflow-hidden">
                  {packed.map((item) => (
                    <span key={item.id} className={cx("block text-[11px] font-semibold leading-[0.85rem] tabular-nums sm:text-xs", item.income ? "text-income" : "text-expense")}>
                      {item.lines.map((line) => <span key={line} className="block">{line}</span>)}
                    </span>
                  ))}
                  {hidden > 0 ? <span className="block whitespace-nowrap text-[10px] leading-[0.85rem] tracking-tight text-muted min-[360px]:text-[11px]">mais {hidden}</span> : null}
                </span>
              </button>
            );
          })}
        </div>
      </div>
      <p className="mt-3 text-xs leading-5 text-muted"><strong className="font-semibold text-income">+ entrou</strong> · <strong className="font-semibold text-expense">− saiu</strong> · valores arredondados. Toque no dia para ver o exato.</p>
    </section>
  );
}
