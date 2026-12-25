import { launchDraftSchema, previewSchema, type AssistantPreview, type InterviewState, type LaunchDraft, type WorkDraft } from "@/domain/assistant";
import { planBankInstallments } from "@/finance/installments";
import { formatDateBR } from "@/lib/dates";
import { formatBRL } from "@/lib/money";
import { normalizeText } from "@/lib/utils";

export function launchFromState(state: InterviewState, requestId: string): LaunchDraft | null {
  if ((state.kind !== "income" && state.kind !== "paid") || !state.amountCents || !state.occurredOn || !state.description) return null;
  const installments = state.installments && state.installments >= 2 ? state.installments : 1;
  return {
    request_id: requestId,
    description: state.description,
    amount_cents: state.perInstallment ? state.amountCents * installments : state.amountCents,
    type: state.kind === "income" ? "income" : "expense",
    occurred_on: state.occurredOn,
    installments,
    monthly: state.fixed === true && installments === 1,
  };
}

export function launchReady(draft: LaunchDraft): boolean {
  return launchDraftSchema.safeParse(draft).success;
}

export function previewReady(preview: AssistantPreview): boolean {
  return previewSchema.safeParse(preview).success;
}

const WORK_KIND = { work: "dia trabalhado", off: "folga", holiday: "feriado", vacation: "férias", sick: "atestado" } as const;

export function workSummary(day: WorkDraft): string {
  const parts = [
    day.kind ? WORK_KIND[day.kind] : "",
    day.clock_in ? `entrada ${day.clock_in}` : "",
    day.break_start ? `saída para descanso ${day.break_start}` : "",
    day.break_end ? `volta do descanso ${day.break_end}` : "",
    day.clock_out ? `saída ${day.clock_out}` : "",
  ].filter(Boolean);
  return `${formatDateBR(day.work_on)}: ${parts.join(", ")}`;
}

export function launchSummary(draft: LaunchDraft): string {
  const label = draft.type === "income" ? "recebimento" : "gasto";
  if (draft.monthly) return `${label} fixo ${draft.description} de ${formatBRL(draft.amount_cents)}, todo mês, a partir de ${formatDateBR(draft.occurred_on)}`;
  if (draft.installments < 2) return `${label} ${draft.description} de ${formatBRL(draft.amount_cents)} em ${formatDateBR(draft.occurred_on)}`;
  const first = planBankInstallments({ totalCents: draft.amount_cents, count: draft.installments, firstDate: draft.occurred_on })[0];
  return `${label} ${draft.description} em ${draft.installments} parcelas de ${formatBRL(first?.amountCents ?? 0)}, somando ${formatBRL(draft.amount_cents)}, a partir de ${formatDateBR(draft.occurred_on)}`;
}

export type PreviewAnswer = "confirm" | "dismiss";

/** Lê a resposta escrita ou falada quando há uma prévia esperando. Na dúvida, devolve null e nada é gravado. */
export function previewAnswer(text: string): PreviewAnswer | null {
  const plain = normalizeText(text).replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
  if (/^(sim|ok|isso|isso mesmo|certo|correto|esta certo|ta certo|confirmo|confirma|confirmar|salva|salvar|salva tudo|salvar tudo|pode salvar tudo|pode|pode salvar|pode lancar|pode confirmar|sim pode|sim pode salvar|sim pode lancar|sim confirmo|sim salva|sim salvar|sim isso mesmo)( por favor)?$/.test(plain)) return "confirm";
  if (/^(nao|nao salva|nao salvar|nao pode|nao quero|cancela|cancelar|descarta|descartar|deixa|deixa pra la|esquece)( por favor)?$/.test(plain)) return "dismiss";
  return null;
}
