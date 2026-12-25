import { Button, Field, Input, MoneyField, Select } from "@/components/ui";
import type { LaunchDraft } from "@/domain/assistant";
import { launchReady, launchSummary } from "@/domain/launchDraft";

export function LaunchPreview({ draft, disabled, onChange, onConfirm, onDismiss }: { draft: LaunchDraft; disabled: boolean; onChange: (draft: LaunchDraft) => void; onConfirm: () => void; onDismiss: () => void }) {
  const ready = launchReady(draft);
  return (
    <div className="mt-3 space-y-3 rounded-2xl bg-surface p-3 text-ink">
      <p className="font-medium">Ainda não salvei. Está certo?</p>
      <Field label="Nome"><Input value={draft.description} maxLength={80} disabled={disabled} onChange={(event) => onChange({ ...draft, description: event.target.value })} /></Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Tipo"><Select value={draft.type} disabled={disabled} onChange={(event) => onChange({ ...draft, type: event.target.value === "income" ? "income" : "expense" })}><option value="expense">Gasto</option><option value="income">Recebido</option></Select></Field>
        <MoneyField label={draft.installments > 1 ? "Valor total" : "Valor"} value={draft.amount_cents} onChange={(value) => onChange({ ...draft, amount_cents: value ?? 0 })} />
        <Field label={draft.installments > 1 ? "Primeira parcela" : "Data"}><Input type="date" value={draft.occurred_on} disabled={disabled} onChange={(event) => onChange({ ...draft, occurred_on: event.target.value })} /></Field>
        <Field label="Parcelas"><Select value={draft.installments} disabled={disabled} onChange={(event) => onChange({ ...draft, installments: Number(event.target.value) })}>{Array.from({ length: 48 }, (_, index) => index + 1).map((count) => <option key={count} value={count}>{count === 1 ? "À vista" : `${count}x`}</option>)}</Select></Field>
      </div>
      <p className="text-xs leading-5 text-muted">{ready ? `Vou salvar: ${launchSummary(draft)}.` : "Preencha o nome, o valor e a data para salvar."}</p>
      <div className="flex gap-2">
        <Button disabled={disabled || !ready} onClick={onConfirm}>Salvar</Button>
        <Button variant="ghost" disabled={disabled} onClick={onDismiss}>Descartar</Button>
      </div>
    </div>
  );
}
