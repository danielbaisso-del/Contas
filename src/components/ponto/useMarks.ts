import { useState } from "react";
import type { WorkState } from "@/components/ponto/useWork";
import { useToast } from "@/context/ToastContext";
import { hasPunch, type DayMark } from "@/domain/workday";
import { errorMessage } from "@/lib/utils";
import { markWorkDays } from "@/services/workdays";

/** Marca dias sem horários. null tira a marcação. */
export function useMarks(work: WorkState, today: string) {
  const toast = useToast();
  const [saving, setSaving] = useState(false);

  async function mark(dates: string[], value: DayMark | null, message?: string): Promise<boolean> {
    if (value === "worked" && dates.some((date) => date > today)) {
      toast("Esse dia ainda não chegou. Marque o trabalho quando ele acontecer.", "error");
      return false;
    }
    // Dia com ponto batido é dia trabalhado: só muda na tela do dia, onde os horários aparecem.
    const free = dates.filter((date) => {
      const day = work.days.get(date);
      return !day || !hasPunch(day);
    });
    const kept = dates.length - free.length;
    if (!free.length) {
      toast("Esse dia tem horários marcados. Apague os horários antes de mudar.", "error");
      return false;
    }
    setSaving(true);
    try {
      work.putDays(await markWorkDays(free, { kind: value && value !== "worked" ? value : "work", worked: value === "worked" }));
      if (kept) toast(`Marcado. ${kept === 1 ? "Um dia com horários ficou como trabalhado." : `${kept} dias com horários ficaram como trabalhados.`}`);
      else if (message) toast(message);
      return true;
    } catch (error) {
      toast(errorMessage(error), "error");
      return false;
    } finally {
      setSaving(false);
    }
  }

  return { mark, saving };
}
