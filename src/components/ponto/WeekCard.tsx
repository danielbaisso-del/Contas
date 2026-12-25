import { BriefcaseBusiness, CheckCheck, House } from "lucide-react";
import { KINDS } from "@/components/ponto/labels";
import type { WorkState } from "@/components/ponto/useWork";
import { useMarks } from "@/components/ponto/useMarks";
import { Button } from "@/components/ui";
import { LOST_DAY_OFF_CENTS, dayMark, receivesDayOff, type WeekSummary } from "@/domain/workday";
import { formatDateBR, weekdayOffset } from "@/lib/dates";
import { formatBRL } from "@/lib/money";
import { cx } from "@/lib/utils";

const SHORT = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"];

const days = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

export function weekText(week: WeekSummary): string {
  const paid = week.bonusCents / LOST_DAY_OFF_CENTS;
  const money = paid ? ` ${paid === 1 ? "1 dia" : `${paid} dias`} marcado${paid === 1 ? "" : "s"} para receber folga.` : "";
  if (!week.worked && !week.off && !week.other) return paid ? money.trim() : "Nenhum dia marcado.";
  const so = `${days(week.worked, "dia trabalhado", "dias trabalhados")} e ${days(week.off, "folga", "folgas")}.${money}`;
  if (week.status === "pending") return `${so} ${week.unmarked.length === 1 ? "Falta marcar 1 dia." : `Faltam marcar ${week.unmarked.length} dias.`}`;
  return so;
}

/** Uma linha do calendário: os sete dias, a explicação e quanto ela soma. */
export function WeekCard({ week, title, today, work, onEdit }: { week: WeekSummary; title?: string; today: string; work: WorkState; onEdit: (workOn: string) => void }) {
  const { mark, saving } = useMarks(work, today);
  const started = week.worked + week.off + week.other > 0;
  return (
    <div className="rounded-3xl border border-line bg-surface p-4">
      <div className="flex items-start justify-between gap-3">
        <h3 className="text-sm font-semibold">{title ?? `${formatDateBR(week.start).slice(0, 5)} a ${formatDateBR(week.end).slice(0, 5)}`}</h3>
        <span className="text-right">
          <span className={cx("block font-semibold tabular-nums", week.bonusCents ? "text-income" : "text-muted")}>{week.bonusCents ? `+ ${formatBRL(week.bonusCents)}` : formatBRL(0)}</span>
        </span>
      </div>
      <div className="mt-3 grid grid-cols-7 gap-1">
        {week.dates.map((date) => {
          const stored = work.days.get(date);
          const value = dayMark(stored);
          const paid = receivesDayOff(stored);
          const Icon = value === "worked" ? BriefcaseBusiness : value ? KINDS[value].icon : null;
          const label = `${value === "worked" ? "trabalhei" : value ? KINDS[value].label.toLowerCase() : "sem marcação"}${paid ? ", receber folga" : ""}`;
          return (
            <button key={date} type="button" onClick={() => onEdit(date)} aria-label={`${formatDateBR(date)}: ${label}`} className="ponto-press flex min-w-0 flex-col items-center gap-1 py-1">
              <span className="text-[11px] text-muted">{SHORT[weekdayOffset(date)]}</span>
              <span key={value ?? "vazio"} className={cx("grid h-9 w-9 place-items-center rounded-full text-sm font-semibold", value ? `ponto-pop ${KINDS[value === "worked" ? "work" : value].tone}` : "border border-dashed border-line text-muted", paid && "ring-2 ring-income", date === today && "ring-2 ring-accent")}>{Icon ? <Icon size={16} /> : Number(date.slice(8))}</span>
            </button>
          );
        })}
      </div>
      <p className="mt-2 text-sm leading-6 text-muted">{weekText(week)}</p>
      {started && week.unmarked.length ? (
        <Button variant="secondary" className="mt-2 w-full" loading={saving} onClick={() => void mark(week.unmarked, "worked", "Dias marcados como trabalhados.")}>
          <CheckCheck size={17} className="shrink-0" />{week.unmarked.length === 1 ? `Trabalhei em ${formatDateBR(week.unmarked[0]).slice(0, 5)}` : `Trabalhei nos ${week.unmarked.length} dias que faltam`}
        </Button>
      ) : null}
    </div>
  );
}

/** Os dois botões grandes de quem só quer dizer se trabalhou ou folgou. */
export function MarkButtons({ value, disabled, onMark }: { value: string | null; disabled?: boolean; onMark: (value: "worked" | "off") => void }) {
  return (
    <div className="grid grid-cols-2 gap-3">
      {([["worked", "Trabalhei", BriefcaseBusiness, "border-accent bg-accent text-accent-ink"], ["off", "Folga", House, "border-income bg-income-soft text-income"]] as const).map(([id, label, Icon, tone]) => (
        <button key={id} type="button" aria-pressed={value === id} disabled={disabled} onClick={() => onMark(id)} className={cx("ponto-press flex min-h-24 flex-col items-center justify-center gap-2 rounded-2xl border-2 text-base font-semibold disabled:opacity-60", value === id ? tone : "border-line bg-surface-2 text-ink")}>
          <Icon key={String(value === id)} size={28} className={value === id ? "ponto-pop" : ""} />{label}
        </button>
      ))}
    </div>
  );
}
