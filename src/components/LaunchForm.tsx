import { useState, type ReactNode } from "react";
import { ArrowDownLeft, ArrowUpRight, Check, Minus, Plus } from "lucide-react";
import { Button, DateBRField, Input, Modal, MoneyField } from "@/components/ui";
import { useFinance } from "@/context/FinanceContext";
import { useToast } from "@/context/ToastContext";
import { dayLabel, nameSuggestions } from "@/domain/explain";
import { plainName, type LaunchItem } from "@/domain/launches";
import { addDays, formatDateBR } from "@/lib/dates";
import { formatBRL, splitAmount } from "@/lib/money";
import { cx, errorMessage } from "@/lib/utils";
import { saveSimpleLaunch, updateOpening } from "@/services/simpleSave";

type Kind = "income" | "expense";
type Problem = "name" | "amount" | null;

const chip = "press min-h-10 rounded-full border px-3 text-sm";

function Question({ done, title, error, children }: { done: boolean; title: string; error?: string | null; children: ReactNode }) {
  return (
    <fieldset className={cx("min-w-0", error && "shake")}>
      <legend className="mb-2 flex items-center gap-2 text-sm font-semibold">
        <span aria-hidden="true" className={cx("grid h-5 w-5 place-items-center rounded-full border-2 transition-colors", done ? "border-income bg-income text-surface" : "border-line")}>{done ? <Check size={12} strokeWidth={4} className="check-draw" /> : null}</span>
        {title}
      </legend>
      {children}
      {error ? <p role="alert" className="mt-1.5 text-sm text-expense">{error}</p> : null}
    </fieldset>
  );
}

export function LaunchForm({ kind: initialKind, date: initialDate, item, items, onClose, onSaved }: {
  kind: Kind;
  date: string;
  /** Lançamento em alteração. Sem ele, o formulário cria um novo. */
  item?: LaunchItem | null;
  /** Lançamentos da pessoa, usados para sugerir nomes. */
  items: LaunchItem[];
  onClose: () => void;
  onSaved: (date: string) => Promise<void>;
}) {
  const { data, today } = useFinance();
  const toast = useToast();
  const [kind, setKind] = useState<Kind>(item?.kind ?? initialKind);
  const [name, setName] = useState(item ? plainName(item.name) : "");
  const [amount, setAmount] = useState<number | null>(item?.amountCents ?? null);
  const [date, setDate] = useState(item?.date ?? initialDate);
  const [parts, setParts] = useState(1);
  const [problem, setProblem] = useState<Problem>(null);
  const [saving, setSaving] = useState(false);
  const income = kind === "income";
  const quickDays = [...new Set([initialDate, today, addDays(today, -1)])];
  const [otherDay, setOtherDay] = useState(!quickDays.includes(date));
  const named = name.trim().length >= 2;
  const priced = Boolean(amount && amount > 0);
  const share = parts > 1 && amount ? splitAmount(amount, parts)[0] ?? 0 : 0;

  async function save() {
    if (!named) return setProblem("name");
    if (!amount || amount <= 0) return setProblem("amount");
    setProblem(null);
    setSaving(true);
    try {
      if (item?.synthetic && item.accountId) await updateOpening(item.accountId, amount, date);
      else await saveSimpleLaunch({ kind, name: name.trim(), amountCents: amount, occurredOn: date, installments: item ? 1 : parts, id: item?.id, current: data.transactions.find((entry) => entry.id === item?.id) }, data.accounts);
    } catch (error) {
      toast(errorMessage(error), "error");
      setSaving(false);
      return;
    }
    toast(parts > 1 && !item ? `${parts} parcelas marcadas no calendário.` : `${name.trim()} marcado no calendário.`);
    onClose();
    await onSaved(date);
  }

  return (
    <Modal title={item ? "Alterar lançamento" : income ? "Quanto entrou?" : "Quanto saiu?"} onClose={onClose}>
      <form className="space-y-5" noValidate onSubmit={(event) => { event.preventDefault(); void save(); }}>
        {item?.synthetic ? null : (
          <div className="relative grid grid-cols-2 rounded-2xl bg-surface-2 p-1" role="group" aria-label="Tipo">
            <span aria-hidden="true" className={cx("absolute inset-y-1 left-1 w-[calc(50%-0.25rem)] rounded-xl transition-transform duration-200", income ? "translate-x-full bg-income-soft" : "bg-expense-soft")} />
            <button type="button" aria-pressed={!income} className={cx("relative inline-flex min-h-11 items-center justify-center gap-2 rounded-xl text-sm font-medium", income ? "text-muted" : "text-expense")} onClick={() => setKind("expense")}><ArrowUpRight size={16} /> Gastei</button>
            <button type="button" aria-pressed={income} className={cx("relative inline-flex min-h-11 items-center justify-center gap-2 rounded-xl text-sm font-medium", income ? "text-income" : "text-muted")} onClick={() => setKind("income")}><ArrowDownLeft size={16} /> Recebi</button>
          </div>
        )}
        <Question done={named} title={income ? "De onde veio?" : "Com o que foi?"} error={problem === "name" ? "Escreva um nome com pelo menos 2 letras." : null}>
          <Input aria-label="Nome" value={name} onChange={(event) => { setName(event.target.value); setProblem(null); }} readOnly={item?.synthetic} placeholder={income ? "Exemplo: Salário" : "Exemplo: Mercado"} />
          {item ? null : (
            <div className="mt-2 flex flex-wrap gap-2">
              {nameSuggestions(items, kind).map((suggestion) => <button key={suggestion} type="button" className={cx(chip, "max-w-[12rem] truncate", name === suggestion ? "border-accent bg-accent/10 text-accent" : "border-line")} onClick={() => { setName(suggestion); setProblem(null); }}>{suggestion}</button>)}
            </div>
          )}
        </Question>
        <Question done={priced} title={parts > 1 ? "Quanto foi no total?" : "Quanto foi?"} error={problem === "amount" ? "Escreva um valor maior que zero. Exemplo: 80 ou 80,50." : null}>
          <MoneyField label="Valor em reais" value={amount} onChange={(value) => { setAmount(value); if (value) setProblem(null); }} />
        </Question>
        <Question done title="Quando?">
          <div className="flex flex-wrap gap-2">
            {quickDays.map((day) => <button key={day} type="button" aria-pressed={!otherDay && date === day} className={cx(chip, !otherDay && date === day ? "border-accent bg-accent/10 text-accent" : "border-line")} onClick={() => { setDate(day); setOtherDay(false); }}>{dayLabel(day, today)}</button>)}
            <button type="button" aria-pressed={otherDay} className={cx(chip, otherDay ? "border-accent bg-accent/10 text-accent" : "border-line")} onClick={() => setOtherDay(true)}>Outro dia</button>
          </div>
          {otherDay ? <div className="rise mt-3"><DateBRField label="Data" value={date} onChange={setDate} /></div> : null}
        </Question>
        {item ? null : (
          <Question done title="Em quantas vezes?">
            <div className="flex items-center gap-3">
              <button type="button" className="press grid h-11 w-11 place-items-center rounded-xl border border-line" disabled={parts === 1} aria-label="Menos uma parcela" onClick={() => setParts(parts - 1)}><Minus size={16} /></button>
              <Input aria-label="Parcelas" inputMode="numeric" className="!w-16 text-center" value={parts} onChange={(event) => setParts(Math.min(48, Math.max(1, Number(event.target.value.replace(/\D/g, "")) || 1)))} />
              <button type="button" className="press grid h-11 w-11 place-items-center rounded-xl border border-line" disabled={parts === 48} aria-label="Mais uma parcela" onClick={() => setParts(parts + 1)}><Plus size={16} /></button>
              <span className="text-sm text-muted">{parts === 1 ? "À vista" : share ? `${parts} vezes de ${formatBRL(share)}` : `${parts} meses seguidos`}</span>
            </div>
          </Question>
        )}
        {named && priced && amount ? (
          <p className={cx("pop rounded-2xl px-4 py-3 text-sm leading-6", income ? "bg-income-soft" : "bg-expense-soft")}>
            <strong className={income ? "text-income" : "text-expense"}>{income ? "+" : "−"} {formatBRL(parts > 1 ? share : amount)}</strong> de {name.trim()}. {parts > 1 ? `Um por mês, ${parts} vezes, a partir de ${formatDateBR(date)}` : dayLabel(date, today)}.
          </p>
        ) : null}
        <Button type="submit" className="min-h-12 w-full" loading={saving}>{item ? "Salvar alteração" : "Salvar"}</Button>
      </form>
    </Modal>
  );
}
