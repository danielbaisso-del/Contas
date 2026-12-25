import { useState, type ReactNode } from "react";
import { ArrowDownLeft, ArrowUpRight, Clock, PencilLine, X } from "lucide-react";
import { Button, Field, Input, MoneyField, Select } from "@/components/ui";
import type { AssistantPreview, LaunchDraft, WorkDraft } from "@/domain/assistant";
import { launchReady, launchSummary, previewReady } from "@/domain/launchDraft";
import { formatDateBR } from "@/lib/dates";
import { formatBRL } from "@/lib/money";

const CLOCKS: Array<{ field: "clock_in" | "break_start" | "break_end" | "clock_out"; label: string }> = [
  { field: "clock_in", label: "Entrada" },
  { field: "break_start", label: "Saída p/ descanso" },
  { field: "break_end", label: "Volta do descanso" },
  { field: "clock_out", label: "Saída" },
];

const WORK_LABEL = { work: "Dia trabalhado", off: "Folga", holiday: "Feriado", vacation: "Férias", sick: "Atestado" } as const;

function Item({ icon, title, detail, amount, startOpen, removable, disabled, index, onRemove, children }: { icon: ReactNode; title: string; detail: string; amount?: ReactNode; startOpen: boolean; removable: boolean; disabled: boolean; index: number; onRemove: () => void; children?: ReactNode }) {
  const [open, setOpen] = useState(startOpen);
  return (
    <li className="row-in rounded-2xl border border-line p-3" style={{ ["--i" as string]: index }}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        {icon}
        <div className="min-w-[7rem] flex-1">
          <p className="line-clamp-2 font-medium [overflow-wrap:anywhere]">{title}</p>
          <p className="text-xs leading-5 text-muted">{detail}</p>
        </div>
        {amount}
      </div>
      {children || removable ? (
        <div className="mt-2 flex gap-2">
          {children ? <button className="inline-flex items-center gap-1.5 min-h-10 rounded-full border border-line px-3.5 text-sm font-medium" type="button" disabled={disabled} aria-expanded={open} onClick={() => setOpen(!open)}><PencilLine size={13} />{open ? "Fechar" : "Corrigir"}</button> : null}
          {removable ? <button className="inline-flex items-center gap-1.5 min-h-10 rounded-full px-3.5 text-sm text-muted" type="button" disabled={disabled} aria-label={`Tirar ${title}`} onClick={onRemove}><X size={13} />Tirar</button> : null}
        </div>
      ) : null}
      {open && children ? <div className="mt-3 space-y-3">{children}</div> : null}
    </li>
  );
}

function LaunchItem({ draft, removable, disabled, index, onChange, onRemove }: { draft: LaunchDraft; removable: boolean; disabled: boolean; index: number; onChange: (draft: LaunchDraft) => void; onRemove: () => void }) {
  const income = draft.type === "income";
  const plan = draft.monthly ? "monthly" : String(draft.installments);
  const when = draft.occurred_on ? formatDateBR(draft.occurred_on) : "sem data";
  return (
    <Item
      icon={<span className={`grid h-9 w-9 shrink-0 place-items-center rounded-full ${income ? "bg-income-soft text-income" : "bg-expense-soft text-expense"}`}>{income ? <ArrowDownLeft size={18} /> : <ArrowUpRight size={18} />}</span>}
      title={draft.description || "Sem nome"}
      detail={`${income ? "Recebido" : "Gasto"} · ${when}${draft.monthly ? " · todo mês" : draft.installments > 1 ? ` · ${draft.installments}x` : ""}`}
      amount={<span className={`shrink-0 font-semibold tabular-nums ${income ? "text-income" : "text-expense"}`}>{draft.amount_cents ? formatBRL(draft.amount_cents) : "R$ ?"}</span>}
      startOpen={!launchReady(draft)}
      removable={removable}
      disabled={disabled}
      index={index}
      onRemove={onRemove}
    >
      <Field label="Nome"><Input value={draft.description} maxLength={80} disabled={disabled} onChange={(event) => onChange({ ...draft, description: event.target.value })} /></Field>
      <div className="grid grid-cols-1 gap-3 min-[360px]:grid-cols-2">
        <Field label="Tipo"><Select value={draft.type} disabled={disabled} onChange={(event) => onChange({ ...draft, type: event.target.value === "income" ? "income" : "expense" })}><option value="expense">Gasto</option><option value="income">Recebido</option></Select></Field>
        <MoneyField label={draft.installments > 1 ? "Valor total" : "Valor"} value={draft.amount_cents || null} onChange={(value) => onChange({ ...draft, amount_cents: value ?? 0 })} />
      </div>
      <Field label={draft.installments > 1 ? "Primeira parcela" : "Data"}><Input type="date" value={draft.occurred_on} disabled={disabled} onChange={(event) => onChange({ ...draft, occurred_on: event.target.value })} /></Field>
      <Field label="Repetição"><Select value={plan} disabled={disabled} onChange={(event) => onChange({ ...draft, monthly: event.target.value === "monthly", installments: Number(event.target.value) || 1 })}><option value="1">Uma vez só</option><option value="monthly">Todo mês</option>{Array.from({ length: 47 }, (_, item) => item + 2).map((count) => <option key={count} value={count}>{`Em ${count} parcelas`}</option>)}</Select></Field>
      {draft.installments > 1 && launchReady(draft) ? <p className="text-xs leading-5 text-muted">Vou salvar: {launchSummary(draft)}.</p> : null}
    </Item>
  );
}

function WorkItem({ day, removable, disabled, index, onChange, onRemove }: { day: WorkDraft; removable: boolean; disabled: boolean; index: number; onChange: (day: WorkDraft) => void; onRemove: () => void }) {
  const times = CLOCKS.filter(({ field }) => day[field]).map(({ field, label }) => `${label} ${day[field]}`).join(" · ");
  return (
    <Item
      icon={<span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-surface-2 text-accent"><Clock size={18} /></span>}
      title={day.kind ? WORK_LABEL[day.kind] : "Ponto do trabalho"}
      detail={[formatDateBR(day.work_on), times].filter(Boolean).join(" · ")}
      startOpen={false}
      removable={removable}
      disabled={disabled}
      index={index}
      onRemove={onRemove}
    >
      <Field label="Dia"><Input type="date" value={day.work_on} disabled={disabled} onChange={(event) => onChange({ ...day, work_on: event.target.value })} /></Field>
      <div className="grid grid-cols-1 gap-3 min-[360px]:grid-cols-2">
        {CLOCKS.map(({ field, label }) => <Field key={field} label={label}><Input type="time" value={day[field] ?? ""} disabled={disabled} onChange={(event) => onChange({ ...day, [field]: event.target.value || null })} /></Field>)}
      </div>
    </Item>
  );
}

export function LaunchPreview({ preview, disabled, onChange, onConfirm, onDismiss }: { preview: AssistantPreview; disabled: boolean; onChange: (preview: AssistantPreview) => void; onConfirm: () => void; onDismiss: () => void }) {
  const total = preview.launches.length + preview.work.length + (preview.change ? 1 : 0);
  const ready = previewReady(preview);
  const removable = total > 1;
  const { launches, work, change } = preview;
  return (
    <div className="mt-3 space-y-3 rounded-2xl bg-surface p-3 text-ink">
      <p className="font-medium">Ainda não salvei. Está certo?</p>
      <ul className="space-y-2">
        {launches.map((draft, index) => <LaunchItem key={draft.request_id} draft={draft} removable={removable} disabled={disabled} index={index} onChange={(next) => onChange({ ...preview, launches: launches.map((item) => item.request_id === draft.request_id ? next : item) })} onRemove={() => onChange({ ...preview, launches: launches.filter((item) => item.request_id !== draft.request_id) })} />)}
        {work.map((day, index) => <WorkItem key={index} day={day} removable={removable} disabled={disabled} index={launches.length + index} onChange={(next) => onChange({ ...preview, work: work.map((item, position) => position === index ? next : item) })} onRemove={() => onChange({ ...preview, work: work.filter((_, position) => position !== index) })} />)}
        {change ? <Item icon={<span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-warning-soft text-warning"><PencilLine size={18} /></span>} title={change.title} detail={change.detail} startOpen={false} removable={removable} disabled={disabled} index={total - 1} onRemove={() => onChange({ ...preview, change: null })} /> : null}
      </ul>
      {!ready ? <p className="text-xs leading-5 text-warning">Complete o que falta para poder salvar.</p> : null}
      <div className="flex gap-2">
        <Button className="flex-1" disabled={disabled || !ready} onClick={onConfirm}>{total > 1 ? "Salvar tudo" : "Salvar"}</Button>
        <Button variant="ghost" disabled={disabled} onClick={onDismiss}>Descartar</Button>
      </div>
    </div>
  );
}
