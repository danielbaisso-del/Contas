import { ChevronLeft, ChevronRight, Pencil, RotateCcw } from "lucide-react";
import { useState } from "react";
import type { WorkState } from "@/components/ponto/useWork";
import { WeekCard } from "@/components/ponto/WeekCard";
import { CountUp } from "@/components/motion";
import { Button, MoneyField } from "@/components/ui";
import { useToast } from "@/context/ToastContext";
import { LOST_DAY_OFF_CENTS, formatBalance, summarizeMonth, summarizePay, totalBalance } from "@/domain/workday";
import { formatDateBR, formatMonthLabel, shiftMonth } from "@/lib/dates";
import { formatBRL } from "@/lib/money";
import { cx, errorMessage } from "@/lib/utils";
import { saveWorkAdjustment } from "@/services/workdays";

const signed = (cents: number) => `${cents < 0 ? "−" : "+"} ${formatBRL(Math.abs(cents))}`;

export function PayPanel({ month, setMonth, today, work, onEdit }: { month: string; setMonth: (month: string) => void; today: string; work: WorkState; onEdit: (workOn: string) => void }) {
  const toast = useToast();
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const year = Number(month.slice(0, 4));
  const pay = summarizePay(month, work.days, work.adjustments[month] ?? 0, today);
  const hours = totalBalance(work.days, work.settings);
  const name = formatMonthLabel(month).split(" ")[0].toLowerCase();

  function go(next: string) {
    setEditing(false);
    setMonth(next);
  }

  async function adjust(cents: number, message: string) {
    setSaving(true);
    try {
      await saveWorkAdjustment(month, cents);
      work.putAdjustment(month, cents);
      setEditing(false);
      toast(message);
    } catch (error) {
      toast(errorMessage(error), "error");
    } finally {
      setSaving(false);
    }
  }

  function save() {
    if (value == null) return toast("Digite o valor certo.", "error");
    void adjust(value - pay.calculatedCents, "Saldo alterado.");
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between rounded-2xl border border-line bg-surface">
        <button className="p-3.5" onClick={() => go(shiftMonth(month, -1))} aria-label="Mês anterior"><ChevronLeft size={20} /></button>
        <h2 className="font-semibold">{formatMonthLabel(month)}</h2>
        <button className="p-3.5" onClick={() => go(shiftMonth(month, 1))} aria-label="Próximo mês"><ChevronRight size={20} /></button>
      </div>

      <section className="rounded-3xl border border-line bg-surface p-5">
        <div className="text-center">
          <p className="text-sm text-muted">A receber em {name}</p>
          <p className="mt-1 break-words text-4xl font-semibold"><CountUp cents={pay.totalCents} tone="auto" /></p>
          <p className="mt-1 text-sm text-muted">{pay.paidDays.length ? `${pay.paidDays.length} ${pay.paidDays.length === 1 ? "dia" : "dias"} × ${formatBRL(LOST_DAY_OFF_CENTS)}` : "Nenhum dia marcado para receber folga."}</p>
        </div>
        {pay.adjustmentCents ? (
          <dl className="ponto-in mt-4 space-y-1 rounded-2xl bg-surface-2 p-3 text-sm">
            <div className="flex justify-between gap-3"><dt className="text-muted">Conta do mês</dt><dd className="tabular-nums">{formatBRL(pay.calculatedCents)}</dd></div>
            <div className="flex justify-between gap-3"><dt className="text-muted">Sua correção</dt><dd className="tabular-nums">{signed(pay.adjustmentCents)}</dd></div>
          </dl>
        ) : null}
        {editing ? (
          <form className="ponto-in mt-4 space-y-3" onSubmit={(event) => { event.preventDefault(); save(); }}>
            <MoneyField label={`Quanto você tem a receber em ${name}?`} value={value} onChange={setValue} hint="Os próximos dias marcados continuam somando em cima desse valor." />
            <div className="grid grid-cols-2 gap-2">
              <Button variant="secondary" disabled={saving} onClick={() => setEditing(false)}>Cancelar</Button>
              <Button type="submit" loading={saving}>Salvar saldo</Button>
            </div>
          </form>
        ) : (
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            <Button variant="secondary" onClick={() => { setValue(Math.max(0, pay.totalCents)); setEditing(true); }}><Pencil size={16} />Alterar saldo</Button>
            {pay.adjustmentCents ? <Button variant="ghost" loading={saving} onClick={() => void adjust(0, "Voltou ao valor calculado.")}><RotateCcw size={16} />Voltar à conta</Button> : null}
          </div>
        )}
      </section>

      <section className="rounded-3xl border border-line bg-surface p-4">
        <h3 className="font-semibold">Como o mês chega nesse valor</h3>
        <p className="mt-1 text-sm leading-6 text-muted">Cada dia marcado como receber folga soma {formatBRL(LOST_DAY_OFF_CENTS)}. Folga, feriado, férias e atestado não somam.</p>
        <div className="mt-3 divide-y divide-line">
          {pay.paidDays.length ? pay.paidDays.map((date) => (
            <button key={date} type="button" onClick={() => onEdit(date)} className="flex w-full items-center justify-between gap-3 py-2.5 text-left">
              <span className="text-sm">{formatDateBR(date)} · receber folga</span>
              <span className="text-sm font-semibold tabular-nums text-income">+ {formatBRL(LOST_DAY_OFF_CENTS)}</span>
            </button>
          )) : <p className="py-2 text-sm text-muted">Abra um dia trabalhado e marque Receber folga.</p>}
        </div>
        <p className="mt-2 flex justify-between gap-3 text-sm font-semibold"><span>Conta do mês</span><span className="tabular-nums">{formatBRL(pay.calculatedCents)}</span></p>
      </section>

      <div key={month} className="space-y-3">
        {pay.weeks.map((week) => <WeekCard key={week.start} week={week} today={today} work={work} onEdit={onEdit} />)}
      </div>

      <section className="rounded-3xl border border-line bg-surface p-5 text-center">
        <p className="text-sm text-muted">Seu saldo de horas, de todos os meses</p>
        <p className={cx("mt-1 text-3xl font-semibold", hours > 0 && "text-income", hours < 0 && "text-expense")}>{formatBalance(hours)}</p>
        <p className="mt-2 text-xs leading-5 text-muted">Conta só os dias com horários completos. É separado do valor das folgas.</p>
      </section>

      <section className="rounded-3xl border border-line bg-surface p-4">
        <div className="flex items-center justify-between">
          <button className="grid h-11 w-11 place-items-center" onClick={() => go(`${year - 1}${month.slice(4)}`)} aria-label="Ano anterior"><ChevronLeft size={20} /></button>
          <h2 className="text-lg font-semibold">Meses de {year}</h2>
          <button className="grid h-11 w-11 place-items-center" onClick={() => go(`${year + 1}${month.slice(4)}`)} aria-label="Próximo ano"><ChevronRight size={20} /></button>
        </div>
        <div className="mt-2 space-y-1">
          {Array.from({ length: 12 }, (_, index) => {
            const key = `${year}-${String(index + 1).padStart(2, "0")}`;
            const item = summarizeMonth(key, work.days, work.settings, today);
            const total = summarizePay(key, work.days, work.adjustments[key] ?? 0, today).totalCents;
            const used = item.workedDays + item.daysOff + item.otherDays > 0 || total !== 0;
            return (
              <button key={key} aria-pressed={key === month} onClick={() => { go(key); window.scrollTo({ top: 0, behavior: "smooth" }); }} className={cx("ponto-press flex w-full items-center justify-between gap-3 rounded-2xl px-3 py-2.5 text-left", key === month && "bg-accent/10")}>
                <span className="min-w-0">
                  <span className="block text-sm font-medium">{formatMonthLabel(key).split(" ")[0]}</span>
                  <span className="block text-xs text-muted">{used ? `${item.workedDays} trabalhados, ${item.daysOff} ${item.daysOff === 1 ? "folga" : "folgas"}${item.extraMinutes || item.missingMinutes ? `, ${formatBalance(item.balanceMinutes)}` : ""}` : "Nada marcado"}</span>
                </span>
                <span className={cx("shrink-0 text-sm font-semibold tabular-nums", total > 0 ? "text-income" : total < 0 ? "text-expense" : "text-muted")}>{formatBRL(total)}</span>
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
}
