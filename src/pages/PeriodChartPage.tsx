import { useMemo, useState } from "react";
import { CategoryChart } from "@/components/Charts";
import { KindIcon, PeriodSummary } from "@/components/LaunchViews";
import { order } from "@/components/motion";
import { PageIntro } from "@/components/PageIntro";
import { PeriodScene, SliceScene } from "@/components/scenes";
import { DateBRField, MoneyText } from "@/components/ui";
import { useFinance } from "@/context/FinanceContext";
import { PERIOD_PRESETS, presetRange, receivedWhen, type PeriodPreset } from "@/domain/explain";
import { launchItems, plainName } from "@/domain/launches";
import { formatDateBR } from "@/lib/dates";
import { COLORS } from "@/lib/labels";
import { formatBRL } from "@/lib/money";
import { cx } from "@/lib/utils";

const INTRO = [
  { title: "Cada fatia é um gasto", text: "Quanto maior a fatia, mais dinheiro foi para lá. No centro fica o que entrou no período.", scene: <SliceScene /> },
  { title: "Escolha o período", text: "Toque em Este mês, Mês passado ou outro atalho. Para um período só seu, use Escolher datas.", scene: <PeriodScene /> },
];

export function PeriodChartPage() {
  const { data, today } = useFinance();
  const [preset, setPreset] = useState<PeriodPreset | null>("month");
  const initial = presetRange("month", today);
  const [from, setFrom] = useState(initial.start);
  const [to, setTo] = useState(initial.end);
  const start = from <= to ? from : to;
  const end = from <= to ? to : from;
  const items = useMemo(() => launchItems(data).filter((item) => item.date >= start && item.date <= end), [data, end, start]);
  const received = items.filter((item) => item.kind === "income").reduce((sum, item) => sum + item.amountCents, 0);
  const slices = useMemo(() => {
    const totals = new Map<string, { total: number; date: string }>();
    for (const item of items) {
      if (item.kind !== "expense") continue;
      const name = plainName(item.name);
      const current = totals.get(name);
      totals.set(name, { total: (current?.total ?? 0) + item.amountCents, date: current && current.date < item.date ? current.date : item.date });
    }
    return [...totals.entries()]
      .map(([name, value], index) => ({ name, totalCents: value.total, date: value.date, color: COLORS[index % COLORS.length] }))
      .sort((a, b) => b.totalCents - a.totalCents);
  }, [items]);
  const biggest = slices[0];

  function choose(next: PeriodPreset) {
    const range = presetRange(next, today);
    setPreset(next);
    setFrom(range.start);
    setTo(range.end);
  }

  const chip = "press min-h-10 rounded-full border px-3.5 text-sm font-medium";
  return (
    <div>
      <PageIntro id="grafico" title="Gráfico" steps={INTRO} />
      <div className="space-y-4">
        <div className="flex flex-wrap gap-2" role="group" aria-label="Período">
          {PERIOD_PRESETS.map((item) => <button key={item.key} type="button" aria-pressed={preset === item.key} className={cx(chip, preset === item.key ? "border-accent bg-accent text-white" : "border-line bg-surface")} onClick={() => choose(item.key)}>{item.label}</button>)}
          <button type="button" aria-pressed={!preset} className={cx(chip, preset ? "border-line bg-surface" : "border-accent bg-accent text-white")} onClick={() => setPreset(null)}>Escolher datas</button>
        </div>
        {preset ? null : (
          <div className="rise grid gap-3 sm:grid-cols-2">
            <DateBRField label="De" value={from} onChange={setFrom} />
            <DateBRField label="Até" value={to} onChange={setTo} />
          </div>
        )}
        <p key={`${start}-${end}`} className="fade-in text-sm text-muted">De {formatDateBR(start)} até {formatDateBR(end)}</p>
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 lg:items-start">
          <PeriodSummary title="Resumo do período" items={items} />
          <article className="rounded-3xl border border-line bg-surface p-4 sm:p-5">
            <h2 className="font-semibold">Para onde foi o dinheiro</h2>
            {biggest ? <p className="mb-4 mt-1 text-sm leading-6 text-muted">O maior gasto foi <strong className="font-semibold text-ink">{biggest.name}</strong>, com {formatBRL(biggest.totalCents)}.</p> : null}
            <CategoryChart key={`${start}-${end}`} receivedCents={received} receivedOn={receivedWhen(items)} slices={slices} />
          </article>
        </div>
        <article className="rounded-3xl border border-line bg-surface p-4 sm:p-5">
          <h2 className="font-semibold">Lançamentos do período</h2>
          <div key={`${start}-${end}`} className="mt-2 divide-y divide-line">
            {items.length ? items.map((item, index) => (
              <div key={item.id} className="row-in flex items-center gap-3 py-2.5 text-sm" style={order(index)}>
                <KindIcon kind={item.kind} />
                <span className="min-w-0 flex-1"><span className="block truncate font-medium">{item.name}</span><span className="block text-xs text-muted">{formatDateBR(item.date)}</span></span>
                <span className="font-semibold"><MoneyText cents={item.kind === "income" ? item.amountCents : -item.amountCents} tone="auto" /></span>
              </div>
            )) : <p className="py-3 text-sm text-muted">Nada neste período. Escolha outro ou marque um gasto no Calendário.</p>}
          </div>
        </article>
      </div>
    </div>
  );
}
