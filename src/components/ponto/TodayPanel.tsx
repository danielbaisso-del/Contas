import { Check, House, Pencil, RotateCcw } from "lucide-react";
import { useEffect, useState } from "react";
import { KINDS, PUNCHES, WEEKDAYS } from "@/components/ponto/labels";
import { PhotoBox } from "@/components/ponto/PhotoBox";
import type { WorkState } from "@/components/ponto/useWork";
import { Button } from "@/components/ui";
import { useToast } from "@/context/ToastContext";
import { PUNCH_FIELDS, activeWorkDate, blankDay, formatBalance, formatDuration, hasPunch, nextPunch, nowTime, predictedExit, summarizeDay, timesProblem, toMinutes, type DaySummary, type PunchField } from "@/domain/workday";
import { formatDateBR, parseISODate, todayISO } from "@/lib/dates";
import { cx, errorMessage } from "@/lib/utils";
import { saveWorkDay, type WorkDayPatch } from "@/services/workdays";

const RADIUS = 84;
const LENGTH = 2 * Math.PI * RADIUS;
const CONFETTI = ["var(--accent)", "var(--income)", "var(--warning)", "var(--expense)"];

function Clock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  return <span className="tabular-nums">{nowTime(now)}<span className="text-base text-muted">:{String(now.getSeconds()).padStart(2, "0")}</span></span>;
}

function headline(summary: DaySummary, off: boolean): string {
  if (summary.status === "working") return "Você está trabalhando";
  if (summary.status === "resting") return "Hora do descanso";
  if (summary.status === "done") return "Dia concluído";
  if (summary.status === "incomplete") return "Confira os horários";
  return off ? "Hoje é dia de folga" : "Pronto para começar?";
}

export function TodayPanel({ now, work, onEdit }: { now: Date; work: WorkState; onEdit: (workOn: string) => void }) {
  const toast = useToast();
  const [saving, setSaving] = useState(false);
  const [last, setLast] = useState<{ workOn: string; field: PunchField } | null>(null);
  const [party, setParty] = useState(false);
  const today = todayISO(now);
  const time = nowTime(now);
  const workOn = activeWorkDate(work.days, today, time);
  const day = work.days.get(workOn) ?? blankDay(workOn, work.settings);
  const nowMinutes = toMinutes(time) + (workOn === today ? 0 : 1440);
  const summary = summarizeDay(day, work.settings, nowMinutes);
  const next = nextPunch(day);
  const exit = predictedExit(day, work.settings);
  const off = summary.expectedMinutes === 0;
  const progress = off ? (summary.workedMinutes ? 1 : 0) : Math.min(1, summary.workedMinutes / summary.expectedMinutes);
  const left = summary.expectedMinutes - summary.workedMinutes;

  async function save(date: string, patch: WorkDayPatch, message: string): Promise<boolean> {
    setSaving(true);
    try {
      work.putDays([await saveWorkDay(date, patch)]);
      toast(message);
      return true;
    } catch (error) {
      toast(errorMessage(error), "error");
      return false;
    } finally {
      setSaving(false);
    }
  }

  async function punch(field: PunchField) {
    // Relê o relógio no toque: a tela pode ter ficado aberta desde ontem.
    const moment = new Date();
    const stamp = nowTime(moment);
    const date = activeWorkDate(work.days, todayISO(moment), stamp);
    if (date !== workOn) return toast("O dia virou. Confira a tela e toque de novo.", "error");
    if (!(await save(date, { [field]: stamp }, PUNCHES[field].done))) return;
    setLast({ workOn: date, field });
    if ("vibrate" in navigator) navigator.vibrate(40);
    if (field === "clockOut") {
      setParty(true);
      window.setTimeout(() => setParty(false), 2200);
    }
  }

  async function undo() {
    if (!last) return;
    if (await save(last.workOn, { [last.field]: null }, "Marcação desfeita.")) setLast(null);
  }

  const NextIcon = next ? PUNCHES[next].icon : null;
  return (
    <div className="space-y-4">
      <section className="relative overflow-hidden rounded-3xl border border-line bg-surface p-5 text-center">
        {party ? Array.from({ length: 18 }, (_, index) => <span key={index} aria-hidden className="ponto-confetti" style={{ left: `${4 + index * 5.3}%`, background: CONFETTI[index % 4], animationDelay: `${(index % 6) * 90}ms` }} />) : null}
        <p className="text-sm text-muted">{WEEKDAYS[parseISODate(workOn).getDay()]}, {formatDateBR(workOn)}{workOn === today ? "" : " (turno de ontem)"}</p>
        <h2 className="mt-1 text-xl font-semibold" aria-live="polite">{headline(summary, off)}</h2>
        <div className="relative mx-auto mt-4 h-52 w-52">
          <svg viewBox="0 0 200 200" className="h-full w-full -rotate-90" aria-hidden>
            <circle cx="100" cy="100" r={RADIUS} fill="none" stroke="var(--line)" strokeWidth="14" />
            <circle className="ponto-ring" cx="100" cy="100" r={RADIUS} fill="none" stroke={summary.status === "resting" ? "var(--warning)" : progress >= 1 ? "var(--income)" : "var(--accent)"} strokeWidth="14" strokeLinecap="round" strokeDasharray={LENGTH} strokeDashoffset={LENGTH * (1 - progress)} opacity={progress ? 1 : 0} />
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <span className="text-3xl font-semibold"><Clock /></span>
            <span className="mt-1 text-sm font-medium">{formatDuration(summary.workedMinutes)} {off ? "trabalhadas" : `de ${formatDuration(summary.expectedMinutes)}`}</span>
            {summary.status === "resting" ? <span className="mt-1 text-xs text-warning">{formatDuration(summary.breakMinutes)} de descanso</span> : null}
          </div>
        </div>
        {exit && summary.status !== "incomplete" ? (
          <p className="mt-3 text-sm leading-6">{left > 0 ? <>Saída prevista às <strong>{exit}</strong></> : <>Jornada completa. A partir de agora conta como <strong className="text-income">hora extra</strong>.</>}</p>
        ) : null}
        {summary.status === "done" ? (
          <p className="ponto-pop mt-3 text-sm">Saldo do dia: <strong className={cx((summary.balanceMinutes ?? 0) > 0 && "text-income", (summary.balanceMinutes ?? 0) < 0 && "text-expense")}>{formatBalance(summary.balanceMinutes ?? 0)}</strong></p>
        ) : null}

        <div className="mt-4 space-y-2">
          {next && NextIcon && summary.status !== "incomplete" ? (
            <Button className={cx("ponto-press min-h-16 w-full rounded-2xl text-lg font-semibold", !hasPunch(day) && !off && "attention")} loading={saving} onClick={() => void punch(next)}>
              <NextIcon size={24} className={next === "breakStart" ? "ponto-steam" : ""} />{PUNCHES[next].action}
            </Button>
          ) : null}
          {next === "breakStart" && summary.status === "working" ? <Button variant="ghost" className="w-full" disabled={saving} onClick={() => void punch("clockOut")}><House size={17} />Fui embora, sem descanso</Button> : null}
          {last && last.workOn === workOn && day[last.field] ? <Button variant="ghost" className="w-full" disabled={saving} onClick={() => void undo()}><RotateCcw size={16} />Desfazer {PUNCHES[last.field].label.toLowerCase()}</Button> : null}
          {!hasPunch(day) && day.kind === "work" && !off ? <Button variant="ghost" className="w-full" disabled={saving} onClick={() => void save(workOn, { kind: "off" }, "Folga marcada. Aproveite!")}>Hoje estou de folga</Button> : null}
          {day.kind !== "work" ? <p className="text-sm text-muted">Marcado como {KINDS[day.kind].label.toLowerCase()}. Se você trabalhar, tudo conta como hora extra.</p> : null}
        </div>
      </section>

      <section className="rounded-3xl border border-line bg-surface p-4">
        <h3 className="font-semibold">Seus horários</h3>
        <p className="text-sm text-muted">Esqueceu de marcar? Toque no horário para corrigir.</p>
        {summary.status === "incomplete" ? <p className="mt-2 rounded-2xl bg-warning-soft p-3 text-sm text-warning">{timesProblem(day)}</p> : null}
        <ol className="mt-3">
          {PUNCH_FIELDS.map((field, index) => {
            const Icon = PUNCHES[field].icon;
            const value = day[field];
            return (
              <li key={field} className="relative">
                {index < 3 ? <span aria-hidden className={cx("absolute left-[1.7rem] top-12 h-[calc(100%-2.5rem)] w-0.5", value ? "bg-accent" : "bg-line")} /> : null}
                <button type="button" onClick={() => onEdit(workOn)} className="ponto-press flex w-full items-center gap-3 rounded-2xl px-2 py-2 text-left hover:bg-surface-2">
                  <span key={value ?? "vazio"} className={cx("z-10 grid h-10 w-10 shrink-0 place-items-center rounded-full", value ? "ponto-pop bg-accent text-accent-ink" : field === next ? "border-2 border-accent bg-surface text-accent" : "border border-line bg-surface text-muted")}>{value ? <Check size={18} /> : <Icon size={18} />}</span>
                  <span className="min-w-0 flex-1 text-sm font-medium">{PUNCHES[field].label}</span>
                  <span className={cx("text-lg font-semibold tabular-nums", !value && "text-muted")}>{value ?? "--:--"}</span>
                  <Pencil size={14} className="text-muted" aria-hidden />
                </button>
              </li>
            );
          })}
        </ol>
      </section>

      <section className="rounded-3xl border border-line bg-surface p-4"><PhotoBox key={workOn} workOn={workOn} work={work} /></section>
    </div>
  );
}
