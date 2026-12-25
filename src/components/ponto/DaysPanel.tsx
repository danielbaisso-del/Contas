import { Camera, ChevronLeft, ChevronRight, Download } from "lucide-react";
import { KINDS, WEEKDAYS } from "@/components/ponto/labels";
import type { WorkState } from "@/components/ponto/useWork";
import { Button } from "@/components/ui";
import { PUNCH_FIELDS, blankDay, formatBalance, formatDuration, hasPunch, monthCsv, summarizeDay, summarizeMonth, type WorkKind } from "@/domain/workday";
import { calendarCells, formatDateBR, formatMonthLabel, parseISODate, shiftMonth } from "@/lib/dates";
import { cx, downloadText } from "@/lib/utils";

const LEGEND = [
  { label: "Trabalhado", tone: "bg-accent/10 border-accent/40" },
  { label: "Folga ou férias", tone: "bg-income-soft border-income" },
  { label: "Feriado", tone: "bg-warning-soft border-warning" },
  { label: "Atestado", tone: "bg-expense-soft border-expense" },
  { label: "Falta preencher", tone: "border-dashed border-warning" },
];

export function DaysPanel({ month, setMonth, today, work, onEdit }: { month: string; setMonth: (month: string) => void; today: string; work: WorkState; onEdit: (workOn: string) => void }) {
  const { days, settings, photos } = work;
  const summary = summarizeMonth(month, days, settings, today);
  const pending = new Set(summary.pending);
  const withPhoto = new Set(photos.map((photo) => photo.workOn));
  const list = [...days.values()].filter((day) => day.workOn.startsWith(month)).sort((a, b) => b.workOn.localeCompare(a.workOn));
  const labels = Object.fromEntries(Object.entries(KINDS).map(([kind, item]) => [kind, item.label])) as Record<WorkKind, string>;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between rounded-2xl border border-line bg-surface">
        <button className="p-3.5" onClick={() => setMonth(shiftMonth(month, -1))} aria-label="Mês anterior"><ChevronLeft size={20} /></button>
        <h2 className="font-semibold">{formatMonthLabel(month)}</h2>
        <button className="p-3.5" onClick={() => setMonth(shiftMonth(month, 1))} aria-label="Próximo mês"><ChevronRight size={20} /></button>
      </div>

      <dl className="grid grid-cols-3 gap-2 text-center">
        <div className="rounded-2xl border border-line bg-surface p-3"><dt className="text-xs text-muted">Trabalhou</dt><dd className="text-lg font-semibold">{formatDuration(summary.workedMinutes)}</dd></div>
        <div className="rounded-2xl border border-line bg-surface p-3"><dt className="text-xs text-muted">Horas extras</dt><dd className="text-lg font-semibold text-income">{formatDuration(summary.extraMinutes)}</dd></div>
        <div className="rounded-2xl border border-line bg-surface p-3"><dt className="text-xs text-muted">Horas a menos</dt><dd className="text-lg font-semibold text-expense">{formatDuration(summary.missingMinutes)}</dd></div>
      </dl>

      <section className="rounded-3xl border border-line bg-surface p-2 min-[360px]:p-3">
        <div className="grid grid-cols-7 gap-0.5 min-[360px]:gap-1 text-center text-xs text-muted">{["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"].map((name) => <span key={name}>{name}</span>)}</div>
        <div key={month} className="ponto-in mt-2 grid grid-cols-7 gap-0.5 min-[360px]:gap-1">
          {calendarCells(month).map((cell) => {
            if (!cell.inMonth) return <span key={cell.iso} />;
            const day = days.get(cell.iso);
            const result = summarizeDay(day ?? blankDay(cell.iso, settings), settings);
            const missing = pending.has(cell.iso);
            const kind = day?.kind ?? "work";
            const text = missing ? "Falta" : result.status === "done" ? formatDuration(result.workedMinutes) : day && hasPunch(day) ? "Aberto" : KINDS[kind].short;
            const balance = result.balanceMinutes ?? 0;
            const tone = missing ? "border-dashed border-warning text-warning" : kind !== "work" ? `border-transparent ${KINDS[kind].tone}` : day && hasPunch(day) ? "border-transparent bg-accent/10 text-accent" : "border-transparent bg-surface-2 text-muted";
            return (
              <button key={cell.iso} onClick={() => onEdit(cell.iso)} aria-label={`${formatDateBR(cell.iso)}: ${text || "sem registro"}${withPhoto.has(cell.iso) ? ", com foto" : ""}`} className={cx("ponto-press relative flex min-h-[3.9rem] min-w-0 flex-col items-center rounded-xl border py-1", tone, cell.iso === today && "ring-2 ring-accent")}>
                <span className="text-sm font-semibold text-ink">{Number(cell.iso.slice(8))}</span>
                <span className="text-[10px] font-semibold leading-3 tracking-tight min-[360px]:text-[11px]">{text}</span>
                {balance ? <span className={cx("text-[10px] font-semibold leading-3 tracking-tight min-[360px]:text-[11px]", balance > 0 ? "text-income" : "text-expense")}>{formatBalance(balance)}</span> : null}
                {withPhoto.has(cell.iso) ? <Camera size={10} className="absolute right-1 top-1 text-muted" /> : null}
              </button>
            );
          })}
        </div>
        <ul className="mt-3 flex flex-wrap gap-x-3 gap-y-1.5 text-xs text-muted">
          {LEGEND.map((item) => <li key={item.label} className="flex items-center gap-1.5"><span className={cx("h-3 w-3 rounded border", item.tone)} />{item.label}</li>)}
        </ul>
        <p className="mt-2 text-xs text-muted">Toque em qualquer dia para preencher ou corrigir.</p>
      </section>

      <section className="rounded-3xl border border-line bg-surface p-4">
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-semibold">Dia por dia</h3>
          {list.length ? <Button variant="ghost" className="px-2 py-1.5 text-xs" onClick={() => downloadText(`ponto-${month}.csv`, monthCsv(month, days, settings, labels))}><Download size={15} />Baixar planilha</Button> : null}
        </div>
        <div className="mt-2 divide-y divide-line">
          {list.length ? list.map((day) => {
            const result = summarizeDay(day, settings);
            const Icon = KINDS[day.kind].icon;
            return (
              <button key={day.workOn} onClick={() => onEdit(day.workOn)} className="flex w-full items-center gap-3 py-3 text-left">
                <span className={cx("grid h-10 w-10 shrink-0 place-items-center rounded-xl", KINDS[day.kind].tone)}><Icon size={18} /></span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium">{WEEKDAYS[parseISODate(day.workOn).getDay()]}, {Number(day.workOn.slice(8))}</span>
                  <span className="block text-xs tabular-nums text-muted">{hasPunch(day) ? PUNCH_FIELDS.map((field) => day[field]).filter(Boolean).join(" · ") : KINDS[day.kind].label}</span>
                </span>
                {result.status === "done" ? (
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
