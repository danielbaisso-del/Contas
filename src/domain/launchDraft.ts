import { launchDraftSchema, type InterviewState, type LaunchConfirmation, type LaunchDraft } from "@/domain/assistant";
import { planBankInstallments } from "@/finance/installments";
import { formatDateBR } from "@/lib/dates";
import { formatBRL } from "@/lib/money";
import { normalizeText } from "@/lib/utils";

export function launchConfirmation(state: InterviewState, household: boolean, requestId: string): LaunchConfirmation | null {
  if ((state.kind !== "income" && state.kind !== "paid") || !state.amountCents || !state.occurredOn || !state.description) return null;
  const installments = state.installments && state.installments >= 2 ? state.installments : 1;
  return {
    kind: "launch",
    draft: {
      request_id: requestId,
      description: state.description,
      amount_cents: state.perInstallment ? state.amountCents * installments : state.amountCents,
      type: state.kind === "income" ? "income" : "expense",
      occurred_on: state.occurredOn,
      installments,
      household,
    },
  };
}

export function launchReady(draft: LaunchDraft): boolean {
  return launchDraftSchema.safeParse(draft).success;
}

export function launchSummary(draft: LaunchDraft): string {
  const label = draft.type === "income" ? "recebimento" : "gasto";
  if (draft.installments < 2) return `${label} ${draft.description} de ${formatBRL(draft.amount_cents)} em ${formatDateBR(draft.occurred_on)}`;
  const first = planBankInstallments({ totalCents: draft.amount_cents, count: draft.installments, firstDate: draft.occurred_on })[0];
  return `${label} ${draft.description} em ${draft.installments} parcelas de ${formatBRL(first?.amountCents ?? 0)}, somando ${formatBRL(draft.amount_cents)}, a partir de ${formatDateBR(draft.occurred_on)}`;
}

export type PreviewAnswer = "confirm" | "dismiss" | "edit";

/** Lê a resposta escrita ou falada quando há uma prévia esperando. Na dúvida, devolve null e nada é gravado. */
export function previewAnswer(text: string): PreviewAnswer | null {
  const plain = normalizeText(text).replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
  if (/^(sim|ok|isso|isso mesmo|certo|correto|esta certo|ta certo|confirmo|confirma|confirmar|salva|salvar|pode|pode salvar|pode lancar|pode confirmar|sim pode|sim pode salvar|sim pode lancar|sim confirmo|sim salva|sim salvar|sim isso mesmo)( por favor)?$/.test(plain)) return "confirm";
  if (/^(nao|nao salva|nao salvar|nao pode|nao quero|cancela|cancelar|descarta|descartar|deixa|deixa pra la|esquece)( por favor)?$/.test(plain)) return "dismiss";
  if (/^(nao )?(muda|mude|altera|altere|corrige|corrija|troque|troca (o|a|para|pra)|errei|errado|esta errado|ta errado|na verdade)\b/.test(plain)) return "edit";
  return null;
}
