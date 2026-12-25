import { describe, expect, it } from "vitest";
import { DEFAULT_WORK_SETTINGS as settings, activeWorkDate, blankDay, formatBalance, formatDuration, monthCsv, nextPunch, predictedExit, shortBreak, summarizeDay, summarizeMonth, timesProblem, type WorkDay } from "./workday";

const monday = "2026-12-21";

function day(patch: Partial<WorkDay>, workOn = monday): WorkDay {
  return { ...blankDay(workOn, settings), ...patch };
}

const full = { clockIn: "08:00", breakStart: "12:00", breakEnd: "13:00", clockOut: "17:00" };
const map = (...days: WorkDay[]) => new Map(days.map((item) => [item.workOn, item]));

describe("cálculo do dia", () => {
  it("desconta o descanso e fecha a jornada", () => {
    expect(summarizeDay(day(full), settings)).toEqual({ status: "done", workedMinutes: 480, breakMinutes: 60, expectedMinutes: 480, balanceMinutes: 0 });
  });

  it("ignora diferença até a tolerância e conta tudo quando passa dela", () => {
    expect(summarizeDay(day({ ...full, clockOut: "17:10" }), settings).balanceMinutes).toBe(0);
    expect(summarizeDay(day({ ...full, clockOut: "17:11" }), settings).balanceMinutes).toBe(11);
    expect(summarizeDay(day({ ...full, clockOut: "16:30" }), settings).balanceMinutes).toBe(-30);
  });

  it("aceita turno que passa da meia-noite", () => {
    const night = day({ clockIn: "22:00", breakStart: "01:00", breakEnd: "02:00", clockOut: "07:00" });
    expect(timesProblem(night)).toBeNull();
    expect(summarizeDay(night, settings).workedMinutes).toBe(480);
  });

  it("recusa horários fora de ordem ou faltando", () => {
    expect(timesProblem({ ...full, breakStart: "13:00", breakEnd: "12:00" })).toMatch(/fora de ordem/);
    expect(timesProblem({ ...full, clockIn: null })).toMatch(/entrada/);
    expect(timesProblem({ ...full, breakEnd: null })).toMatch(/voltou/);
  });

  it("conta tudo como extra quando trabalha na folga", () => {
    expect(summarizeDay(day({ ...full, kind: "holiday" }), settings).balanceMinutes).toBe(480);
  });

  it("acompanha o dia em andamento", () => {
    expect(summarizeDay(day({ clockIn: "08:00" }), settings, 600)).toMatchObject({ status: "working", workedMinutes: 120 });
    expect(summarizeDay(day({ clockIn: "08:00", breakStart: "12:00" }), settings, 750)).toMatchObject({ status: "resting", workedMinutes: 240, breakMinutes: 30 });
    expect(summarizeDay(day({ clockIn: "08:00" }), settings).status).toBe("incomplete");
  });

  it("prevê a saída com o descanso combinado e depois com o real", () => {
    expect(predictedExit(day({ clockIn: "08:10" }), settings)).toBe("17:10");
    expect(predictedExit(day({ clockIn: "08:10", breakStart: "12:00", breakEnd: "13:30" }), settings)).toBe("17:40");
  });

  it("avisa descanso menor que o mínimo", () => {
    expect(shortBreak(summarizeDay(day({ ...full, breakEnd: "12:30" }), settings))).toBe(60);
    expect(shortBreak(summarizeDay(day(full), settings))).toBeNull();
  });
});

describe("sequência das batidas", () => {
  it("segue entrada, descanso, volta e saída", () => {
    expect(nextPunch(day({}))).toBe("clockIn");
    expect(nextPunch(day({ clockIn: "08:00" }))).toBe("breakStart");
    expect(nextPunch(day({ clockIn: "08:00", breakStart: "12:00" }))).toBe("breakEnd");
    expect(nextPunch(day({ ...full, clockOut: null }))).toBe("clockOut");
    expect(nextPunch(day(full))).toBeNull();
  });

  it("mantém no dia anterior o turno da noite, mas não o ponto esquecido", () => {
    expect(activeWorkDate(map(day({ clockIn: "22:00" })), "2026-12-22", "02:00")).toBe(monday);
    expect(activeWorkDate(map(day({ clockIn: "08:00" })), "2026-12-22", "08:00")).toBe("2026-12-22");
    expect(activeWorkDate(map(day(full)), "2026-12-22", "02:00")).toBe("2026-12-22");
  });
});

describe("mês", () => {
  it("soma extras, faltas, folgas e pendências sem cobrar antes do primeiro registro", () => {
    const days = map(day({ ...full, clockOut: "18:00" }), day({ ...full, clockOut: "16:30" }, "2026-12-22"), day({ kind: "off" }, "2026-12-23"), day({ clockIn: "08:00" }, "2026-12-24"));
    expect(summarizeMonth("2026-12", days, settings, "2026-12-26")).toEqual({
      workedMinutes: 990, extraMinutes: 60, missingMinutes: 30, balanceMinutes: 30, workedDays: 2, daysOff: 1, pending: ["2026-12-24", "2026-12-25"],
    });
  });

  it("protege a planilha de fórmulas nas observações", () => {
    const csv = monthCsv("2026-12", map(day({ ...full, notes: "=1+1" })), settings, { work: "Trabalho", off: "Folga", holiday: "Feriado", vacation: "Férias", sick: "Atestado" });
    expect(csv).toContain('"\'=1+1"');
  });
});

it("escreve durações como se fala", () => {
  expect(formatDuration(465)).toBe("7h45");
  expect(formatDuration(480)).toBe("8h");
  expect(formatBalance(-5)).toBe("−5min");
});
