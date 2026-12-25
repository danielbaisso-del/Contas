import { useEffect, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { InstallCard } from "@/components/InstallApp";
import { LaunchForm } from "@/components/LaunchForm";
import { DayPanel, FirstSteps, MonthStatement, PeriodSummary } from "@/components/LaunchViews";
import { MonthCalendar } from "@/components/MonthCalendar";
import { CountUp } from "@/components/motion";
import { PageIntro } from "@/components/PageIntro";
import { BalanceScene, DayScene, FormScene, VoiceScene } from "@/components/scenes";
import { useConfirm } from "@/components/ui";
import { useFinance } from "@/context/FinanceContext";
import { useToast } from "@/context/ToastContext";
import { launchItems, type LaunchItem } from "@/domain/launches";
import { totalBalance } from "@/finance/engine";
import { monthKey } from "@/lib/dates";
import { errorMessage } from "@/lib/utils";
import { deleteInstallmentGroup, moveToTrash } from "@/services/data";

const INTRO = [
  { title: "Cada dia tem seu quadrinho", text: "Toque em um dia. O que saiu aparece em vermelho, com sinal de menos. O que entrou aparece em verde, com sinal de mais.", scene: <DayScene /> },
  { title: "Marcar leva poucos segundos", text: "Toque em Gastei ou Recebi, diga o que foi, quanto e quando. Se parcelou, o valor é dividido pelos próximos meses.", scene: <FormScene /> },
  { title: "O mês se explica sozinho", text: "O que entrou menos o que saiu é o que sobra. O Saldo atual é diferente: soma só o que já foi pago ou recebido, de todos os meses.", scene: <BalanceScene /> },
  { title: "Prefere falar?", text: "Toque no botão azul redondo e diga o que gastou ou recebeu, com o valor e o dia.", scene: <VoiceScene /> },
];

type FormState = { kind: "income" | "expense"; item?: LaunchItem };

function validDay(day: string | null): day is string {
  return Boolean(day && /^\d{4}-\d{2}-\d{2}$/.test(day));
}

function requestedKind(value: string | null): FormState | null {
  return value === "recebido" ? { kind: "income" } : value === "gasto" ? { kind: "expense" } : null;
}

export function HomePage() {
  const { data, today, refresh } = useFinance();
  const toast = useToast();
  const navigate = useNavigate();
  const { confirm, dialog } = useConfirm();
  const [params, setParams] = useSearchParams();
  const requestedDay = params.get("dia");
  const initialDay = validDay(requestedDay) ? requestedDay : today;
  const [month, setMonth] = useState(monthKey(initialDay));
  const [selected, setSelected] = useState(initialDay);
  const [form, setForm] = useState<FormState | null>(() => requestedKind(params.get("novo")));
  const [saved, setSaved] = useState<string | null>(null);
  const [leaving, setLeaving] = useState<string | null>(null);
  const items = useMemo(() => launchItems(data), [data]);
  const monthItems = items.filter((item) => item.date.startsWith(month));

  useEffect(() => {
    const day = params.get("dia");
    if (validDay(day)) {
      setSelected(day);
      setMonth(monthKey(day));
    }
    const next = requestedKind(params.get("novo"));
    if (next) setForm(next);
  }, [params]);

  function closeForm() {
    setForm(null);
    if (params.get("novo")) {
      params.delete("novo");
      setParams(params, { replace: true });
    }
  }

  async function afterSave(date: string) {
    setSelected(date);
    setMonth(monthKey(date));
    await refresh();
    setSaved(date);
    window.setTimeout(() => setSaved(null), 1000);
  }

  async function remove(item: LaunchItem) {
    if (item.synthetic) return;
    if (!(await confirm(item.groupId ? `Apagar todas as parcelas de ${item.name}? Elas vão para a lixeira.` : `Apagar ${item.name}? Vai para a lixeira e dá para trazer de volta.`))) return;
    try {
      if (item.groupId) await deleteInstallmentGroup(item.groupId);
      else await moveToTrash(item.id, data.transactions.find((entry) => entry.id === item.id)?.notes ?? null);
      setLeaving(item.id);
      toast("Foi para a lixeira. Dá para reativar por lá.");
      await refresh();
    } catch (error) {
      toast(errorMessage(error), "error");
    } finally {
      setLeaving(null);
    }
  }

  return (
    <div>
      <PageIntro id="calendario" title="Calendário" steps={INTRO} />
      <div className="space-y-4">
        <InstallCard />
        <FirstSteps hasIncome={items.some((item) => item.kind === "income")} hasExpense={items.some((item) => item.kind === "expense")} hasFixed={data.recurrences.some((item) => item.status !== "cancelled")} onStart={(kind) => setForm({ kind })} onFixed={() => navigate("/compromissos")} />
        <section aria-label="Saldo atual" className="flex flex-wrap items-baseline justify-between gap-x-4 rounded-3xl border border-line bg-surface p-4">
          <div>
            <h2 className="text-sm font-medium">Saldo atual</h2>
            <p className="text-xs leading-5 text-muted">O que já entrou menos o que já saiu, até hoje.</p>
          </div>
          <CountUp cents={totalBalance(data.accounts, data.transactions, today)} tone="auto" className="text-2xl font-semibold" />
        </section>
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)] xl:items-start">
          <MonthCalendar month={month} onMonth={setMonth} selected={selected} onSelect={setSelected} today={today} items={items} highlight={saved} />
          <div className="space-y-4">
            <DayPanel day={selected} today={today} items={items.filter((item) => item.date === selected)} leaving={leaving} onStart={(kind) => setForm({ kind })} onEdit={(item) => setForm({ kind: item.kind, item })} onRemove={(item) => void remove(item)} />
            <PeriodSummary items={monthItems} note="Conta tudo o que está marcado neste mês, até o que ainda não venceu. Por isso pode ser diferente do saldo atual." />
          </div>
        </div>
        <MonthStatement month={month} items={monthItems} onEdit={(item) => setForm({ kind: item.kind, item })} />
      </div>
      {form ? <LaunchForm key={form.item?.id ?? form.kind} kind={form.kind} item={form.item} date={selected} items={items} onClose={closeForm} onSaved={afterSave} /> : null}
      {dialog}
    </div>
  );
}
