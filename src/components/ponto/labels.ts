import { BriefcaseBusiness, Coffee, HeartPulse, House, LogIn, Palmtree, PartyPopper, Undo2, type LucideIcon } from "lucide-react";
import type { PunchField, WorkKind } from "@/domain/workday";

export const PUNCHES: Record<PunchField, { label: string; action: string; done: string; icon: LucideIcon }> = {
  clockIn: { label: "Entrada", action: "Cheguei no serviço", done: "Entrada registrada. Bom trabalho!", icon: LogIn },
  breakStart: { label: "Saída para o descanso", action: "Saí para o descanso", done: "Bom descanso!", icon: Coffee },
  breakEnd: { label: "Volta do descanso", action: "Voltei do descanso", done: "Volta registrada.", icon: Undo2 },
  clockOut: { label: "Saída do serviço", action: "Saí do serviço", done: "Saída registrada. Até a próxima!", icon: House },
};

export const KINDS: Record<WorkKind, { label: string; short: string; icon: LucideIcon; tone: string }> = {
  work: { label: "Trabalho", short: "", icon: BriefcaseBusiness, tone: "bg-accent/10 text-accent" },
  off: { label: "Folga", short: "Folga", icon: House, tone: "bg-income-soft text-income" },
  holiday: { label: "Feriado", short: "Feriado", icon: PartyPopper, tone: "bg-warning-soft text-warning" },
  vacation: { label: "Férias", short: "Férias", icon: Palmtree, tone: "bg-income-soft text-income" },
  sick: { label: "Atestado", short: "Atest.", icon: HeartPulse, tone: "bg-expense-soft text-expense" },
};

export const OFF_KINDS: WorkKind[] = ["off", "holiday", "vacation", "sick"];
export const WEEKDAYS = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];
