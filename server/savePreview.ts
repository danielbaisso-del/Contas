import { previewSchema, type AssistantPlace, type ChangeDraft, type LaunchDraft, type WorkDraft } from "@/domain/assistant";
import { launchSummary, workSummary } from "@/domain/launchDraft";
import { suggestCategory } from "@/domain/resolveText";
import { planBankInstallments } from "@/finance/installments";
import { trashNotes } from "@/lib/trash";
import type { FinanceData } from "@/types/models";
import { householdBundle } from "./household";
import { HttpError } from "./http";
import { userClient } from "./supabase";

const REPEATED = "23505";

type Client = ReturnType<typeof userClient>;

function categoryOf(draft: LaunchDraft, data: FinanceData): string | null {
  return suggestCategory(draft.description, data.categories, draft.type, draft.description)?.id ?? null;
}

function launchRows(draft: LaunchDraft, userId: string, accountId: string, today: string, data: FinanceData) {
  const count = draft.installments;
  const groupId = count > 1 ? crypto.randomUUID() : null;
  return planBankInstallments({ totalCents: draft.amount_cents, count, firstDate: draft.occurred_on }).map((part) => ({
    user_id: userId,
    description: count > 1 ? `${draft.description} (${part.number}/${count})` : draft.description,
    amount_cents: part.amountCents,
    type: draft.type,
    category_id: categoryOf(draft, data),
    account_id: accountId,
    occurred_on: part.occurredOn,
    due_on: part.dueOn,
    status: part.occurredOn > today ? "planned" : draft.type === "income" ? "received" : "paid",
    installment_group_id: groupId,
    installment_number: count > 1 ? part.number : null,
    installment_total: count > 1 ? count : null,
    // O índice único de external_id impede gravar duas vezes a mesma prévia.
    external_id: `chat:${draft.request_id}:${part.number}`,
  }));
}

/** Devolve quantos lançamentos já estavam gravados por uma confirmação anterior. */
async function saveLaunches(client: Client, launches: LaunchDraft[], userId: string, accountId: string, today: string, data: FinanceData): Promise<number> {
  let repeated = 0;
  for (const draft of launches.filter((item) => item.monthly)) {
    // O id da prévia vira o id da conta fixa, então repetir a confirmação não cria outra.
    const { error } = await client.from("recurrences").insert({
      id: draft.request_id,
      user_id: userId,
      description: draft.description,
      amount_cents: draft.amount_cents,
      type: draft.type,
      category_id: categoryOf(draft, data),
      account_id: accountId,
      frequency: "monthly",
      interval: 1,
      start_on: draft.occurred_on,
      day_of_month: Number(draft.occurred_on.slice(8, 10)),
    });
    if (error?.code === REPEATED) repeated += 1;
    else if (error) throw new HttpError(400, `Não consegui salvar a conta fixa ${draft.description}.`);
  }
  const single = launches.filter((item) => !item.monthly);
  if (!single.length) return repeated;
  const groups = single.map((draft) => launchRows(draft, userId, accountId, today, data));
  const all = await client.from("transactions").insert(groups.flat());
  if (!all.error) return repeated;
  if (all.error.code !== REPEATED) throw new HttpError(400, "Não consegui salvar os lançamentos.");
  for (const rows of groups) {
    const { error } = await client.from("transactions").insert(rows);
    if (error?.code === REPEATED) repeated += 1;
    else if (error) throw new HttpError(400, "Não consegui salvar todos os lançamentos. Toque em Salvar de novo: o que já entrou não repete.");
  }
  return repeated;
}

async function saveWork(client: Client, days: WorkDraft[], userId: string): Promise<void> {
  for (const day of days) {
    const { kind, ...times } = day;
    const said = Object.fromEntries(Object.entries(times).filter(([, value]) => value != null));
    const punched = Boolean(day.clock_in || day.break_start || day.break_end || day.clock_out);
    // Com horário, o próprio horário já diz que a pessoa trabalhou.
    const type = kind && !(kind === "work" && punched) ? { kind } : {};
    const row = { user_id: userId, ...said, ...type };
    const save = (value: Record<string, unknown>) => client.from("work_days").upsert(value, { onConflict: "user_id,work_on" });
    let { error } = await save("kind" in type ? { ...row, worked: kind === "work" } : row);
    if (error && /\bworked\b/.test(error.message)) {
      // A coluna worked vem na migration 004. Folga funciona sem ela; "trabalhei" sem horário, não.
      if (kind === "work") throw new HttpError(400, "Para marcar o dia sem horário, execute a migration 004 do ponto no Supabase. Ou me diga a hora de entrada e a de saída.");
      ({ error } = await save(row));
    }
    if (error && /relation|schema cache/i.test(error.message)) throw new HttpError(400, "O ponto ainda não está no banco. Execute a migration do ponto no Supabase e tente de novo.");
    if (error) throw new HttpError(400, "Não consegui salvar o ponto.");
  }
}

async function saveChange(client: Client, change: ChangeDraft, data: FinanceData, today: string): Promise<string> {
  const target = data.transactions.find((item) => item.id === change.target_id);
  if (!target) throw new HttpError(400, "Esse lançamento não está mais na sua lista.");
  const failed = "Não consegui alterar esse lançamento.";
  if (change.action === "delete" && target.recurrenceId) {
    const stop = await client.from("recurrences").update({ status: "cancelled" }).eq("id", target.recurrenceId);
    if (stop.error) throw new HttpError(400, "Não consegui encerrar a conta fixa.");
    const drop = await client.from("transactions").delete().eq("recurrence_id", target.recurrenceId).in("status", ["planned", "pending"]).gte("occurred_on", today);
    if (drop.error) throw new HttpError(400, "Encerrei a conta fixa, mas não consegui tirar os próximos meses.");
    return `Encerrei a conta fixa ${target.description}.`;
  }
  if (change.action === "delete") {
    const items = target.installmentGroupId ? data.transactions.filter((item) => item.installmentGroupId === target.installmentGroupId) : [target];
    for (const item of items) {
      const { error } = await client.from("transactions").update({ notes: trashNotes(item.notes) }).eq("id", item.id);
      if (error) throw new HttpError(400, failed);
    }
    return `Mandei ${target.description} para a lixeira.`;
  }
  const patch = change.action === "settle"
    ? { status: target.type === "income" ? "received" : "paid", occurred_on: today }
    : {
        ...change.patch,
        ...(change.patch.occurred_on ? {
          due_on: change.patch.occurred_on,
          status: change.patch.occurred_on > today ? "planned" : target.status === "planned" ? (target.type === "income" ? "received" : "paid") : target.status,
        } : {}),
      };
  const { error } = await client.from("transactions").update(patch).eq("id", target.id);
  if (error) throw new HttpError(400, failed);
  return change.action === "settle" ? `Marquei ${target.description} como ${target.type === "income" ? "recebido" : "pago"}.` : `Corrigi ${target.description}.`;
}

export async function savePreview(user: { id: string; email: string; token: string }, value: unknown, data: FinanceData, today: string, wallet: (data: FinanceData) => Promise<string>): Promise<{ reply: string; place: AssistantPlace }> {
  const parsed = previewSchema.safeParse(value);
  if (!parsed.success) throw new HttpError(400, "Falta completar algum item antes de salvar.");
  const { launches, work, change, household } = parsed.data;
  const client = userClient(user.token);
  const lines: string[] = [];
  if (work.length) {
    await saveWork(client, work, user.id);
    lines.push(...work.map((day) => `Ponto de ${workSummary(day)}.`));
  }
  if (change) lines.push(await saveChange(client, change, data, today));
  if (launches.length) {
    const repeated = await saveLaunches(client, launches, user.id, await wallet(data), today, data);
    if (repeated === launches.length) lines.push(launches.length > 1 ? "Esses lançamentos já estavam salvos. Não gravei de novo." : "Esse lançamento já estava salvo. Não gravei de novo.");
    else lines.push(...launches.map((draft) => `${launchSummary(draft).replace(/^./, (letter) => letter.toUpperCase())}.`));
  }
  const reply = `Pronto, está salvo!\n${lines.join("\n")}`;
  const day = launches[0]?.occurred_on;
  if (!day) return { reply, place: work.length ? { label: "Ver o ponto", to: "/ponto" } : { label: "Ver no calendário", to: "/" } };
  const inGroup = household && await householdBundle(user.id, user.email).then(Boolean, () => false);
  return inGroup
    ? { reply: `${reply}\nJá entra no calendário do grupo.`, place: { label: "Ver no calendário do grupo", to: `/conjunto?dia=${day}` } }
    : { reply, place: { label: "Ver no calendário", to: `/?dia=${day}` } };
}
