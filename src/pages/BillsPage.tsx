import { useState, type FormEvent } from "react";
import { Bell, Check, ChevronDown, Plus, Repeat, Trash2 } from "lucide-react";
import { KindIcon } from "@/components/LaunchViews";
import { order } from "@/components/motion";
import { PageIntro } from "@/components/PageIntro";
import { BellScene, PaidScene, RepeatScene } from "@/components/scenes";
import { Button, EmptyState, Field, Input, Modal, MoneyField, MoneyText, Select, useConfirm } from "@/components/ui";
import { useFinance } from "@/context/FinanceContext";
import { useToast } from "@/context/ToastContext";
import { DUE_GROUPS, dueGroup, dueLabel, type DueGroupKey } from "@/domain/explain";
import { invoiceTotal } from "@/finance/engine";
import { generationWindow, recurrenceDates } from "@/finance/recurrence";
import { formatDateBR } from "@/lib/dates";
import { FREQUENCIES, frequencyLabel, frequencyValue, parseFrequency } from "@/lib/labels";
import { formatBRL } from "@/lib/money";
import { enableDueNotices, dueNoticesEnabled } from "@/lib/dueNotice";
import { cx, errorMessage } from "@/lib/utils";
import { moveToTrash, payInvoice, saveRecurrence, saveTransaction, setRecurrenceStatus } from "@/services/data";
import { ensureWallet } from "@/services/simpleSave";
import type { Recurrence, Transaction } from "@/types/models";

const INTRO = [
  { title: "Cadastre uma vez só", text: "Aluguel, internet, salário. Você diz o valor e o dia, e o Contas repete nos próximos meses.", scene: <RepeatScene /> },
  { title: "Pagou? É só um toque", text: "Toque em Paguei ou Recebi. A conta sai desta lista e o valor entra no saldo.", scene: <PaidScene /> },
  { title: "Peça um lembrete", text: "Toque em Avisar no celular. No dia da conta, o aviso aparece quando você abre o Contas.", scene: <BellScene /> },
];

interface OpenBill {
  id: string;
  title: string;
  detail: string;
  when: string;
  cents: number;
  income: boolean;
  settle: () => Promise<boolean>;
  trash: (() => Promise<void>) | null;
}

export function BillsPage() {
  const { data, today, refresh } = useFinance();
  const toast = useToast();
  const { confirm, dialog } = useConfirm();
  const [paying, setPaying] = useState<string | null>(null);
  const [expanded, setExpanded] = useState(false);
  const bills = data.transactions
    .filter((item) => (item.type === "income" && item.status !== "received") || (item.type === "expense" && !item.creditCardId && item.status !== "paid"))
    .sort((a, b) => (a.dueOn || a.occurredOn).localeCompare(b.dueOn || b.occurredOn));
  const invoices = data.invoices
    .filter((invoice) => invoice.status !== "paid" && invoiceTotal(invoice.id, data.transactions) > 0)
    .sort((a, b) => a.dueOn.localeCompare(b.dueOn));

  async function settle(item: Transaction): Promise<boolean> {
    const income = item.type === "income";
    await saveTransaction({
      description: item.description,
      amountCents: item.amountCents,
      type: item.type,
      occurredOn: today,
      dueOn: item.dueOn ?? item.occurredOn,
      status: income ? "received" : "paid",
      categoryId: item.categoryId,
      accountId: item.accountId,
      paymentMethod: item.paymentMethod,
      notes: item.notes,
    }, item.id);
    toast(income ? "Marcado como recebido. O valor entra no saldo." : "Marcado como pago. O valor sai do saldo.");
    return true;
  }

  async function settleInvoice(id: string, name: string, cents: number): Promise<boolean> {
    if (!(await confirm(`Marcar a fatura ${name} de ${formatBRL(cents)} como paga hoje? O valor sai do saldo.`))) return false;
    await payInvoice(id, await ensureWallet(data.accounts), today);
    toast("Fatura paga. O valor sai do saldo.");
    return true;
  }

  async function run(bill: OpenBill) {
    try {
      if (!(await bill.settle())) return;
      setPaying(bill.id);
      await refresh();
    } catch (error) {
      toast(errorMessage(error), "error");
    } finally {
      setPaying(null);
    }
  }

  async function discard(bill: OpenBill) {
    if (!bill.trash) return;
    try {
      await bill.trash();
      toast("Foi para a lixeira.");
      await refresh();
    } catch (error) {
      toast(errorMessage(error), "error");
    }
  }

  const open: OpenBill[] = [
    ...bills.map((item) => ({
      id: item.id,
      title: item.description,
      detail: item.type === "income" ? "A receber" : "A pagar",
      when: item.dueOn || item.occurredOn,
      cents: item.amountCents,
      income: item.type === "income",
      settle: () => settle(item),
      trash: () => moveToTrash(item.id, item.notes),
    })),
    ...invoices.map((invoice) => {
      const name = data.cards.find((item) => item.id === invoice.creditCardId)?.name ?? "do cartão";
      const cents = invoiceTotal(invoice.id, data.transactions);
      return { id: invoice.id, title: `Fatura ${name}`, detail: "A pagar", when: invoice.dueOn, cents, income: false, settle: () => settleInvoice(invoice.id, name, cents), trash: null };
    }),
  ].sort((a, b) => a.when.localeCompare(b.when));
  const groups = new Map<DueGroupKey, OpenBill[]>();
  for (const bill of open) {
    const key = dueGroup(bill.when, today);
    groups.set(key, [...(groups.get(key) ?? []), bill]);
  }

  async function notices() {
    const ok = await enableDueNotices();
    toast(ok || dueNoticesEnabled() ? "Aviso ligado. No dia da conta, o celular mostra a notificação ao abrir o Contas." : "O navegador não permitiu o aviso.", ok ? "ok" : "error");
  }

  return (
    <div>
      <PageIntro id="contas-fixas" title="Contas fixas" steps={INTRO} />
      <FixedBills />
      <div className="mb-3 mt-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">O que falta pagar e receber</h2>
          <p className="text-sm text-muted">A mais urgente vem primeiro.</p>
        </div>
        <Button variant="secondary" onClick={() => void notices()}><Bell size={16} /> Avisar no celular</Button>
      </div>
      {!open.length ? <EmptyState title="Tudo em dia" text="Nenhuma conta esperando pagamento. Quando uma conta fixa tiver data para vencer, ela aparece aqui." /> : null}
      <div className="space-y-4">
        {DUE_GROUPS.map(({ key, title }) => {
          const rows = groups.get(key);
          if (!rows?.length) return null;
          const count = `${rows.length} ${rows.length === 1 ? "conta" : "contas"}`;
          const folded = key === "later" && !expanded;
          return (
            <section key={key} aria-label={title} className={cx("rounded-3xl border bg-surface p-4", key === "late" ? "border-expense" : "border-line")}>
              {key === "later" ? (
                <button type="button" aria-expanded={expanded} className="flex min-h-10 w-full items-center justify-between gap-3 text-left" onClick={() => setExpanded(!expanded)}>
                  <h3 className="font-semibold">{title}</h3>
                  <span className="flex items-center gap-2 text-sm text-muted">{count}<ChevronDown size={18} className={cx("transition-transform", expanded && "rotate-180")} /></span>
                </button>
              ) : (
                <div className="flex items-center justify-between gap-3">
                  <h3 className={cx("font-semibold", key === "late" && "text-expense")}>{title}</h3>
                  <span className="text-sm text-muted">{count}</span>
                </div>
              )}
              {folded ? null : (
                <div className="mt-2 divide-y divide-line">
                  {rows.map((bill, index) => (
                    <div key={bill.id} className={cx("flex flex-wrap items-center gap-x-3 gap-y-2 py-3", paying === bill.id ? "row-out" : "row-in")} style={order(index)}>
                      <KindIcon kind={bill.income ? "income" : "expense"} />
                      <div className="min-w-[8.5rem] flex-1">
                        <p className="line-clamp-2 text-sm font-medium [overflow-wrap:anywhere]">{bill.title}</p>
                        <p className={cx("text-xs", key === "late" ? "text-expense" : "text-muted")}>{bill.detail} · {dueLabel(bill.when, today)}{key === "later" ? "" : ` · ${formatDateBR(bill.when).slice(0, 5)}`}</p>
                      </div>
                      <span className="ml-auto text-sm font-semibold"><MoneyText cents={bill.cents} tone={bill.income ? "income" : "expense"} /></span>
                      <div className="ml-12 flex w-full gap-2 sm:ml-0 sm:w-auto">
                        <Button variant="secondary" className="flex-1" disabled={paying != null} onClick={() => void run(bill)}><Check size={16} /> {bill.income ? "Recebi" : "Paguei"}</Button>
                        {bill.trash ? <Button variant="ghost" className="px-3 text-muted" aria-label={`Mandar ${bill.title} para a lixeira`} onClick={() => void discard(bill)}><Trash2 size={16} /></Button> : null}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          );
        })}
      </div>
      {dialog}
    </div>
  );
}

function FixedBills() {
  const { data, refresh } = useFinance();
  const toast = useToast();
  const { confirm, dialog } = useConfirm();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Recurrence | null>(null);
  const fixed = data.recurrences.filter((item) => item.status !== "cancelled");

  async function change(item: Recurrence, status: "active" | "cancelled") {
    if (status === "cancelled" && !(await confirm(`Encerrar ${item.description}? Os próximos lançamentos vão para a lixeira.`))) return;
    try {
      await setRecurrenceStatus(item.id, status);
      await refresh();
      toast(status === "active" ? "Conta fixa retomada." : "Conta fixa encerrada. Os próximos lançamentos foram para a lixeira.");
    } catch (error) {
      toast(errorMessage(error), "error");
    }
  }

  return (
    <section className="mb-4 rounded-3xl border border-line bg-surface p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-semibold">O que se repete</h2>
          <p className="text-sm text-muted">Aluguel, internet, salário. O mesmo valor na data que você escolher.</p>
        </div>
        <Button className="w-full sm:w-auto" onClick={() => { setEditing(null); setOpen(true); }}><Plus size={16} /> Nova conta fixa</Button>
      </div>
      <div className="mt-4 space-y-2">
        {fixed.length ? fixed.map((item, index) => (
          <div key={item.id} style={order(index)} className="row-in flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line px-3 py-3">
            <span aria-hidden="true" className={cx("grid h-9 w-9 shrink-0 place-items-center rounded-full", item.status === "paused" ? "bg-line text-muted" : "bg-accent/10 text-accent")}><Repeat size={16} /></span>
            <div className="min-w-0 flex-1">
              <p className="font-medium [overflow-wrap:anywhere]">{item.description}</p>
              <p className="text-sm text-muted">{frequencyLabel(item.frequency, item.interval)} · {item.type === "income" ? "entra" : "sai"} · a partir de {formatDateBR(item.startOn)}{item.status === "paused" ? " · pausada" : ""}</p>
            </div>
            <div className="flex w-full flex-wrap items-center gap-1 sm:w-auto">
              <span className="mr-auto font-semibold sm:mr-2"><MoneyText cents={item.amountCents} tone={item.type === "income" ? "income" : "expense"} /></span>
              {item.status === "paused" ? <button type="button" className="press min-h-10 px-2 text-sm font-medium text-accent" onClick={() => void change(item, "active")}>Retomar</button> : null}
              <button type="button" className="press min-h-10 px-2 text-sm font-medium text-accent" onClick={() => { setEditing(item); setOpen(true); }}>Editar</button>
              <button type="button" className="press min-h-10 px-2 text-sm font-medium text-expense" onClick={() => void change(item, "cancelled")}>Encerrar</button>
            </div>
          </div>
        )) : <p className="text-sm text-muted">Nenhuma ainda. Comece pelo aluguel ou pela internet. Um gasto avulso continua no Calendário.</p>}
      </div>
      {open ? <FixedForm key={editing?.id ?? "nova"} recurrence={editing} onClose={() => setOpen(false)} /> : null}
      {dialog}
    </section>
  );
}

function FixedForm({ recurrence, onClose }: { recurrence: Recurrence | null; onClose: () => void }) {
  const { data, today, refresh } = useFinance();
  const toast = useToast();
  const accounts = data.accounts.filter((item) => !item.archived || item.id === recurrence?.accountId);
  const onCard = Boolean(recurrence?.creditCardId);
  const [type, setType] = useState<"income" | "expense">(recurrence?.type ?? "expense");
  const [description, setDescription] = useState(recurrence?.description ?? "");
  const [amount, setAmount] = useState<number | null>(recurrence?.amountCents ?? null);
  const [date, setDate] = useState(recurrence?.startOn ?? today);
  const [frequency, setFrequency] = useState(recurrence ? frequencyValue(recurrence.frequency, recurrence.interval) : "monthly:1");
  const [categoryId, setCategoryId] = useState(recurrence?.categoryId ?? "");
  const [accountId, setAccountId] = useState(recurrence?.accountId ?? accounts[0]?.id ?? "");
  const [busy, setBusy] = useState(false);
  const range = generationWindow(today);
  const days = date ? recurrenceDates({ ...parseFrequency(frequency), startOn: date, endOn: recurrence?.endOn ?? null, dayOfMonth: Number(date.slice(8, 10)) }, range.from, range.until) : [];

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!description.trim() || amount == null || !date) {
      toast("Preencha nome, valor e data.", "error");
      return;
    }
    setBusy(true);
    try {
      await saveRecurrence({
        description: description.trim(),
        amountCents: amount,
        type,
        categoryId: categoryId || null,
        accountId: onCard ? null : accountId || await ensureWallet(data.accounts),
        creditCardId: recurrence?.creditCardId ?? null,
        ...parseFrequency(frequency),
        startOn: date,
        endOn: recurrence?.endOn ?? null,
        paymentMethod: recurrence?.paymentMethod ?? null,
        notes: recurrence?.notes ?? null,
      }, recurrence?.id);
      toast(recurrence ? "Conta fixa atualizada. Os próximos lançamentos usam os novos dados." : "Conta fixa criada.");
      onClose();
      await refresh();
    } catch (error) {
      toast(errorMessage(error), "error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title={recurrence ? "Editar conta fixa" : "Nova conta fixa"} onClose={onClose}>
      <form className="space-y-4" onSubmit={(event) => void submit(event)}>
        {onCard ? <p className="text-sm text-muted">Esta conta é cobrada no cartão {data.cards.find((item) => item.id === recurrence?.creditCardId)?.name ?? ""} e entra na fatura.</p> : (
          <Field label="Tipo"><Select value={type} onChange={(event) => { setType(event.target.value === "income" ? "income" : "expense"); setCategoryId(""); }}><option value="expense">Gasto</option><option value="income">Recebido</option></Select></Field>
        )}
        <Field label="Nome"><Input value={description} onChange={(event) => setDescription(event.target.value)} placeholder={type === "income" ? "Exemplo: Salário" : "Exemplo: Internet"} required /></Field>
        <MoneyField label="Valor" value={amount} onChange={setAmount} />
        <Field label="Repete"><Select value={frequency} onChange={(event) => setFrequency(event.target.value)}>{FREQUENCIES.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}</Select></Field>
        <Field label="Começa em" hint="As próximas datas seguem este dia."><Input type="date" value={date} onChange={(event) => setDate(event.target.value)} required /></Field>
        {days.length ? <div className="max-h-48 overflow-y-auto rounded-2xl border border-line p-3 text-sm">{days.map((day) => <p key={day} className="flex justify-between gap-3 py-1"><span>{formatDateBR(day)}</span><span>{amount == null ? "—" : formatBRL(amount)}</span></p>)}</div> : null}
        <Field label="Categoria"><Select value={categoryId} onChange={(event) => setCategoryId(event.target.value)}><option value="">Sem categoria</option>{data.categories.filter((item) => item.kind === type).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</Select></Field>
        {!onCard && accounts.length > 1 ? <Field label="Conta"><Select value={accountId} onChange={(event) => setAccountId(event.target.value)}>{accounts.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</Select></Field> : null}
        <Button type="submit" disabled={busy}>{busy ? "Salvando..." : "Salvar"}</Button>
      </form>
    </Modal>
  );
}
