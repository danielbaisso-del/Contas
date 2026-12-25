import type { LaunchItem } from "@/domain/launches";
import { plainName } from "@/domain/launches";
import { addDays, formatDateBR, monthRange, parseISODate } from "@/lib/dates";
import { formatBRL } from "@/lib/money";
import { normalizeText } from "@/lib/utils";

type Kind = LaunchItem["kind"];

export interface PeriodTotals {
  inCents: number;
  outCents: number;
  leftCents: number;
}

export function periodTotals(items: Array<Pick<LaunchItem, "kind" | "amountCents">>): PeriodTotals {
  let inCents = 0;
  let outCents = 0;
  for (const item of items) {
    if (item.kind === "income") inCents += item.amountCents;
    else outCents += item.amountCents;
  }
  return { inCents, outCents, leftCents: inCents - outCents };
}

/** A frase que traduz os três números do período. */
export function explainTotals({ inCents, outCents, leftCents }: PeriodTotals): string {
  if (!inCents && !outCents) return "Nada marcado ainda. Comece por um gasto ou por um valor recebido.";
  if (!inCents) return "Só há gastos marcados. Marque também o que você recebeu para saber quanto sobra.";
  if (!outCents) return "Só há dinheiro entrando. Marque seus gastos para saber quanto sobra.";
  if (leftCents < 0) return `Os gastos passaram do que entrou em ${formatBRL(-leftCents)}.`;
  if (leftCents === 0) return "Tudo o que entrou tem destino. Não sobra nem falta.";
  const perHundred = Math.round((outCents / inCents) * 100);
  if (perHundred < 1) return "Quase nada do que entrou foi gasto.";
  if (perHundred >= 100) return "Quase tudo o que entrou tem destino.";
  return `De cada R$ 100 que entram, R$ ${perHundred} saem.`;
}

export function dayLabel(iso: string, today: string): string {
  if (iso === today) return "Hoje";
  if (iso === addDays(today, -1)) return "Ontem";
  if (iso === addDays(today, 1)) return "Amanhã";
  const label = parseISODate(iso).toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long" });
  return label.charAt(0).toUpperCase() + label.slice(1);
}

export function daysUntil(iso: string, today: string): number {
  return Math.round((parseISODate(iso).getTime() - parseISODate(today).getTime()) / 86_400_000);
}

export function dueLabel(iso: string, today: string): string {
  const days = daysUntil(iso, today);
  if (days === 0) return "É hoje";
  if (days === 1) return "É amanhã";
  if (days === -1) return "Era ontem";
  if (days < 0) return `Atrasou há ${-days} dias`;
  if (days <= 30) return `Faltam ${days} dias`;
  return formatDateBR(iso);
}

export type DueGroupKey = "late" | "week" | "month" | "later";

export const DUE_GROUPS: Array<{ key: DueGroupKey; title: string }> = [
  { key: "late", title: "Atrasadas" },
  { key: "week", title: "Próximos 7 dias" },
  { key: "month", title: "Próximos 30 dias" },
  { key: "later", title: "Mais para frente" },
];

export function dueGroup(iso: string, today: string): DueGroupKey {
  const days = daysUntil(iso, today);
  if (days < 0) return "late";
  if (days <= 7) return "week";
  return days <= 30 ? "month" : "later";
}

const COMMON: Record<Kind, string[]> = {
  expense: ["Mercado", "Transporte", "Farmácia", "Lanche"],
  income: ["Salário", "Freela", "Venda", "Presente"],
};

/** Primeiro os nomes que a pessoa mais usa, depois os exemplos comuns. */
export function nameSuggestions(items: Array<Pick<LaunchItem, "kind" | "name" | "synthetic">>, kind: Kind, limit = 4): string[] {
  const used = new Map<string, { name: string; count: number }>();
  for (const item of items) {
    if (item.kind !== kind || item.synthetic) continue;
    const name = plainName(item.name);
    if (!name) continue;
    const key = normalizeText(name);
    const current = used.get(key);
    used.set(key, { name: current?.name ?? name, count: (current?.count ?? 0) + 1 });
  }
  const names = [...used.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)).map((item) => item.name);
  for (const name of COMMON[kind]) if (!used.has(normalizeText(name))) names.push(name);
  return names.slice(0, limit);
}

export type PeriodPreset = "month" | "last" | "quarter" | "year";

export const PERIOD_PRESETS: Array<{ key: PeriodPreset; label: string }> = [
  { key: "month", label: "Este mês" },
  { key: "last", label: "Mês passado" },
  { key: "quarter", label: "Últimos 3 meses" },
  { key: "year", label: "Este ano" },
];

export function presetRange(preset: PeriodPreset, today: string): { start: string; end: string } {
  const year = today.slice(0, 4);
  const current = monthRange(today.slice(0, 7));
  if (preset === "month") return current;
  if (preset === "year") return { start: `${year}-01-01`, end: `${year}-12-31` };
  const date = parseISODate(current.start);
  const back = (months: number) => {
    const target = new Date(date.getFullYear(), date.getMonth() - months, 1);
    return monthRange(`${target.getFullYear()}-${String(target.getMonth() + 1).padStart(2, "0")}`);
  };
  if (preset === "last") return back(1);
  return { start: back(2).start, end: current.end };
}

/** Um dia só aparece como data; vários viram uma contagem, para caber no centro do gráfico. */
export function receivedWhen(items: Array<Pick<LaunchItem, "kind" | "date">>): string {
  const days = [...new Set(items.filter((item) => item.kind === "income").map((item) => item.date))];
  if (!days.length) return "";
  return days.length === 1 ? formatDateBR(days[0]) : `em ${days.length} dias`;
}
