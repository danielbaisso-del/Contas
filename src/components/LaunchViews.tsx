import { ArrowDownLeft, ArrowUpRight, Check, Plus, Trash2, X } from "lucide-react";
import { useState } from "react";
import { CountUp, order } from "@/components/motion";
import { Button, MoneyText } from "@/components/ui";
import { dayLabel, explainTotals, periodTotals } from "@/domain/explain";
import type { LaunchItem } from "@/domain/launches";
import { formatDateBR } from "@/lib/dates";
import { formatBRL } from "@/lib/money";
import { cx } from "@/lib/utils";

/** No grupo, cada lançamento tem dono e só o próprio pode ser alterado. */
export type ViewItem = LaunchItem & { person?: string; mine?: boolean };

export function KindIcon({ kind }: { kind: "income" | "expense" }) {
  const Icon = kind === "income" ? ArrowDownLeft : ArrowUpRight;
  return <span aria-hidden="true" className={cx("grid h-9 w-9 shrink-0 place-items-center rounded-full", kind === "income" ? "bg-income-soft text-income" : "bg-expense-soft text-expense")}><Icon size={17} /></span>;
}

export function PeriodSummary({ title = "Resumo do mês", items, note }: { title?: string; items: LaunchItem[]; note?: string }) {
  const totals = periodTotals(items);
  const peak = Math.max(totals.inCents, totals.outCents);
  const short = totals.leftCents < 0;
  const rows = [
    { label: "Entrou", cents: totals.inCents, tone: "income" as const, bar: "bg-income" },
    { label: "Saiu", cents: totals.outCents, tone: "expense" as const, bar: "bg-expense" },
  ];
  return (
    <section aria-label={title} className="rounded-3xl border border-line bg-surface p-4">
      <h2 className="mb-3 font-semibold">{title}</h2>
      <div className="space-y-3">
        {rows.map((row) => (
          <div key={row.label}>
            <div className="flex items-baseline justify-between gap-3 text-sm"><span className="text-muted">{row.label}</span><CountUp cents={row.cents} tone={row.tone} className="font-semibold" /></div>
            <div className="mt-1.5 h-2.5 overflow-hidden rounded-full bg-line">
              {row.cents ? <div className={cx("grow-x h-full rounded-full transition-[width] duration-700", row.bar)} style={{ width: `${Math.max(2, (row.cents / peak) * 100)}%` }} /> : null}
            </div>
          </div>
        ))}
        <div className="flex items-baseline justify-between gap-3 border-t border-line pt-3">
          <span className="font-medium">{short ? "Faltou" : "Sobrou"}</span>
          <CountUp cents={Math.abs(totals.leftCents)} tone={short ? "expense" : "income"} className="text-xl font-semibold" />
        </div>
      </div>
      <p className="mt-2 text-sm leading-6">{explainTotals(totals)}</p>
      {note ? <p className="mt-1 text-xs leading-5 text-muted">{note}</p> : null}
    </section>
  );
}

function signed(item: LaunchItem) {
  return item.kind === "income" ? item.amountCents : -item.amountCents;
}

function Amount({ item, onEdit }: { item: ViewItem; onEdit: (item: ViewItem) => void }) {
  const money = <MoneyText cents={signed(item)} tone="auto" />;
  if (item.mine === false) return <span className="shrink-0 text-sm font-semibold">{money}</span>;
  return <button className="press ml-auto min-h-10 shrink-0 rounded-lg px-1 text-right text-sm font-semibold underline decoration-dotted decoration-1 underline-offset-4" onClick={() => onEdit(item)} aria-label={`Alterar ${item.name}, ${formatBRL(item.amountCents)}`}>{money}</button>;
}

export function DayPanel({ day, today, items, leaving, onStart, onEdit, onRemove }: {
  day: string;
  today: string;
  items: ViewItem[];
  leaving: string | null;
  onStart: (kind: "income" | "expense") => void;
  onEdit: (item: ViewItem) => void;
  onRemove: (item: ViewItem) => void;
}) {
  return (
    <section aria-label="Dia escolhido" className="rounded-3xl border border-line bg-surface p-4">
      <h2 key={day} className="fade-in font-semibold">{dayLabel(day, today)}</h2>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <Button className="min-h-11" onClick={() => onStart("expense")}><ArrowUpRight size={16} /> Gastei</Button>
        <Button className="min-h-11" variant="secondary" onClick={() => onStart("income")}><ArrowDownLeft size={16} /> Recebi</Button>
      </div>
      <div key={`lista-${day}`} className="mt-3 divide-y divide-line">
        {items.length ? items.map((item, index) => (
          <div key={`${item.person ?? ""}-${item.id}`} className={cx("flex flex-wrap items-center gap-x-2 gap-y-0 py-2.5 min-[360px]:gap-x-3", leaving === item.id ? "row-out" : "row-in")} style={order(index)}>
            <KindIcon kind={item.kind} />
            <div className="min-w-[4.5rem] flex-1">
              <span className="line-clamp-2 text-sm font-medium [overflow-wrap:anywhere]">{item.name}</span>
              <span className="text-xs text-muted">{item.person ? `${item.person} · ` : ""}{item.kind === "income" ? "Entrou" : "Saiu"}</span>
            </div>
            <div className="ml-auto flex shrink-0 items-center gap-1">
              <Amount item={item} onEdit={onEdit} />
              {item.synthetic || item.mine === false ? null : <button className="press grid h-10 w-10 shrink-0 place-items-center rounded-lg text-muted" onClick={() => onRemove(item)} aria-label={`Apagar ${item.name}`}><Trash2 size={16} /></button>}
            </div>
          </div>
        )) : <p className="fade-in py-3 text-sm text-muted">Nada neste dia. Toque em Gastei ou Recebi para marcar.</p>}
      </div>
    </section>
  );
}

export function MonthStatement({ month, items, onEdit }: { month: string; items: ViewItem[]; onEdit: (item: ViewItem) => void }) {
  let running = 0;
  const rows = items.map((item) => {
    running += signed(item);
    return { item, after: running };
  });
  return (
    <section aria-label="Extrato do mês" className="rounded-3xl border border-line bg-surface p-4">
      <h2 className="font-semibold">Extrato do mês</h2>
      <p className="mt-1 text-sm leading-6 text-muted">A conta começa em zero no dia 1º. Cada linha soma ou subtrai. Toque no valor para alterar.</p>
      <div key={month} className="mt-2 divide-y divide-line">
        {rows.length ? rows.map(({ item, after }, index) => (
          <div key={`${item.person ?? ""}-${item.id}`} className="row-in flex items-center gap-3 py-2.5" style={order(index)}>
            <span className="hidden w-11 shrink-0 text-xs min-[400px]:block font-medium tabular-nums text-muted">{formatDateBR(item.date).slice(0, 5)}</span>
            <div className="min-w-0 flex-1">
              <span className="line-clamp-2 text-sm font-medium [overflow-wrap:anywhere]">{item.name}</span>
              <span className="block text-xs text-muted"><span className="min-[400px]:hidden">{formatDateBR(item.date).slice(0, 5)} · </span>{item.person ? `${item.person} · ` : ""}Ficou {formatBRL(after)}</span>
            </div>
            <Amount item={item} onEdit={onEdit} />
          </div>
        )) : <p className="py-3 text-sm text-muted">Nenhum lançamento neste mês.</p>}
      </div>
    </section>
  );
}

const STEPS_KEY = "contas-primeiros-passos";

/** Primeiros passos de quem está começando. Some quando já há um valor recebido e um gasto. */
export function FirstSteps({ hasIncome, hasExpense, hasFixed, onStart, onFixed }: { hasIncome: boolean; hasExpense: boolean; hasFixed: boolean; onStart: (kind: "income" | "expense") => void; onFixed: () => void }) {
  const [hidden, setHidden] = useState(() => {
    try {
      return localStorage.getItem(STEPS_KEY) === "1";
    } catch {
      return false;
    }
  });
  if (hidden || (hasIncome && hasExpense)) return null;
  const steps = [
    { done: hasIncome, title: "Marque o que você recebeu", text: "Salário, venda, qualquer valor que entrou.", go: () => onStart("income") },
    { done: hasExpense, title: "Marque um gasto", text: "Pode ser o último mercado ou lanche.", go: () => onStart("expense") },
    { done: hasFixed, title: "Cadastre uma conta que se repete", text: "Aluguel, internet. Você cadastra só uma vez.", go: onFixed },
  ];
  const done = steps.filter((step) => step.done).length;
  return (
    <section aria-label="Primeiros passos" className="rise rounded-3xl border border-accent bg-surface p-4">
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-semibold">Comece por aqui</h2>
        <button className="press grid h-10 w-10 place-items-center rounded-xl text-muted" aria-label="Esconder primeiros passos" onClick={() => { setHidden(true); try { localStorage.setItem(STEPS_KEY, "1"); } catch { /* volta na próxima visita */ } }}><X size={18} /></button>
      </div>
      <div className="flex items-center gap-3 text-xs text-muted">
        <div className="h-2 flex-1 overflow-hidden rounded-full bg-line"><div className="h-full rounded-full bg-accent transition-[width] duration-700" style={{ width: `${(done / steps.length) * 100}%` }} /></div>
        {done} de {steps.length}
      </div>
      <div className="mt-2">
        {steps.map((step, index) => (
          <button key={step.title} disabled={step.done} onClick={step.go} className="press row-in flex w-full items-center gap-3 rounded-2xl px-1 py-2.5 text-left" style={order(index)}>
            <span className={cx("grid h-9 w-9 shrink-0 place-items-center rounded-full", step.done ? "pop bg-income text-surface" : "bg-accent/10 text-accent")}>{step.done ? <Check size={18} strokeWidth={3} className="check-draw" /> : <Plus size={18} />}</span>
            <span className="min-w-0"><span className={cx("block text-sm font-medium", step.done && "text-muted line-through")}>{step.title}</span><span className="block text-xs text-muted">{step.done ? "Feito" : step.text}</span></span>
          </button>
        ))}
      </div>
    </section>
  );
}
