import { ChevronLeft, ChevronRight } from "lucide-react";
import { useState } from "react";
import type { WorkState } from "@/components/ponto/useWork";
import { formatBalance, formatDuration, summarizeMonth, totalBalance } from "@/domain/workday";
import { formatMonthLabel } from "@/lib/dates";
import { cx } from "@/lib/utils";

export function MonthsPanel({ today, work, onOpen }: { today: string; work: WorkState; onOpen: (month: string) => void }) {
  const [year, setYear] = useState(Number(today.slice(0, 4)));
  const months = Array.from({ length: 12 }, (_, index) => {
    const month = `${year}-${String(index + 1).padStart(2, "0")}`;
    return { month, ...summarizeMonth(month, work.days, work.settings, today) };
  });
  const most = Math.max(1, ...months.map((item) => item.workedMinutes));
  const balance = totalBalance(work.days, work.settings);

  return (
    <div className="space-y-4">
      <section className="rounded-3xl border border-line bg-surface p-5 text-center">
        <p className="text-sm text-muted">Seu saldo de horas até agora</p>
        <p className={cx("ponto-pop mt-1 text-4xl font-semibold", balance > 0 && "text-income", balance < 0 && "text-expense")}>{formatBalance(balance)}</p>
        <p className="mt-2 text-xs leading-5 text-muted">Soma as horas extras e desconta as horas a menos de todos os dias completos. É uma conta sua, para conferir com o papel da empresa.</p>
      </section>
      <section className="rounded-3xl border border-line bg-surface p-4">
        <div className="flex items-center justify-between">
          <button className="grid h-11 w-11 place-items-center" onClick={() => setYear(year - 1)} aria-label="Ano anterior"><ChevronLeft size={20} /></button>
          <h2 className="text-lg font-semibold">{year}</h2>
          <button className="grid h-11 w-11 place-items-center" onClick={() => setYear(year + 1)} aria-label="Próximo ano"><ChevronRight size={20} /></button>
        </div>
        <div key={year} className="ponto-in mt-2 space-y-1">
          {months.map((item) => (
            <button key={item.month} onClick={() => onOpen(item.month)} className={cx("ponto-press block w-full rounded-2xl px-3 py-2.5 text-left hover:bg-surface-2", item.month === today.slice(0, 7) && "bg-accent/5")}>
              <span className="flex items-baseline justify-between gap-2 text-sm">
                <span className="font-medium">{formatMonthLabel(item.month).split(" ")[0]}</span>
                {item.workedDays || item.daysOff ? <span className="tabular-nums"><strong>{formatDuration(item.workedMinutes)}</strong> <span className={cx("ml-1 text-xs", item.balanceMinutes > 0 ? "text-income" : item.balanceMinutes < 0 ? "text-expense" : "text-muted")}>{formatBalance(item.balanceMinutes)}</span></span> : <span className="text-xs text-muted">Sem registro</span>}
              </span>
              <span className="mt-1.5 block h-2 overflow-hidden rounded-full bg-surface-2"><span className="ponto-bar block h-full rounded-full bg-accent" style={{ width: `${(item.workedMinutes / most) * 100}%` }} /></span>
              {item.workedDays || item.daysOff ? <span className="mt-1 block text-xs text-muted">{item.workedDays} {item.workedDays === 1 ? "dia trabalhado" : "dias trabalhados"}, {item.daysOff} de folga{item.pending.length ? `, ${item.pending.length} para preencher` : ""}</span> : null}
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}
