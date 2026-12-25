import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { Button, EmptyState, Field, Input, Modal, MoneyField, MoneyText, PageHeader, Select, useConfirm } from "@/components/ui";
import { useFinance } from "@/context/FinanceContext";
import { useToast } from "@/context/ToastContext";
import { invoiceTotal } from "@/finance/engine";
import { generationWindow, recurrenceDates } from "@/finance/recurrence";
import { formatDateBR } from "@/lib/dates";
import { FREQUENCIES, frequencyLabel, frequencyValue, parseFrequency } from "@/lib/labels";
import { formatBRL } from "@/lib/money";
import { enableDueNotices, dueNoticesEnabled } from "@/lib/dueNotice";
import { errorMessage } from "@/lib/utils";
import { moveToTrash, payInvoice, saveRecurrence, saveTransaction, setRecurrenceStatus } from "@/services/data";
import { ensureWallet } from "@/services/simpleSave";
import type { Recurrence, Transaction } from "@/types/models";

export function BillsPage() {
  const { data, today, refresh } = useFinance();
  const toast = useToast();
  const { confirm, dialog } = useConfirm();
  const bills = data.transactions
    .filter((item) => (item.type === "income" && item.status !== "received") || (item.type === "expense" && !item.creditCardId && item.status !== "paid"))
    .sort((a, b) => (a.dueOn || a.occurredOn).localeCompare(b.dueOn || b.occurredOn));
  const invoices = data.invoices
    .filter((invoice) => invoice.status !== "paid" && invoiceTotal(invoice.id, data.transactions) > 0)
    .sort((a, b) => a.dueOn.localeCompare(b.dueOn));

  async function settle(item: Transaction) {
    const income = item.type === "income";
    try {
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
      await refresh();
    } catch (error) {
      toast(errorMessage(error), "error");
    }
  }

  async function settleInvoice(id: string, name: string, cents: number) {
    if (!(await confirm(`Marcar a fatura ${name} de ${formatBRL(cents)} como paga hoje? O valor sai do saldo.`))) return;
    try {
      await payInvoice(id, await ensureWallet(data.accounts), today);
      toast("Fatura paga. O valor sai do saldo.");
      await refresh();
    } catch (error) {
      toast(errorMessage(error), "error");
    }
  }

  return (
    <div>
      <PageHeader title="Contas a pagar e receber" description="O que ainda não aconteceu. Verde entra, vermelho sai. Uma conta fixa se repete todo mês e o celular avisa no dia." action={<Button variant="secondary" className="w-full sm:w-auto" onClick={() => void enableDueNotices().then((ok) => toast(ok || dueNoticesEnabled() ? "Aviso ligado. No dia da conta, o celular mostra a notificação ao abrir o Contas." : "O navegador não permitiu o aviso.", ok ? "ok" : "error"))}>Avisar no celular</Button>} />
      <FixedBills />
      {!bills.length && !invoices.length ? (
        <EmptyState title="Nada em aberto" text="Uma conta pendente aparece aqui. Exemplo: Internet, R$ 120, vence em 10/11." action={<Link className="text-sm text-accent" to="/?novo=gasto">Lançar uma despesa pendente</Link>} />
      ) : (
        <>
        <div className="space-y-3 md:hidden">
          {bills.map((item) => {
            const when = item.dueOn || item.occurredOn;
            const income = item.type === "income";
            const late = when < today;
            return (
              <article key={item.id} className="rounded-3xl border border-line bg-surface p-4">
                <p className="font-medium">{item.description}</p>
                <p className={`mt-1 text-xs ${late ? "text-expense" : "text-muted"}`}>{income ? "A receber" : "A pagar"} · {formatDateBR(when)}{late ? " · vencida" : ""}</p>
                <div className="mt-3 flex items-center justify-between gap-3">
                  <MoneyText cents={item.amountCents} tone={income ? "income" : "expense"} />
                  <div className="flex gap-2"><Button variant="secondary" onClick={() => void settle(item)}>{income ? "Recebi" : "Paguei"}</Button><Button variant="ghost" onClick={() => void moveToTrash(item.id, item.notes).then(() => refresh()).then(() => toast("Foi para a lixeira.")).catch((error) => toast(errorMessage(error), "error"))}>Lixeira</Button></div>
                </div>
              </article>
            );
          })}
          {invoices.map((invoice) => {
            const card = data.cards.find((item) => item.id === invoice.creditCardId);
            const total = invoiceTotal(invoice.id, data.transactions);
            const late = invoice.dueOn < today;
            return (
              <article key={invoice.id} className="rounded-3xl border border-line bg-surface p-4">
                <p className="font-medium">Fatura {card?.name ?? "do cartão"}</p>
                <p className={`mt-1 text-xs ${late ? "text-expense" : "text-muted"}`}>A pagar · {formatDateBR(invoice.dueOn)}{late ? " · vencida" : ""}</p>
                <div className="mt-3 flex items-center justify-between gap-3">
                  <MoneyText cents={total} tone="expense" />
                  <Button variant="secondary" onClick={() => void settleInvoice(invoice.id, card?.name ?? "do cartão", total)}>Paguei</Button>
                </div>
              </article>
            );
          })}
        </div>
        <div className="hidden overflow-x-auto rounded-3xl border border-line bg-surface md:block">
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead className="text-xs text-muted">
              <tr>
                <th className="px-4 py-3">Descrição</th>
                <th>Valor</th>
                <th>Vencimento</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {bills.map((item) => {
                const when = item.dueOn || item.occurredOn;
                const income = item.type === "income";
                const late = when < today;
                return (
                  <tr key={item.id} className="border-t border-line">
                    <td className="px-4 py-3">
                      <p className="font-medium">{item.description}</p>
                      <p className="text-xs text-muted">{income ? "A receber" : "A pagar"}{late ? " · vencida" : ""}</p>
                    </td>
                    <td><MoneyText cents={item.amountCents} tone={income ? "income" : "expense"} /></td>
                    <td className={late ? "text-expense" : ""}>{formatDateBR(when)}</td>
                    <td className="px-4 text-right"><div className="flex justify-end gap-2"><Button variant="secondary" onClick={() => void settle(item)}>{income ? "Recebi" : "Paguei"}</Button><Button variant="ghost" onClick={() => void moveToTrash(item.id, item.notes).then(() => refresh()).then(() => toast("Foi para a lixeira.")).catch((error) => toast(errorMessage(error), "error"))}>Lixeira</Button></div></td>
                  </tr>
                );
              })}
              {invoices.map((invoice) => {
                const card = data.cards.find((item) => item.id === invoice.creditCardId);
                const total = invoiceTotal(invoice.id, data.transactions);
                const late = invoice.dueOn < today;
                return (
                  <tr key={invoice.id} className="border-t border-line">
                    <td className="px-4 py-3">
                      <p className="font-medium">Fatura {card?.name ?? "do cartão"}</p>
                      <p className="text-xs text-muted">A pagar · cartão{late ? " · vencida" : ""}</p>
                    </td>
                    <td><MoneyText cents={total} tone="expense" /></td>
                    <td className={late ? "text-expense" : ""}>{formatDateBR(invoice.dueOn)}</td>
                    <td className="px-4 text-right"><Button variant="secondary" onClick={() => void settleInvoice(invoice.id, card?.name ?? "do cartão", total)}>Paguei</Button></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        </>
      )}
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
          <h2 className="font-semibold">Contas fixas</h2>
          <p className="text-sm text-muted">Aluguel, internet, salário. O mesmo valor se repete na data que você escolher.</p>
        </div>
        <Button className="w-full sm:w-auto" onClick={() => { setEditing(null); setOpen(true); }}>Nova conta fixa</Button>
      </div>
      <div className="mt-4 space-y-2">
        {fixed.length ? fixed.map((item) => (
          <div key={item.id} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line px-3 py-3">
            <div>
              <p className="font-medium">{item.description}</p>
              <p className="text-sm text-muted">{frequencyLabel(item.frequency, item.interval)} · {item.type === "income" ? "entra" : "sai"} · a partir de {formatDateBR(item.startOn)}{item.status === "paused" ? " · pausada" : ""}</p>
            </div>
            <div className="flex items-center gap-3">
              <MoneyText cents={item.amountCents} tone={item.type === "income" ? "income" : "expense"} />
              {item.status === "paused" ? <button type="button" className="text-sm text-accent" onClick={() => void change(item, "active")}>Retomar</button> : null}
              <button type="button" className="text-sm text-accent" onClick={() => { setEditing(item); setOpen(true); }}>Editar</button>
              <button type="button" className="text-sm text-expense" onClick={() => void change(item, "cancelled")}>Encerrar</button>
            </div>
          </div>
        )) : <p className="text-sm text-muted">Nenhuma conta fixa. Um gasto avulso continua no Calendário.</p>}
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
