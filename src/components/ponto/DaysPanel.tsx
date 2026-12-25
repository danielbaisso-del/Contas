import { BriefcaseBusiness, Camera, ChevronLeft, ChevronRight, Download, House, Pencil } from "lucide-react";
import { useState } from "react";
import { KINDS, WEEKDAYS } from "@/components/ponto/labels";
import { useMarks } from "@/components/ponto/useMarks";
import type { WorkState } from "@/components/ponto/useWork";
import { Button } from "@/components/ui";
import { LOST_DAY_OFF_CENTS, PUNCH_FIELDS, blankDay, dayMark, formatBalance, formatDuration, hasPunch, monthCsv, receivesDayOff, summarizeDay, summarizeMonth, summarizePay, type WorkKind } from "@/domain/workday";
import { calendarCells, formatDateBR, formatMonthLabel, parseISODate, shiftMonth } from "@/lib/dates";
import { formatBRL } from "@/lib/money";
import { cx, downloadText } from "@/lib/utils";

type Tool = "open" | "worked" | "off";

const TOOLS: Array<{ id: Tool; label: string; icon: typeof House }> = [
  { id: "open", label: "Abrir", icon: Pencil },
  { id: "worked", label: "Trabalhei", icon: BriefcaseBusiness },
  { id: "off", label: "Folga", icon: House },
];

const LEGEND = [
  { label: "Trabalhei", tone: "bg-accent/10 border-accent/40" },
  { label: "Folga ou férias", tone: "bg-income-soft border-income" },
  { label: "Feriado", tone: "bg-warning-soft border-warning" },
  { label: "Atestado", tone: "bg-expense-soft border-expense" },
  { label: "Sem a saída", tone: "border-dashed border-warning" },
];

export function DaysPanel({ month, setMonth, today, work, onEdit, onOpenPay }: { month: string; setMonth: (month: string) => void; today: string; work: WorkState; onEdit: (workOn: string) => void; onOpenPay: () => void }) {
  const { days, settings, photos } = work;
  const summary = summarizeMonth(month, days, settings, today);
  const pay = summarizePay(month, days, work.adjustments[month] ?? 0, today);
  const [tool, setTool] = useState<Tool>("open");
  const { mark, saving } = useMarks(work, today);
  const unfinished = new Set(summary.unfinished);
  const cells = calendarCells(month);
  const rows = Array.from({ length: cells.length / 7 }, (_, index) => cells.slice(index * 7, index * 7 + 7));
  const withPhoto = new Set(photos.map((photo) => photo.workOn));
  const list = [...days.values()].filter((day) => day.workOn.startsWith(month) && (dayMark(day) || day.notes)).sort((a, b) => b.workOn.localeCompare(a.workOn));
  const labels = Object.fromEntries(Object.entries(KINDS).map(([kind, item]) => [kind, item.label])) as Record<WorkKind, string>;

  function touch(date: string) {
    const day = days.get(date);
    if (tool === "open" || (day && hasPunch(day))) return onEdit(date);
    void mark([date], dayMark(day) === tool ? null : tool);
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between rounded-2xl border border-line bg-surface">
        <button className="p-3.5" onClick={() => setMonth(shiftMonth(month, -1))} aria-label="Mês anterior"><ChevronLeft size={20} /></button>
        <h2 className="font-semibold">{formatMonthLabel(month)}</h2>
        <button className="p-3.5" onClick={() => setMonth(shiftMonth(month, 1))} aria-label="Próximo mês"><ChevronRight size={20} /></button>
      </div>

      <section className="rounded-2xl border border-line bg-surface px-4 py-3">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs text-muted">A receber neste mês</p>
            <p className="text-2xl font-semibold">{formatBRL(pay.totalCents)}</p>
            <p className="text-xs leading-5 text-muted">{pay.paidDays.length ? `${pay.paidDays.length} ${pay.paidDays.length === 1 ? "dia" : "dias"} × ${formatBRL(LOST_DAY_OFF_CENTS)}${pay.adjustmentCents ? ", com a sua correção" : ""}. Abra o dia para marcar ou tirar.` : "Abra um dia trabalhado e marque Receber folga."}</p>
          </div>
          <Button variant="secondary" className="shrink-0 px-3 py-2 text-xs" onClick={onOpenPay}>Alterar</Button>
        </div>
      </section>

      <dl className="grid grid-cols-3 gap-2 text-center">
        <div className="rounded-2xl border border-line bg-surface p-3"><dt className="text-xs text-muted">Trabalhei</dt><dd className="text-lg font-semibold">{summary.workedDays} {summary.workedDays === 1 ? "dia" : "dias"}</dd></div>
        <div className="rounded-2xl border border-line bg-surface p-3"><dt className="text-xs text-muted">Folgas</dt><dd className="text-lg font-semibold text-income">{summary.daysOff}</dd></div>
        <div className="rounded-2xl border border-line bg-surface p-3"><dt className="text-xs text-muted">Horas extras</dt><dd className="text-lg font-semibold text-income">{formatDuration(summary.extraMinutes)}</dd></div>
      </dl>

      <section className="rounded-3xl border border-line bg-surface p-2 min-[360px]:p-3">
        <p className="px-1 text-sm font-semibold">O que o toque no dia faz?</p>
        <div role="group" aria-label="O que o toque no dia faz" className="mb-3 mt-2 grid grid-cols-3 gap-1.5">
          {TOOLS.map((item) => (
            <button key={item.id} type="button" aria-pressed={tool === item.id} onClick={() => setTool(item.id)} className={cx("ponto-press flex min-h-11 min-w-0 items-center justify-center gap-1.5 rounded-xl border px-1 text-xs font-medium min-[360px]:text-sm", tool === item.id ? (item.id === "off" ? "border-income bg-income-soft font-semibold text-income" : "border-accent bg-accent text-accent-ink") : "border-line text-muted")}><item.icon size={15} className="shrink-0" />{item.label}</button>
          ))}
        </div>
        <div className="grid grid-cols-7 gap-0.5 min-[360px]:gap-1 text-center text-xs text-muted">{["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"].map((name) => <span key={name}>{name}</span>)}</div>
        <div key={month} className={cx("ponto-in mt-2 space-y-1.5", saving && "opacity-70")}>
          {rows.map((row) => (
              <div key={row[0].iso} className="grid grid-cols-7 gap-0.5 min-[360px]:gap-1">
                  {row.map((cell) => {
                    const day = days.get(cell.iso);
                    const result = summarizeDay(day ?? blankDay(cell.iso, settings), settings);
                    const value = dayMark(day);
                    const open = unfinished.has(cell.iso);
                    const paid = receivesDayOff(day);
                    const text = paid ? "+120" : value === "worked" ? (result.status === "done" ? formatDuration(result.workedMinutes) : result.status === "marked" ? "Trab." : "Aberto") : value ? KINDS[value].short : "";
                    const balance = result.balanceMinutes ?? 0;
                    const tone = open ? "border-dashed border-warning text-warning" : value ? `border-transparent ${KINDS[value === "worked" ? "work" : value].tone}` : "border-transparent bg-surface-2 text-muted";
                    return (
                      <button key={cell.iso} disabled={saving} onClick={() => touch(cell.iso)} aria-label={`${formatDateBR(cell.iso)}: ${paid ? "trabalhei, receber folga" : text === "Trab." ? "trabalhei" : text || "sem marcação"}${withPhoto.has(cell.iso) ? ", com foto" : ""}`} className={cx("ponto-press relative flex min-h-[3.6rem] min-w-0 flex-col items-center rounded-xl border py-1", tone, !cell.inMonth && "opacity-50", paid && "ring-2 ring-income", cell.iso === today && "ring-2 ring-accent")}>
                        <span className="text-sm font-semibold text-ink">{Number(cell.iso.slice(8))}</span>
                        <span className={cx("text-[10px] font-semibold leading-3 tracking-tight min-[360px]:text-[11px]", paid && "text-income")}>{text}</span>
                        {balance ? <span className={cx("text-[10px] font-semibold leading-3 tracking-tight min-[360px]:text-[11px]", balance > 0 ? "text-income" : "text-expense")}>{formatBalance(balance)}</span> : null}
                        {withPhoto.has(cell.iso) ? <Camera size={10} className="absolute right-1 top-1 text-muted" /> : null}
                      </button>
                    );
                  })}
              </div>
          ))}
        </div>
        <ul className="mt-3 flex flex-wrap gap-x-3 gap-y-1.5 text-xs text-muted">
          {LEGEND.map((item) => <li key={item.label} className="flex items-center gap-1.5"><span className={cx("h-3 w-3 rounded border", item.tone)} />{item.label}</li>)}
        </ul>
        <p className="mt-2 text-xs text-muted">{tool === "open" ? "Toque no dia para abrir. Em um dia trabalhado, marque Receber folga para somar R$ 120,00." : `Toque nos dias em que você ${tool === "off" ? "folgou" : "trabalhou"}. Toque de novo para desmarcar.`}</p>
      </section>

      <section className="rounded-3xl border border-line bg-surface p-4">
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-semibold">Dia por dia</h3>
          {list.length ? <Button variant="ghost" className="px-2 py-1.5 text-xs" onClick={() => downloadText(`ponto-${month}.csv`, monthCsv(month, days, settings, labels))}><Download size={15} />Baixar planilha</Button> : null}
        </div>
        <div className="mt-2 divide-y divide-line">
          {list.length ? list.map((day) => {
            const result = summarizeDay(day, settings);
            const value = dayMark(day);
            const kind = value && value !== "worked" ? value : "work";
            const Icon = KINDS[kind].icon;
            return (
              <button key={day.workOn} onClick={() => onEdit(day.workOn)} className="flex w-full items-center gap-3 py-3 text-left">
                <span className={cx("grid h-10 w-10 shrink-0 place-items-center rounded-xl", KINDS[kind].tone)}><Icon size={18} /></span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium">{WEEKDAYS[parseISODate(day.workOn).getDay()]}, {Number(day.workOn.slice(8))}</span>
                  <span className="block text-xs tabular-nums text-muted">{hasPunch(day) ? PUNCH_FIELDS.map((field) => day[field]).filter(Boolean).join(" · ") : value === "worked" ? "Trabalhei, sem horários" : value ? KINDS[kind].label : day.notes}{receivesDayOff(day) ? " · receber folga" : ""}</span>
                </span>
                {receivesDayOff(day) ? <span className="text-sm font-semibold tabular-nums text-income">+ {formatBRL(LOST_DAY_OFF_CENTS)}</span> : result.status === "done" ? (
                  <span className="text-right"><span className="block text-sm font-semibold">{formatDuration(result.workedMinutes)}</span><span className={cx("block text-xs", (result.balanceMinutes ?? 0) > 0 ? "text-income" : (result.balanceMinutes ?? 0) < 0 ? "text-expense" : "text-muted")}>{formatBalance(result.balanceMinutes ?? 0)}</span></span>
                ) : null}
              </button>
            );
          }) : <p className="py-2 text-sm text-muted">Nenhum dia registrado neste mês.</p>}
        </div>
      </section>
    </div>
  );
}
