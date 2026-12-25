import { Copy } from "lucide-react";
import { useState } from "react";
import { KINDS, OFF_KINDS, PUNCHES, WEEKDAYS } from "@/components/ponto/labels";
import { MarkButtons } from "@/components/ponto/WeekCard";
import { PhotoBox } from "@/components/ponto/PhotoBox";
import type { WorkState } from "@/components/ponto/useWork";
import { Button, Field, Input, Modal } from "@/components/ui";
import { useToast } from "@/context/ToastContext";
import { LOST_DAY_OFF_CENTS, PUNCH_FIELDS, blankDay, dayMark, formatBalance, formatDuration, hasPunch, lastCompleteDay, shortBreak, summarizeDay, timesProblem, EMPTY_TIMES, type DayMark, type PunchField, type WorkDay } from "@/domain/workday";
import { formatDateBR, parseISODate } from "@/lib/dates";
import { formatBRL } from "@/lib/money";
import { cx, errorMessage } from "@/lib/utils";
import { deleteWorkDay, saveWorkDay } from "@/services/workdays";

export function DaySheet({ workOn, today, work, onClose }: { workOn: string; today: string; work: WorkState; onClose: () => void }) {
  const toast = useToast();
  const saved = work.days.get(workOn);
  const [day, setDay] = useState<WorkDay>(saved ?? blankDay(workOn, work.settings));
  const [saving, setSaving] = useState(false);
  const [asking, setAsking] = useState(false);
  const previous = lastCompleteDay(work.days, workOn);
  const [choice, setChoice] = useState<DayMark | null>(saved?.kind === "holiday" ? "holiday" : dayMark(saved));
  const [paidOff, setPaidOff] = useState(saved?.paidOff === true);
  // Horário só faz sentido em dia trabalhado ou em feriado trabalhado.
  const canPunch = choice === null || choice === "worked" || choice === "holiday";
  const times = canPunch ? day : { ...day, ...EMPTY_TIMES };
  const problem = timesProblem(times);
  const summary = summarizeDay(times, work.settings);
  const minimumBreak = shortBreak(summary);
  const set = (patch: Partial<WorkDay>) => setDay((current) => ({ ...current, ...patch }));

  function choose(value: DayMark) {
    if (value === "worked" && workOn > today) return toast("Esse dia ainda não chegou. Marque o trabalho quando ele acontecer.", "error");
    setChoice(value);
    if (value !== "worked") setPaidOff(false);
    set({ kind: value === "worked" ? "work" : value, worked: value === "worked" });
  }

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
    if (!choice && !hasPunch(times) && !day.notes?.trim()) return toast("Escolha Trabalhei ou Folga.", "error");
    if (hasPunch(times) && workOn > today) return toast("Esse dia ainda não chegou. Deixe os horários para depois.", "error");
    void run(async () => {
      const { clockIn, breakStart, breakEnd, clockOut } = times;
      const { notes } = day;
      const kind = choice && choice !== "worked" ? choice : "work";
      const worked = choice === "worked" || (kind === "work" && hasPunch(times));
      work.putDays([await saveWorkDay(workOn, { clockIn, breakStart, breakEnd, clockOut, kind, worked, paidOff: worked && paidOff, notes })]);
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
          <legend className="mb-2 text-sm font-semibold">Como foi esse dia?</legend>
          <MarkButtons value={choice} onMark={choose} />
          <div className="mt-3 flex flex-wrap gap-2">
            {OFF_KINDS.filter((kind) => kind !== "off").map((kind) => {
              const Icon = KINDS[kind].icon;
              return (
                <button key={kind} type="button" aria-pressed={choice === kind} onClick={() => choose(kind as DayMark)} className={cx("ponto-press inline-flex min-h-10 items-center gap-1.5 rounded-full border px-3 py-2 text-sm", choice === kind ? `border-current font-semibold ${KINDS[kind].tone}` : "border-line text-muted")}>
                  <Icon size={16} />{KINDS[kind].label}
                </button>
              );
            })}
          </div>
        </fieldset>

        {choice === "worked" || (choice == null && hasPunch(times)) ? (
          <button type="button" aria-pressed={paidOff} onClick={() => setPaidOff((current) => !current)} className={cx("ponto-press flex w-full items-center justify-between gap-3 rounded-2xl border-2 px-4 py-3 text-left", paidOff ? "border-income bg-income-soft" : "border-line bg-surface-2")}>
            <span>
              <span className="block text-sm font-semibold">Receber folga</span>
              <span className="block text-xs leading-5 text-muted">Você trabalhou e vai receber {formatBRL(LOST_DAY_OFF_CENTS)} por este dia.</span>
            </span>
            <span className={cx("shrink-0 text-sm font-semibold tabular-nums", paidOff ? "text-income" : "text-muted")}>{paidOff ? `+ ${formatBRL(LOST_DAY_OFF_CENTS)}` : "Não soma"}</span>
          </button>
        ) : null}

        {!canPunch && hasPunch(day) ? <p className="rounded-2xl bg-warning-soft p-3 text-sm text-warning">Ao salvar, os horários marcados nesse dia serão apagados.</p> : null}
        {canPunch ? (
        <fieldset>
          <legend className="text-sm font-semibold">Horários <span className="font-normal text-muted">(opcional)</span></legend>
          {choice === "holiday" ? <p className="mt-1 text-xs leading-5 text-muted">Só preencha se você trabalhou no feriado. Tudo conta como hora extra.</p> : null}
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
        ) : null}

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
          {saved ? <Button variant={asking ? "danger" : "ghost"} disabled={saving} onClick={clear}>{asking ? "Toque de novo para apagar" : "Limpar este dia"}</Button> : <span />}
          <Button type="submit" loading={saving} className="flex-1 sm:flex-none">Salvar dia</Button>
        </div>
      </form>
    </Modal>
  );
}
