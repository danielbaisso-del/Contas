import { useState } from "react";
import { KINDS, OFF_KINDS, WEEKDAYS } from "@/components/ponto/labels";
import type { WorkState } from "@/components/ponto/useWork";
import { Button, Field, Input } from "@/components/ui";
import { useToast } from "@/context/ToastContext";
import type { WorkDay, WorkKind } from "@/domain/workday";
import { addDays, formatDateBR, parseISODate } from "@/lib/dates";
import { cx, errorMessage } from "@/lib/utils";
import { saveTimeOff } from "@/services/workdays";

const MAX_DAYS = 366;

/** Junta dias seguidos do mesmo tipo: 30 dias de férias viram uma linha só. */
function group(days: WorkDay[]): Array<{ kind: WorkKind; start: string; end: string; count: number }> {
  const result: Array<{ kind: WorkKind; start: string; end: string; count: number }> = [];
  for (const day of [...days].sort((a, b) => a.workOn.localeCompare(b.workOn))) {
    const last = result[result.length - 1];
    if (last && last.kind === day.kind && addDays(last.end, 1) === day.workOn) {
      last.end = day.workOn;
      last.count += 1;
    } else result.push({ kind: day.kind, start: day.workOn, end: day.workOn, count: 1 });
  }
  return result;
}

export function TimeOffPanel({ today, work, onEdit }: { today: string; work: WorkState; onEdit: (workOn: string) => void }) {
  const toast = useToast();
  const [kind, setKind] = useState<WorkKind>("off");
  const [start, setStart] = useState(today);
  const [end, setEnd] = useState(today);
  const [saving, setSaving] = useState(false);
  const [removing, setRemoving] = useState<string | null>(null);
  const year = today.slice(0, 4);
  const off = [...work.days.values()].filter((day) => day.kind !== "work");
  const groups = group(off);
  const next = groups.filter((item) => item.end >= today);
  const past = groups.filter((item) => item.end < today).reverse();

  async function apply(from: string, to: string, value: WorkKind, message: string) {
    const dates: string[] = [];
    for (let date = from; date <= to && dates.length <= MAX_DAYS; date = addDays(date, 1)) dates.push(date);
    if (!from || !to || !dates.length) return toast("A data final precisa ser igual ou depois da inicial.", "error");
    if (dates.length > MAX_DAYS) return toast("Marque no máximo um ano por vez.", "error");
    setSaving(true);
    try {
      work.putDays(await saveTimeOff(dates, value));
      toast(message);
    } catch (error) {
      toast(errorMessage(error), "error");
    } finally {
      setRemoving(null);
      setSaving(false);
    }
  }

  const row = (item: (typeof groups)[number]) => {
    const Icon = KINDS[item.kind].icon;
    return (
      <li key={item.start} className="ponto-in flex items-center gap-3 py-3">
        <span className={cx("grid h-10 w-10 shrink-0 place-items-center rounded-xl", KINDS[item.kind].tone)}><Icon size={18} /></span>
        <button className="min-w-0 flex-1 text-left" onClick={() => onEdit(item.start)}>
          <span className="block text-sm font-medium">{KINDS[item.kind].label}{item.count > 1 ? `, ${item.count} dias` : ""}</span>
          <span className="block text-xs text-muted">{item.count > 1 ? `${formatDateBR(item.start)} até ${formatDateBR(item.end)}` : `${WEEKDAYS[parseISODate(item.start).getDay()]}, ${formatDateBR(item.start)}`}</span>
        </button>
        <Button variant={removing === item.start ? "danger" : "ghost"} className="px-3 py-2 text-xs" disabled={saving} onClick={() => (removing === item.start ? void apply(item.start, item.end, "work", "Folga retirada.") : setRemoving(item.start))}>{removing === item.start ? "Confirmar" : "Retirar"}</Button>
      </li>
    );
  };

  return (
    <div className="space-y-4">
      <dl className="grid grid-cols-4 gap-2 text-center">
        {OFF_KINDS.map((item) => (
          <div key={item} className={cx("min-w-0 rounded-2xl px-1.5 py-2.5 min-[360px]:px-2.5", KINDS[item].tone)}><dd className="text-xl font-semibold">{off.filter((day) => day.kind === item && day.workOn.startsWith(year)).length}</dd><dt className="text-xs">{KINDS[item].label}</dt></div>
        ))}
      </dl>
      <p className="text-center text-xs text-muted">Dias marcados em {year}</p>
      <section className="rounded-3xl border border-line bg-surface p-4">
        <h2 className="font-semibold">Marcar folga</h2>
        <div className="mt-3 flex flex-wrap gap-2">
          {OFF_KINDS.map((item) => {
            const Icon = KINDS[item].icon;
            return <button key={item} type="button" aria-pressed={kind === item} onClick={() => setKind(item)} className={cx("ponto-press inline-flex items-center gap-1.5 min-h-10 rounded-full border px-3 py-2 text-sm", kind === item ? `border-current font-semibold ${KINDS[item].tone}` : "border-line text-muted")}><Icon size={16} />{KINDS[item].label}</button>;
          })}
        </div>
        <div className="mt-4 grid grid-cols-2 gap-3">
          <Field label="Do dia"><Input type="date" value={start} onChange={(event) => { setStart(event.target.value); if (event.target.value > end) setEnd(event.target.value); }} /></Field>
          <Field label="Até o dia"><Input type="date" value={end} min={start} onChange={(event) => setEnd(event.target.value)} /></Field>
        </div>
        <Button className="mt-4 w-full" loading={saving} onClick={() => void apply(start, end, kind, `Marcado como ${KINDS[kind].label.toLowerCase()}.`)}>Marcar</Button>
      </section>
      <section className="rounded-3xl border border-line bg-surface p-4">
        <h2 className="font-semibold">Hoje e próximas</h2>
        {next.length ? <ul className="divide-y divide-line">{next.map(row)}</ul> : <p className="mt-2 text-sm text-muted">Nenhuma folga marcada daqui para a frente.</p>}
      </section>
      {past.length ? <section className="rounded-3xl border border-line bg-surface p-4"><h2 className="font-semibold">Já passaram</h2><ul className="divide-y divide-line">{past.map(row)}</ul></section> : null}
    </div>
  );
}
