import { useState } from "react";
import type { WorkState } from "@/components/ponto/useWork";
import { Button, Field, Input, Modal } from "@/components/ui";
import { useToast } from "@/context/ToastContext";
import { cx, errorMessage } from "@/lib/utils";
import { saveWorkSchedule } from "@/services/workdays";

const PRESETS = [
  { label: "8h24", minutes: 504 },
  { label: "8h", minutes: 480 },
  { label: "8h48", minutes: 528 },
  { label: "7h20", minutes: 440 },
  { label: "6h", minutes: 360 },
];

const numberClass = "w-16 rounded-xl border border-line bg-canvas px-1 py-3 text-center text-2xl font-semibold tabular-nums outline-none focus:border-accent";

function clamp(text: string, max: number): number {
  return Math.min(max, Math.max(0, Math.trunc(Number(text)) || 0));
}

export function ScheduleSheet({ today, work, onClose }: { today: string; work: WorkState; onClose: () => void }) {
  const toast = useToast();
  const [daily, setDaily] = useState(work.settings.dailyMinutes);
  const [rest, setRest] = useState(String(work.settings.breakMinutes));
  const [tolerance, setTolerance] = useState(String(work.settings.toleranceMinutes));
  const [past, setPast] = useState(false);
  const [saving, setSaving] = useState(false);


  async function save() {
    const breakMinutes = Number(rest);
    const toleranceMinutes = Number(tolerance);
    if (!Number.isInteger(breakMinutes) || breakMinutes < 0 || breakMinutes > 480) return toast("O descanso precisa ficar entre 0 e 480 minutos.", "error");
    if (!Number.isInteger(toleranceMinutes) || toleranceMinutes < 0 || toleranceMinutes > 60) return toast("A tolerância precisa ficar entre 0 e 60 minutos.", "error");
    if (!daily) return toast("Diga quantas horas você trabalha por dia.", "error");
    setSaving(true);
    try {
      await saveWorkSchedule({ dailyMinutes: daily, breakMinutes, toleranceMinutes }, past ? "1900-01-01" : today);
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
          <p className="text-sm leading-6 text-muted">Quanto você trabalha por dia, sem contar o descanso? A hora extra é o que passar disso, em qualquer dia da semana.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            {PRESETS.map((preset) => (
              <button key={preset.label} type="button" onClick={() => setDaily(preset.minutes)} aria-pressed={preset.minutes === daily} className={cx("ponto-press min-h-10 rounded-full border px-4 py-2 text-sm", preset.minutes === daily ? "border-accent bg-accent text-accent-ink" : "border-line")}>{preset.label}</button>
            ))}
          </div>
          <div className="mt-4 flex items-center justify-center gap-2">
            <input type="number" inputMode="numeric" min={0} max={23} aria-label="Horas por dia" value={Math.floor(daily / 60)} onFocus={(event) => event.target.select()} onChange={(event) => setDaily(clamp(event.target.value, 23) * 60 + (daily % 60))} className={numberClass} />
            <span className="text-sm text-muted">horas e</span>
            <input type="number" inputMode="numeric" min={0} max={59} aria-label="Minutos por dia" value={daily % 60} onFocus={(event) => event.target.select()} onChange={(event) => setDaily(daily - (daily % 60) + clamp(event.target.value, 59))} className={numberClass} />
            <span className="text-sm text-muted">minutos</span>
          </div>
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
