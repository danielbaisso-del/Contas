import { DEFAULT_CATEGORIES } from "@/domain/defaults";
import { isTrashed, isTrashedAccount, restoreNotes, trashNotes, visibleAccountName } from "@/lib/trash";
import { friendlyDbError } from "@/lib/utils";
import { todayISO } from "@/lib/dates";
import {
  mapAccount,
  mapCard,
  mapCategory,
  mapContribution,
  mapGoal,
  mapInvoice,
  mapProfile,
  mapRecurrence,
  mapTransaction,
} from "@/services/mappers";
import { requireUserId } from "@/services/session";
import { supabase } from "@/services/supabase";
import type {
  Account,
  FinanceData,
  Profile,
  RecurrenceFrequency,
  Transaction,
  TransactionStatus,
  TransactionType,
} from "@/types/models";

type Row = Record<string, unknown>;

async function readAll(table: string, column: string, ascending = true): Promise<Row[]> {
  const pageSize = 1000;
  const rows: Row[] = [];
  let from = 0;
  for (;;) {
    const { data, error } = await supabase.from(table).select("*").order(column, { ascending }).range(from, from + pageSize - 1);
    if (error) throw new Error(friendlyDbError(error));
    const batch = (data ?? []) as Row[];
    rows.push(...batch);
    if (batch.length < pageSize) break;
    from += pageSize;
  }
  return rows;
}

async function ensureStarter(userId: string, categories: number): Promise<void> {
  const { data: profile } = await supabase.from("profiles").select("id").eq("id", userId).maybeSingle();
  if (!profile) {
    const { error } = await supabase.from("profiles").insert({ id: userId, full_name: "" });
    if (error) throw new Error(friendlyDbError(error));
  }
  if (categories === 0) {
    const { error } = await supabase.from("categories").insert(
      DEFAULT_CATEGORIES.map((category) => ({
        user_id: userId,
        name: category.name,
        kind: category.kind,
        color: category.color,
      })),
    );
    if (error) throw new Error(friendlyDbError(error));
  }
}

export async function loadWorkspace(userId: string): Promise<{ data: FinanceData; profile: Profile | null; trash: { accounts: Account[]; transactions: Transaction[] } }> {
  const categoryProbe = await supabase.from("categories").select("id", { count: "exact", head: true }).eq("user_id", userId);
  if (categoryProbe.error) throw new Error(friendlyDbError(categoryProbe.error));
  await ensureStarter(userId, categoryProbe.count ?? 0);

  const [accountRows, categories, cards, transactionRows, recurrences, invoices, goals, contributions, profileRow] = await Promise.all([
    readAll("accounts", "name"),
    readAll("categories", "name"),
    readAll("credit_cards", "name"),
    readAll("transactions", "occurred_on", false),
    readAll("recurrences", "description"),
    readAll("card_invoices", "due_on"),
    readAll("goals", "name"),
    readAll("goal_contributions", "contributed_on", false),
    supabase.from("profiles").select("*").eq("id", userId).maybeSingle(),
  ]);
  if (profileRow.error) throw new Error(friendlyDbError(profileRow.error));

  const accounts = accountRows.map(mapAccount);
  const transactions = transactionRows.map(mapTransaction);
  return {
    profile: profileRow.data ? mapProfile(profileRow.data as Row) : null,
    trash: {
      accounts: accounts.filter(isTrashedAccount),
      transactions: transactions.filter((item) => isTrashed(item.notes)),
    },
    data: {
      accounts: accounts.filter((account) => !isTrashedAccount(account)),
      categories: categories.map(mapCategory),
      cards: cards.map(mapCard),
      transactions: transactions.filter((item) => !isTrashed(item.notes)),
      recurrences: recurrences.map(mapRecurrence),
      invoices: invoices.map(mapInvoice),
      goals: goals.map(mapGoal),
      contributions: contributions.map(mapContribution),
    },
  };
}

function clean(value: string | null | undefined): string | null {
  const trimmed = value?.trim() ?? "";
  return trimmed ? trimmed : null;
}

export interface TransactionInput {
  description: string;
  amountCents: number;
  type: TransactionType;
  occurredOn: string;
  dueOn?: string | null;
  status: TransactionStatus;
  categoryId?: string | null;
  accountId?: string | null;
  destinationAccountId?: string | null;
  creditCardId?: string | null;
  paymentMethod?: string | null;
  notes?: string | null;
}

function validateTransaction(input: TransactionInput): void {
  if (input.description.trim().length < 2) throw new Error("Informe uma descrição com pelo menos 2 letras.");
  if (!Number.isInteger(input.amountCents) || input.amountCents <= 0) throw new Error("Informe um valor maior que zero.");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.occurredOn)) throw new Error("Informe uma data válida.");
  if (input.type === "transfer") {
    if (!input.accountId || !input.destinationAccountId) throw new Error("Escolha a conta de saída e a conta de entrada.");
    if (input.accountId === input.destinationAccountId) throw new Error("A transferência precisa acontecer entre duas contas diferentes.");
  }
  if (input.type === "income" && !input.accountId) throw new Error("Escolha a conta que vai receber o dinheiro.");
  if (input.type === "expense" && !input.accountId && !input.creditCardId) throw new Error("Escolha a conta ou o cartão.");
  if (input.type === "expense" && input.accountId && input.creditCardId) {
    throw new Error("Compra no cartão não sai da conta neste momento. O dinheiro só sai quando você pagar a fatura.");
  }
  if (input.type === "income" && !["planned", "pending", "received"].includes(input.status)) {
    throw new Error("Uma receita fica prevista, pendente ou recebida.");
  }
  if (input.type === "expense" && !["planned", "pending", "paid"].includes(input.status)) {
    throw new Error("Uma despesa fica prevista, pendente ou paga.");
  }
}

function transactionRow(userId: string, input: TransactionInput): Row {
  validateTransaction(input);
  return {
    user_id: userId,
    description: input.description.trim(),
    amount_cents: input.amountCents,
    type: input.type,
    occurred_on: input.occurredOn,
    due_on: clean(input.dueOn),
    status: input.status,
    category_id: input.categoryId || null,
    account_id: input.accountId || null,
    destination_account_id: input.type === "transfer" ? input.destinationAccountId || null : null,
    credit_card_id: input.creditCardId || null,
    payment_method: clean(input.paymentMethod),
    notes: clean(input.notes),
  };
}

export async function saveTransaction(input: TransactionInput, id?: string): Promise<void> {
  const userId = await requireUserId();
  const row = transactionRow(userId, input);
  const query = id
    ? supabase.from("transactions").update(row).eq("id", id)
    : supabase.from("transactions").insert(row);
  const { error } = await query;
  if (error) throw new Error(friendlyDbError(error));
}

export async function deleteTransaction(id: string): Promise<void> {
  await requireUserId();
  const { error } = await supabase.from("transactions").delete().eq("id", id);
  if (error) throw new Error(friendlyDbError(error));
}

export async function moveToTrash(id: string, notes: string | null): Promise<void> {
  await requireUserId();
  const { error } = await supabase.from("transactions").update({ notes: trashNotes(notes) }).eq("id", id);
  if (error) throw new Error(friendlyDbError(error));
}

export async function moveGroupToTrash(groupId: string): Promise<void> {
  await requireUserId();
  const { data, error } = await supabase.from("transactions").select("id, notes").eq("installment_group_id", groupId);
  if (error) throw new Error(friendlyDbError(error));
  for (const row of data ?? []) {
    const { error: updateError } = await supabase.from("transactions").update({ notes: trashNotes(row.notes == null ? null : String(row.notes)) }).eq("id", row.id);
    if (updateError) throw new Error(friendlyDbError(updateError));
  }
}

export async function restoreTransaction(id: string, notes: string | null): Promise<void> {
  await requireUserId();
  const { error } = await supabase.from("transactions").update({ notes: restoreNotes(notes) }).eq("id", id);
  if (error) throw new Error(friendlyDbError(error));
}

export async function deleteInstallmentGroup(groupId: string): Promise<void> {
  await moveGroupToTrash(groupId);
}

export async function restoreAccount(id: string, name: string): Promise<void> {
  await requireUserId();
  const { error } = await supabase.from("accounts").update({ archived: false, name: visibleAccountName(name) }).eq("id", id);
  if (error) throw new Error(friendlyDbError(error));
}

export async function payInvoice(invoiceId: string, accountId: string, date: string): Promise<void> {
  await requireUserId();
  const { error } = await supabase.rpc("pay_invoice", { p_invoice_id: invoiceId, p_account_id: accountId, p_date: date });
  if (error) throw new Error(friendlyDbError(error));
}

export interface RecurrenceInput {
  description: string;
  amountCents: number;
  type: "income" | "expense";
  categoryId?: string | null;
  accountId?: string | null;
  creditCardId?: string | null;
  frequency: RecurrenceFrequency;
  interval: number;
  startOn: string;
  endOn?: string | null;
  paymentMethod?: string | null;
  notes?: string | null;
}

export async function saveRecurrence(input: RecurrenceInput, id?: string): Promise<void> {
  const userId = await requireUserId();
  if (input.description.trim().length < 2) throw new Error("Informe o nome da recorrência.");
  if (input.amountCents <= 0) throw new Error("Informe um valor maior que zero.");
  if (!input.accountId && !input.creditCardId) throw new Error("Escolha a conta ou o cartão.");
  if (input.accountId && input.creditCardId) throw new Error("Uma recorrência entra na conta ou no cartão, nunca nos dois ao mesmo tempo.");
  if (input.endOn && input.endOn < input.startOn) throw new Error("A data final precisa ser igual ou posterior à data inicial.");
  const row = {
    user_id: userId,
    description: input.description.trim(),
    amount_cents: input.amountCents,
    type: input.creditCardId ? "expense" : input.type,
    category_id: input.categoryId || null,
    account_id: input.creditCardId ? null : input.accountId || null,
    credit_card_id: input.creditCardId || null,
    frequency: input.frequency,
    interval: input.interval,
    start_on: input.startOn,
    end_on: clean(input.endOn),
    day_of_month: Number(input.startOn.slice(8, 10)),
    payment_method: input.creditCardId ? "credit" : clean(input.paymentMethod),
    notes: clean(input.notes),
  };
  const { error } = id ? await supabase.from("recurrences").update(row).eq("id", id) : await supabase.from("recurrences").insert(row);
  if (error) throw new Error(friendlyDbError(error));
  if (id) {
    const open = await supabase.from("transactions").select("id, notes, occurred_on").eq("recurrence_id", id).in("status", ["planned", "pending"]);
    if (open.error) throw new Error(friendlyDbError(open.error));
    const kept = (open.data ?? []).filter((item) => !isTrashed(item.notes == null ? null : String(item.notes)));
    const today = todayISO();
    const upcoming = kept.filter((item) => String(item.occurred_on) >= today).map((item) => String(item.id));
    const overdue = kept.filter((item) => String(item.occurred_on) < today).map((item) => String(item.id));
    if (upcoming.length) {
      const { error: resetError } = await supabase.from("transactions").delete().in("id", upcoming);
      if (resetError) throw new Error(friendlyDbError(resetError));
    }
    if (overdue.length) {
      const { error: overdueError } = await supabase
        .from("transactions")
        .update({
          description: input.description.trim(),
          amount_cents: input.amountCents,
          category_id: input.categoryId || null,
          notes: clean(input.notes),
        })
        .in("id", overdue);
      if (overdueError) throw new Error(friendlyDbError(overdueError));
    }
  }
}

export async function setRecurrenceStatus(id: string, status: "active" | "paused" | "cancelled"): Promise<void> {
  await requireUserId();
  if (status === "cancelled") {
    const today = todayISO();
    const pending = await supabase.from("transactions").select("id, notes").eq("recurrence_id", id).in("status", ["planned", "pending"]).gte("occurred_on", today);
    if (pending.error) throw new Error(friendlyDbError(pending.error));
    for (const row of pending.data ?? []) {
      const { error: updateError } = await supabase.from("transactions").update({ notes: trashNotes(row.notes == null ? null : String(row.notes)) }).eq("id", row.id);
      if (updateError) throw new Error(friendlyDbError(updateError));
    }
  }
  const { error } = await supabase.from("recurrences").update({ status }).eq("id", id);
  if (error) throw new Error(friendlyDbError(error));
}

export async function saveProfileName(fullName: string): Promise<void> {
  const userId = await requireUserId();
  const { error } = await supabase.from("profiles").update({ full_name: fullName.trim() }).eq("id", userId);
  if (error) throw new Error(friendlyDbError(error));
}

export async function saveAssistantMessage(role: "user" | "assistant", content: string, payload?: unknown): Promise<void> {
  const userId = await requireUserId();
  const { error } = await supabase.from("assistant_messages").insert({ user_id: userId, role, content, payload: payload ?? null });
  if (error) throw new Error(friendlyDbError(error));
}

export async function loadAssistantMessages(): Promise<Array<{ id: string; role: "user" | "assistant"; content: string; payload: unknown }>> {
  await requireUserId();
  const { data, error } = await supabase.from("assistant_messages").select("*").order("created_at", { ascending: false }).limit(80);
  if (error) throw new Error(friendlyDbError(error));
  return ((data ?? []) as Row[]).reverse().map((row) => ({
    id: String(row.id),
    role: row.role === "user" ? "user" : "assistant",
    content: String(row.content ?? ""),
    payload: row.payload ?? null,
  }));
}
