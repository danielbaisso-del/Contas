import { useState } from "react";
import { WEEKDAYS } from "@/components/ponto/labels";
import type { WorkState } from "@/components/ponto/useWork";
import { Button, Field, Input, Modal } from "@/components/ui";
import { useToast } from "@/context/ToastContext";
import { formatDuration } from "@/domain/workday";
import { cx, errorMessage } from "@/lib/utils";
import { saveWorkSchedule } from "@/services/workdays";

const PRESETS = [
  { label: "Segunda a sexta, 8h", minutes: [0, 480, 480, 480, 480, 480, 0] },
  { label: "Segunda a sexta, 8h48", minutes: [0, 528, 528, 528, 528, 528, 0] },
  { label: "8h e sábado 4h", minutes: [0, 480, 480, 480, 480, 480, 240] },
  { label: "Segunda a sábado, 7h20", minutes: [0, 440, 440, 440, 440, 440, 440] },
  { label: "Segunda a sábado, 6h", minutes: [0, 360, 360, 360, 360, 360, 360] },
];

const numberClass = "w-12 rounded-xl border border-line bg-canvas px-1 py-2 text-center text-base font-semibold tabular-nums outline-none focus:border-accent";

function clamp(text: string, max: number): number {
  return Math.min(max, Math.max(0, Math.trunc(Number(text)) || 0));
}

export function ScheduleSheet({ today, work, onClose }: { today: string; work: WorkState; onClose: () => void }) {
  const toast = useToast();
  const [week, setWeek] = useState(work.settings.weekdayMinutes);
  const [rest, setRest] = useState(String(work.settings.breakMinutes));
  const [tolerance, setTolerance] = useState(String(work.settings.toleranceMinutes));
  const [past, setPast] = useState(!work.configured);
  const [saving, setSaving] = useState(false);

  const setDay = (index: number, minutes: number) => setWeek((current) => current.map((value, position) => (position === index ? minutes : value)));

  async function save() {
    const breakMinutes = Number(rest);
    const toleranceMinutes = Number(tolerance);
    if (!Number.isInteger(breakMinutes) || breakMinutes < 0 || breakMinutes > 480) return toast("O descanso precisa ficar entre 0 e 480 minutos.", "error");
    if (!Number.isInteger(toleranceMinutes) || toleranceMinutes < 0 || toleranceMinutes > 60) return toast("A tolerância precisa ficar entre 0 e 60 minutos.", "error");
    setSaving(true);
    try {
      await saveWorkSchedule({ weekdayMinutes: week, breakMinutes, toleranceMinutes }, past ? "1900-01-01" : today);
      await work.reload();
      toast("Jornada salva.");
      onClose();
    } catch (error) {
      toast(errorMessage(error), "error");
      setSaving(false);
    }
  }

  return (
    <Modal title="Minha jornada" onClose={onClose}>
      <form className="space-y-5" onSubmit={(event) => { event.preventDefault(); void save(); }}>
        <div>
          <p className="text-sm leading-6 text-muted">Quantas horas você combinou de trabalhar em cada dia, sem contar o descanso? Escolha um modelo ou ajuste abaixo.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            {PRESETS.map((preset) => (
              <button key={preset.label} type="button" onClick={() => setWeek(preset.minutes)} aria-pressed={preset.minutes.join() === week.join()} className={cx("ponto-press min-h-10 rounded-full border px-3 py-2 text-sm", preset.minutes.join() === week.join() ? "border-accent bg-accent text-accent-ink" : "border-line")}>{preset.label}</button>
            ))}
          </div>
        </div>
        <div className="space-y-2">
          {[1, 2, 3, 4, 5, 6, 0].map((index) => (
            <div key={index} className="flex items-center gap-1.5 rounded-2xl border border-line px-2.5 py-2 min-[360px]:gap-2 min-[360px]:px-3">
              <span className="w-20 text-sm font-medium">{WEEKDAYS[index]}</span>
              <input type="number" inputMode="numeric" min={0} max={23} aria-label={`Horas em ${WEEKDAYS[index]}`} value={Math.floor(week[index] / 60)} onFocus={(event) => event.target.select()} onChange={(event) => setDay(index, clamp(event.target.value, 23) * 60 + (week[index] % 60))} className={numberClass} />
              <span className="text-sm text-muted">h</span>
              <input type="number" inputMode="numeric" min={0} max={59} aria-label={`Minutos em ${WEEKDAYS[index]}`} value={week[index] % 60} onFocus={(event) => event.target.select()} onChange={(event) => setDay(index, week[index] - (week[index] % 60) + clamp(event.target.value, 59))} className={numberClass} />
              <span className="text-sm text-muted">min</span>
              <span className="ml-auto text-xs font-medium text-income">{week[index] ? "" : "Folga"}</span>
            </div>
          ))}
          <p className="text-right text-sm font-semibold">{formatDuration(week.reduce((sum, value) => sum + value, 0))} por semana</p>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Descanso (minutos)" hint="Usado para prever a sua saída."><Input inputMode="numeric" value={rest} onChange={(event) => setRest(event.target.value)} /></Field>
          <Field label="Tolerância (minutos)" hint="Diferença pequena no dia que não conta."><Input inputMode="numeric" value={tolerance} onChange={(event) => setTolerance(event.target.value)} /></Field>
        </div>
        <label className="flex items-start gap-3 text-sm leading-6">
          <input type="checkbox" className="mt-1 h-5 w-5 accent-accent" checked={past} onChange={(event) => setPast(event.target.checked)} />
          <span>Valer também para os dias que já registrei. Desmarcado, os dias anteriores ficam com a jornada antiga.</span>
        </label>
        <Button type="submit" loading={saving} className="w-full">Salvar jornada</Button>
      </form>
    </Modal>
  );
}
