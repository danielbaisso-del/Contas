import { addDays, monthKey, monthRange, weekdayOffset } from "@/lib/dates";

export type WorkKind = "work" | "off" | "holiday" | "vacation" | "sick";
export type PunchField = "clockIn" | "breakStart" | "breakEnd" | "clockOut";
export type PunchTimes = Record<PunchField, string | null>;

export interface WorkDay extends PunchTimes {
  workOn: string;
  kind: WorkKind;
  /** A pessoa marcou "Trabalhei". Quem bateu o ponto também trabalhou, mesmo sem marcar. */
  worked: boolean;
  /** Trabalhou neste dia e vai receber a folga: soma R$ 120,00. */
  paidOff: boolean;
  expectedMinutes: number;
  notes: string | null;
}

export interface WorkSettings {
  /** Minutos de trabalho por dia, sem o descanso. Vale para qualquer dia da semana. */
  dailyMinutes: number;
  breakMinutes: number;
  toleranceMinutes: number;
}

export const DEFAULT_WORK_SETTINGS: WorkSettings = {
  dailyMinutes: 8 * 60 + 24,
  breakMinutes: 60,
  toleranceMinutes: 10,
};

/** Quanto a pessoa recebe por cada dia marcado como receber folga. */
export const LOST_DAY_OFF_CENTS = 120_00;

export const PUNCH_FIELDS: PunchField[] = ["clockIn", "breakStart", "breakEnd", "clockOut"];
export const EMPTY_TIMES: PunchTimes = { clockIn: null, breakStart: null, breakEnd: null, clockOut: null };

const DAY = 1440;
/** Turno aberto há mais tempo que isto é esquecimento, não trabalho em andamento. */
const MAX_OPEN_SHIFT = 16 * 60;

export function toMinutes(time: string): number {
  const [hours, minutes] = time.split(":").map(Number);
  return hours * 60 + minutes;
}

export function nowTime(now: Date): string {
  return `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
}

/** 465 vira "7h45"; 480 vira "8h"; 5 vira "5min". */
export function formatDuration(minutes: number): string {
  const total = Math.round(Math.abs(minutes));
  const hours = Math.floor(total / 60);
  const rest = total % 60;
  if (!hours) return `${rest}min`;
  return rest ? `${hours}h${String(rest).padStart(2, "0")}` : `${hours}h`;
}

export function formatBalance(minutes: number): string {
  if (minutes === 0) return "0h";
  return `${minutes > 0 ? "+" : "−"}${formatDuration(minutes)}`;
}

export function clockLabel(minutes: number): string {
  const value = ((Math.round(minutes) % DAY) + DAY) % DAY;
  return `${String(Math.floor(value / 60)).padStart(2, "0")}:${String(value % 60).padStart(2, "0")}`;
}

/** Põe as batidas numa linha só: um horário menor que o anterior já é do dia seguinte. */
function unroll(times: PunchTimes): Record<PunchField, number | null> {
  const result: Record<PunchField, number | null> = { clockIn: null, breakStart: null, breakEnd: null, clockOut: null };
  let last: number | null = null;
  for (const field of PUNCH_FIELDS) {
    const time = times[field];
    if (!time) continue;
    let value = toMinutes(time);
    if (last != null && value < last) value += DAY;
    result[field] = value;
    last = value;
  }
  return result;
}

export function hasPunch(times: PunchTimes): boolean {
  return PUNCH_FIELDS.some((field) => Boolean(times[field]));
}

/** Diz o que há de errado nos horários, ou null quando estão em ordem. */
export function timesProblem(times: PunchTimes): string | null {
  if (!hasPunch(times)) return null;
  if (!times.clockIn) return "Falta o horário de entrada.";
  if (times.breakEnd && !times.breakStart) return "Falta o horário em que você saiu para o descanso.";
  if (times.clockOut && times.breakStart && !times.breakEnd) return "Falta o horário em que você voltou do descanso.";
  const line = unroll(times);
  const filled = PUNCH_FIELDS.map((field) => line[field]).filter((value): value is number => value != null);
  if (filled[filled.length - 1] - filled[0] >= DAY) return "Os horários estão fora de ordem. Confira a entrada, o descanso e a saída.";
  return null;
}

/** "marked" é o dia marcado como trabalhado, sem horários. */
export type DayStatus = "empty" | "marked" | "working" | "resting" | "done" | "incomplete";

export interface DaySummary {
  status: DayStatus;
  workedMinutes: number;
  breakMinutes: number;
  expectedMinutes: number;
  /** Só existe com o dia fechado. Diferença dentro da tolerância conta como zero. */
  balanceMinutes: number | null;
}

export type DayMark = "worked" | Exclude<WorkKind, "work">;

/** O que vale para o dia, ou null quando nada foi marcado. Quem bateu o ponto trabalhou. */
export function dayMark(day: WorkDay | undefined): DayMark | null {
  if (!day) return null;
  if (hasPunch(day)) return "worked";
  if (day.kind !== "work") return day.kind;
  return day.worked ? "worked" : null;
}

/** Trabalhar na folga é um dia normal, pago pela folga perdida. Em feriado, férias ou atestado, tudo é extra. */
function expectedFor(day: WorkDay): number {
  return day.kind === "work" || day.kind === "off" ? day.expectedMinutes : 0;
}

/** nowMinutes conta a partir da meia-noite do dia do ponto e só vale para o dia em andamento. */
export function summarizeDay(day: WorkDay, settings: WorkSettings, nowMinutes: number | null = null): DaySummary {
  const expected = expectedFor(day);
  const base = { expectedMinutes: expected, balanceMinutes: null };
  if (!hasPunch(day)) return { ...base, status: dayMark(day) === "worked" ? "marked" : "empty", workedMinutes: 0, breakMinutes: 0 };
  if (timesProblem(day)) return { ...base, status: "incomplete", workedMinutes: 0, breakMinutes: 0 };

  const line = unroll(day);
  const start = line.clockIn as number;
  if (line.clockOut != null) {
    const rest = line.breakStart != null && line.breakEnd != null ? line.breakEnd - line.breakStart : 0;
    const worked = line.clockOut - start - rest;
    const difference = worked - expected;
    return { status: "done", workedMinutes: worked, breakMinutes: rest, expectedMinutes: expected, balanceMinutes: Math.abs(difference) <= settings.toleranceMinutes ? 0 : difference };
  }
  if (nowMinutes == null) return { ...base, status: "incomplete", workedMinutes: 0, breakMinutes: 0 };
  if (line.breakStart != null && line.breakEnd == null) {
    return { ...base, status: "resting", workedMinutes: line.breakStart - start, breakMinutes: Math.max(0, nowMinutes - line.breakStart) };
  }
  const rest = line.breakStart != null && line.breakEnd != null ? line.breakEnd - line.breakStart : 0;
  return { ...base, status: "working", workedMinutes: Math.max(0, nowMinutes - start - rest), breakMinutes: rest };
}

/** Hora em que a jornada se completa, contando o descanso feito ou o combinado. */
export function predictedExit(day: WorkDay, settings: WorkSettings): string | null {
  const expected = expectedFor(day);
  if (!day.clockIn || day.clockOut || !expected || timesProblem(day)) return null;
  const line = unroll(day);
  const rest = line.breakStart != null && line.breakEnd != null ? line.breakEnd - line.breakStart : settings.breakMinutes;
  return clockLabel((line.clockIn as number) + expected + rest);
}

export function nextPunch(times: PunchTimes): PunchField | null {
  if (!times.clockIn) return "clockIn";
  if (times.clockOut) return null;
  if (!times.breakStart) return "breakStart";
  if (!times.breakEnd) return "breakEnd";
  return "clockOut";
}

/** CLT, art. 71: 1 hora de descanso acima de 6 horas de trabalho; 15 minutos acima de 4 horas. */
export function shortBreak(summary: DaySummary): number | null {
  if (summary.status !== "done") return null;
  const minimum = summary.workedMinutes > 360 ? 60 : summary.workedMinutes > 240 ? 15 : 0;
  return summary.breakMinutes < minimum ? minimum : null;
}

export function blankDay(workOn: string, settings: WorkSettings): WorkDay {
  return { ...EMPTY_TIMES, workOn, kind: "work", worked: false, paidOff: false, expectedMinutes: settings.dailyMinutes, notes: null };
}

/** Quem entrou ontem à noite e ainda não saiu continua no ponto de ontem. */
export function activeWorkDate(days: Map<string, WorkDay>, today: string, time: string): string {
  const yesterday = addDays(today, -1);
  const previous = days.get(yesterday);
  if (!previous?.clockIn || previous.clockOut || days.get(today)?.clockIn) return today;
  return toMinutes(time) + DAY - toMinutes(previous.clockIn) <= MAX_OPEN_SHIFT ? yesterday : today;
}

export interface MonthSummary {
  workedMinutes: number;
  extraMinutes: number;
  missingMinutes: number;
  balanceMinutes: number;
  workedDays: number;
  /** Só folgas. Feriado, férias e atestado ficam em otherDays. */
  daysOff: number;
  otherDays: number;
  /** Dias que já passaram com o ponto aberto, sem a saída. */
  unfinished: string[];
}

export function summarizeMonth(month: string, days: Map<string, WorkDay>, settings: WorkSettings, today: string): MonthSummary {
  const result: MonthSummary = { workedMinutes: 0, extraMinutes: 0, missingMinutes: 0, balanceMinutes: 0, workedDays: 0, daysOff: 0, otherDays: 0, unfinished: [] };
  for (const day of days.values()) {
    const mark = monthKey(day.workOn) === month ? dayMark(day) : null;
    if (!mark) continue;
    if (mark !== "worked") {
      if (mark === "off") result.daysOff += 1;
      else result.otherDays += 1;
      continue;
    }
    result.workedDays += 1;
    const summary = summarizeDay(day, settings);
    if (summary.status === "incomplete" && day.workOn < today) result.unfinished.push(day.workOn);
    if (summary.status !== "done") continue;
    result.workedMinutes += summary.workedMinutes;
    const balance = summary.balanceMinutes ?? 0;
    result.balanceMinutes += balance;
    if (balance > 0) result.extraMinutes += balance;
    else result.missingMinutes -= balance;
  }
  return result;
}

export interface WeekSummary {
  start: string;
  end: string;
  dates: string[];
  worked: number;
  off: number;
  /** Feriado, férias e atestado: a pessoa não trabalhou, então também não perdeu folga. */
  other: number;
  /** Dias até hoje que a pessoa ainda não marcou. */
  unmarked: string[];
  /** running: a semana não terminou. pending: terminou com dias sem marcar. closed: valor certo. */
  status: "running" | "pending" | "closed";
  /** Soma dos dias desta semana marcados para receber folga. */
  bonusCents: number;
}

/** A semana vai de segunda a domingo, como no calendário. */
export function weekStart(date: string): string {
  return addDays(date, -weekdayOffset(date));
}

export function summarizeWeek(start: string, days: Map<string, WorkDay>, today: string): WeekSummary {
  const dates = Array.from({ length: 7 }, (_, index) => addDays(start, index));
  const end = dates[6];
  let worked = 0;
  let off = 0;
  let other = 0;
  let marked = 0;
  const unmarked: string[] = [];
  for (const date of dates) {
    const mark = dayMark(days.get(date));
    if (mark === "worked" && date > today) continue;
    if (mark) marked += 1;
    else if (date <= today) unmarked.push(date);
    if (mark === "worked") worked += 1;
    else if (mark === "off") off += 1;
    else if (mark) other += 1;
  }
  const status = end <= today && marked === 7 ? "closed" : end >= today ? "running" : "pending";
  const paid = dates.filter((date) => receivesDayOff(days.get(date))).length;
  return { start, end, dates, worked, off, other, unmarked, status, bonusCents: paid * LOST_DAY_OFF_CENTS };
}

/** O dia soma R$ 120,00 só quando a pessoa trabalhou e marcou receber folga. */
export function receivesDayOff(day: WorkDay | undefined): boolean {
  return Boolean(day?.paidOff && dayMark(day) === "worked");
}

/** Semanas que pagam neste mês: as que terminam nele. Cada semana entra em um mês só. */
export function weeksOfMonth(month: string): string[] {
  const { start, end } = monthRange(month);
  const result: string[] = [];
  for (let monday = weekStart(start); addDays(monday, 6) <= end; monday = addDays(monday, 7)) result.push(monday);
  return result;
}

export interface MonthPay {
  weeks: WeekSummary[];
  /** Dias do mês marcados para receber folga, em ordem. */
  paidDays: string[];
  /** R$ 120,00 por dia marcado. */
  calculatedCents: number;
  /** Diferença digitada pela pessoa. */
  adjustmentCents: number;
  totalCents: number;
}

export function summarizePay(month: string, days: Map<string, WorkDay>, adjustmentCents: number, today: string): MonthPay {
  const weeks = weeksOfMonth(month).map((start) => summarizeWeek(start, days, today));
  const paidDays = [...days.values()].filter((day) => day.workOn.startsWith(month) && receivesDayOff(day)).map((day) => day.workOn).sort();
  const calculatedCents = paidDays.length * LOST_DAY_OFF_CENTS;
  return { weeks, paidDays, calculatedCents, adjustmentCents, totalCents: calculatedCents + adjustmentCents };
}

export function totalBalance(days: Map<string, WorkDay>, settings: WorkSettings): number {
  let total = 0;
  for (const day of days.values()) total += summarizeDay(day, settings).balanceMinutes ?? 0;
  return total;
}

/** Último dia completo antes da data, para repetir os horários com um toque. */
export function lastCompleteDay(days: Map<string, WorkDay>, before: string): WorkDay | null {
  let found: WorkDay | null = null;
  for (const day of days.values()) {
    if (day.workOn < before && day.clockIn && day.clockOut && !timesProblem(day) && (!found || day.workOn > found.workOn)) found = day;
  }
  return found;
}

export function monthCsv(month: string, days: Map<string, WorkDay>, settings: WorkSettings, kindLabels: Record<WorkKind, string>): string {
  const cell = (value: string) => `"${(/^[=+\-@\t\r]/.test(value) ? `'${value}` : value).replace(/"/g, '""')}"`;
  const { start, end } = monthRange(month);
  const lines = [["Data", "Tipo", "Receber folga", "Entrada", "Saída para descanso", "Volta do descanso", "Saída", "Trabalhado (min)", "Combinado (min)", "Saldo (min)", "Observação"].map(cell).join(";")];
  for (let date = start; date <= end; date = addDays(date, 1)) {
    const day = days.get(date);
    if (!day) continue;
    const mark = dayMark(day);
    const summary = summarizeDay(day, settings);
    const done = summary.status === "done";
    lines.push([
      cell(date.split("-").reverse().join("/")),
      cell(mark ? kindLabels[mark === "worked" && day.kind === "off" ? "work" : day.kind] : ""),
      cell(receivesDayOff(day) ? "Sim" : ""),
      ...PUNCH_FIELDS.map((field) => cell(day[field] ?? "")),
      done ? String(summary.workedMinutes) : "",
      String(summary.expectedMinutes),
      done ? String(summary.balanceMinutes) : "",
      cell(day.notes ?? ""),
    ].join(";"));
  }
  return `\uFEFF${lines.join("\r\n")}`;
}
