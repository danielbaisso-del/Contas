import { Copy } from "lucide-react";
import { useState } from "react";
import { KINDS, PUNCHES, WEEKDAYS } from "@/components/ponto/labels";
import { PhotoBox } from "@/components/ponto/PhotoBox";
import type { WorkState } from "@/components/ponto/useWork";
import { Button, Field, Input, Modal } from "@/components/ui";
import { useToast } from "@/context/ToastContext";
import { PUNCH_FIELDS, blankDay, formatBalance, formatDuration, lastCompleteDay, shortBreak, summarizeDay, timesProblem, type PunchField, type WorkDay, type WorkKind } from "@/domain/workday";
import { formatDateBR, parseISODate } from "@/lib/dates";
import { cx, errorMessage } from "@/lib/utils";
import { deleteWorkDay, saveWorkDay } from "@/services/workdays";

export function DaySheet({ workOn, work, onClose }: { workOn: string; work: WorkState; onClose: () => void }) {
  const toast = useToast();
  const saved = work.days.get(workOn);
  const [day, setDay] = useState<WorkDay>(saved ?? blankDay(workOn, work.settings));
  const [saving, setSaving] = useState(false);
  const [asking, setAsking] = useState(false);
  const previous = lastCompleteDay(work.days, workOn);
  const problem = timesProblem(day);
  const summary = summarizeDay(day, work.settings);
  const minimumBreak = shortBreak(summary);
  const set = (patch: Partial<WorkDay>) => setDay((current) => ({ ...current, ...patch }));

  async function run(action: () => Promise<void>) {
    setSaving(true);
    try {
      await action();
      onClose();
    } catch (error) {
      toast(errorMessage(error), "error");
      setSaving(false);
    }
  }

  function save() {
    if (problem) return toast(problem, "error");
    void run(async () => {
      const { clockIn, breakStart, breakEnd, clockOut, kind, notes } = day;
      work.putDays([await saveWorkDay(workOn, { clockIn, breakStart, breakEnd, clockOut, kind, notes })]);
      toast("Dia salvo.");
    });
  }

  function clear() {
    if (!asking) return setAsking(true);
    void run(async () => {
      await deleteWorkDay(workOn);
      work.dropDay(workOn);
      toast("Registro do dia apagado.");
    });
  }

  return (
    <Modal title={`${WEEKDAYS[parseISODate(workOn).getDay()]}, ${formatDateBR(workOn)}`} onClose={onClose}>
      <form className="space-y-5" onSubmit={(event) => { event.preventDefault(); save(); }}>
        <fieldset>
          <legend className="text-sm font-semibold">Como foi esse dia?</legend>
          <div className="mt-2 flex flex-wrap gap-2">
            {(Object.keys(KINDS) as WorkKind[]).map((kind) => {
              const Icon = KINDS[kind].icon;
              return (
                <button key={kind} type="button" aria-pressed={day.kind === kind} onClick={() => set({ kind })} className={cx("ponto-press inline-flex items-center gap-1.5 min-h-10 rounded-full border px-3 py-2 text-sm", day.kind === kind ? `border-current font-semibold ${KINDS[kind].tone}` : "border-line text-muted")}>
                  <Icon size={16} />{KINDS[kind].label}
                </button>
              );
            })}
          </div>
        </fieldset>

        <fieldset>
          <legend className="text-sm font-semibold">Horários</legend>
          {day.kind !== "work" ? <p className="mt-1 text-xs leading-5 text-muted">Só preencha se você trabalhou nesse dia. Tudo conta como hora extra.</p> : null}
          <div className="mt-2 grid grid-cols-2 gap-3">
            {PUNCH_FIELDS.map((field: PunchField) => {
              const Icon = PUNCHES[field].icon;
              return (
                <label key={field} className="rounded-2xl border border-line bg-surface-2 p-3">
                  <span className="flex min-h-8 items-center gap-1.5 text-xs font-medium text-muted"><Icon size={15} className="shrink-0" />{PUNCHES[field].label}</span>
                  <input type="time" value={day[field] ?? ""} onChange={(event) => set({ [field]: event.target.value || null })} className="mt-1 w-full min-w-0 bg-transparent text-xl font-semibold tabular-nums outline-none focus:text-accent" />
                </label>
              );
            })}
          </div>
          {previous ? (
            <button type="button" className="min-h-10 mt-2 inline-flex items-center gap-1.5 py-1 text-sm font-medium text-accent" onClick={() => set({ clockIn: previous.clockIn, breakStart: previous.breakStart, breakEnd: previous.breakEnd, clockOut: previous.clockOut })}>
              <Copy size={15} />Repetir os horários de {formatDateBR(previous.workOn)}
            </button>
          ) : null}
        </fieldset>

        <div aria-live="polite">
          {problem ? <p className="rounded-2xl bg-warning-soft p-3 text-sm text-warning">{problem}</p> : null}
          {summary.status === "done" ? (
            <dl className="grid grid-cols-3 gap-2 rounded-2xl bg-surface-2 p-3 text-center">
              <div><dt className="text-xs text-muted">Trabalhou</dt><dd className="font-semibold">{formatDuration(summary.workedMinutes)}</dd></div>
              <div><dt className="text-xs text-muted">Descansou</dt><dd className="font-semibold">{formatDuration(summary.breakMinutes)}</dd></div>
              <div><dt className="text-xs text-muted">Saldo</dt><dd className={cx("font-semibold", (summary.balanceMinutes ?? 0) > 0 && "text-income", (summary.balanceMinutes ?? 0) < 0 && "text-expense")}>{formatBalance(summary.balanceMinutes ?? 0)}</dd></div>
            </dl>
          ) : null}
          {minimumBreak ? <p className="mt-2 text-xs leading-5 text-warning">O descanso ficou menor que {formatDuration(minimumBreak)}, o mínimo comum na CLT para essa jornada. Confira se o horário está certo.</p> : null}
        </div>

        <PhotoBox workOn={workOn} work={work} />
        <Field label="Observação"><Input value={day.notes ?? ""} maxLength={300} onChange={(event) => set({ notes: event.target.value })} placeholder="Exemplo: troquei o turno" /></Field>
        <div className="flex flex-wrap justify-between gap-2">
          {saved ? <Button variant={asking ? "danger" : "ghost"} disabled={saving} onClick={clear}>{asking ? "Toque de novo para apagar" : "Apagar horários do dia"}</Button> : <span />}
          <Button type="submit" loading={saving} className="flex-1 sm:flex-none">Salvar dia</Button>
        </div>
      </form>
    </Modal>
  );
}
