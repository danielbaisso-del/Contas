import { CalendarDays, ChartNoAxesColumn, CircleHelp, Clock3, Palmtree, SlidersHorizontal } from "lucide-react";
import { useEffect, useState } from "react";
import "@/components/ponto/ponto.css";
import { DaySheet } from "@/components/ponto/DaySheet";
import { DaysPanel } from "@/components/ponto/DaysPanel";
import { MonthsPanel } from "@/components/ponto/MonthsPanel";
import { ScheduleSheet } from "@/components/ponto/ScheduleSheet";
import { TimeOffPanel } from "@/components/ponto/TimeOffPanel";
import { TodayPanel } from "@/components/ponto/TodayPanel";
import { useWork } from "@/components/ponto/useWork";
import { Button } from "@/components/ui";
import { currentMonth, todayISO } from "@/lib/dates";
import { cx } from "@/lib/utils";

const TABS = [
  { id: "today", label: "Hoje", icon: Clock3 },
  { id: "days", label: "Dias", icon: CalendarDays },
  { id: "months", label: "Meses", icon: ChartNoAxesColumn },
  { id: "off", label: "Folgas", icon: Palmtree },
] as const;

type Tab = (typeof TABS)[number]["id"];

export function PontoPage() {
  const work = useWork();
  const [now, setNow] = useState(() => new Date());
  const today = todayISO(now);
  const [tab, setTab] = useState<Tab>("today");
  const [month, setMonth] = useState(currentMonth());
  const [editing, setEditing] = useState<string | null>(null);
  const [schedule, setSchedule] = useState(false);

  useEffect(() => {
    const tick = () => setNow(new Date());
    const timer = window.setInterval(tick, 10_000);
    document.addEventListener("visibilitychange", tick);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
    };
  }, []);

  if (work.loading) return <div className="py-20 text-center text-sm text-muted">Abrindo seu ponto...</div>;
  if (work.error) {
    return (
      <div className="mx-auto max-w-2xl rounded-3xl border border-line bg-surface p-6 text-sm leading-6">
        <p>{work.error}</p>
        <Button className="mt-4" onClick={() => void work.reload()}>Tentar de novo</Button>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-xl font-semibold sm:text-2xl">Ponto</h1>
        <Button variant="secondary" className="px-3 py-2 text-xs sm:text-sm" onClick={() => setSchedule(true)}><SlidersHorizontal size={16} />Minha jornada</Button>
      </div>

      <div role="group" aria-label="Partes do ponto" className="grid grid-cols-4 gap-1 rounded-2xl border border-line bg-surface p-1">
        {TABS.map((item) => (
          <button key={item.id} aria-pressed={tab === item.id} onClick={() => setTab(item.id)} className={cx("ponto-press flex flex-col items-center gap-1 rounded-xl py-2 text-xs font-medium transition-colors", tab === item.id ? "bg-accent text-accent-ink" : "text-muted")}>
            <item.icon size={18} />{item.label}
          </button>
        ))}
      </div>

      {!work.configured ? (
        <section className="ponto-in rounded-3xl border border-accent/40 bg-accent/5 p-4">
          <h2 className="font-semibold">Primeiro, conte a sua jornada</h2>
          <p className="mt-1 text-sm leading-6 text-muted">Com ela o app calcula hora extra e a hora de ir embora. Por enquanto, estou usando 8 horas, de segunda a sexta.</p>
          <Button className="mt-3" onClick={() => setSchedule(true)}>Definir minha jornada</Button>
        </section>
      ) : null}

      <div key={tab} className="ponto-in">
        {tab === "today" ? <TodayPanel now={now} work={work} onEdit={setEditing} /> : null}
        {tab === "days" ? <DaysPanel month={month} setMonth={setMonth} today={today} work={work} onEdit={setEditing} /> : null}
        {tab === "months" ? <MonthsPanel today={today} work={work} onOpen={(value) => { setMonth(value); setTab("days"); }} /> : null}
        {tab === "off" ? <TimeOffPanel today={today} work={work} onEdit={setEditing} /> : null}
      </div>

      <details className="rounded-3xl border border-line bg-surface p-4">
        <summary className="flex cursor-pointer items-center gap-2 text-sm font-semibold"><CircleHelp size={18} className="text-accent" />Como funciona</summary>
        <ol className="mt-3 list-decimal space-y-2 pl-5 text-sm leading-6 text-muted">
          <li>Em <strong className="text-ink">Hoje</strong>, toque no botão grande a cada passo: chegou, saiu para o descanso, voltou e foi embora.</li>
          <li>Se quiser, tire uma foto do papel de ponto. Ela fica guardada no dia e só você vê.</li>
          <li>Em <strong className="text-ink">Dias</strong>, veja o mês inteiro e toque em um dia para corrigir.</li>
          <li>Em <strong className="text-ink">Meses</strong>, acompanhe seu saldo de horas.</li>
          <li>Em <strong className="text-ink">Folgas</strong>, marque folga, feriado, férias ou atestado.</li>
        </ol>
      </details>

      {editing ? <DaySheet workOn={editing} work={work} onClose={() => setEditing(null)} /> : null}
      {schedule ? <ScheduleSheet today={today} work={work} onClose={() => setSchedule(false)} /> : null}
    </div>
  );
}
