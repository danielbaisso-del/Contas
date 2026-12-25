import { describe, expect, it } from "vitest";
import { DEFAULT_WORK_SETTINGS as settings, activeWorkDate, blankDay, formatBalance, formatDuration, monthCsv, nextPunch, predictedExit, shortBreak, summarizePay, summarizeWeek, weeksOfMonth, summarizeDay, summarizeMonth, timesProblem, type WorkDay } from "./workday";

const monday = "2026-12-21";

function day(patch: Partial<WorkDay>, workOn = monday): WorkDay {
  return { ...blankDay(workOn, settings), ...patch };
}

const full = { clockIn: "08:00", breakStart: "12:00", breakEnd: "13:00", clockOut: "17:24" };
const map = (...days: WorkDay[]) => new Map(days.map((item) => [item.workOn, item]));

describe("cálculo do dia", () => {
  it("desconta o descanso e fecha a jornada", () => {
    expect(summarizeDay(day(full), settings)).toEqual({ status: "done", workedMinutes: 504, breakMinutes: 60, expectedMinutes: 504, balanceMinutes: 0 });
  });

  it("ignora diferença até a tolerância e conta tudo quando passa dela", () => {
    expect(summarizeDay(day({ ...full, clockOut: "17:34" }), settings).balanceMinutes).toBe(0);
    expect(summarizeDay(day({ ...full, clockOut: "17:35" }), settings).balanceMinutes).toBe(11);
    expect(summarizeDay(day({ ...full, clockOut: "16:54" }), settings).balanceMinutes).toBe(-30);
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

  it("conta tudo como extra no feriado, mas não na folga, que já paga pela semana", () => {
    expect(summarizeDay(day({ ...full, kind: "holiday" }), settings).balanceMinutes).toBe(504);
    expect(summarizeDay(day({ ...full, kind: "off" }), settings).balanceMinutes).toBe(0);
  });

  it("usa a mesma jornada no fim de semana", () => {
    expect(summarizeDay(day(full, "2026-12-27"), settings).balanceMinutes).toBe(0);
  });

  it("acompanha o dia em andamento", () => {
    expect(summarizeDay(day({ clockIn: "08:00" }), settings, 600)).toMatchObject({ status: "working", workedMinutes: 120 });
    expect(summarizeDay(day({ clockIn: "08:00", breakStart: "12:00" }), settings, 750)).toMatchObject({ status: "resting", workedMinutes: 240, breakMinutes: 30 });
    expect(summarizeDay(day({ clockIn: "08:00" }), settings).status).toBe("incomplete");
  });

  it("prevê a saída com o descanso combinado e depois com o real", () => {
    expect(predictedExit(day({ clockIn: "08:10" }), settings)).toBe("17:34");
    expect(predictedExit(day({ clockIn: "08:10", breakStart: "12:00", breakEnd: "13:30" }), settings)).toBe("18:04");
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
  it("soma extras e folgas, e não cobra dia sem marcação", () => {
    const days = map(day({ ...full, clockOut: "18:24" }), day({ ...full, clockOut: "16:54" }, "2026-12-22"), day({ kind: "off" }, "2026-12-23"), day({ clockIn: "08:00" }, "2026-12-24"), day({ worked: true }, "2026-12-26"));
    expect(summarizeMonth("2026-12", days, settings, "2026-12-31")).toEqual({
      workedMinutes: 1038, extraMinutes: 60, missingMinutes: 30, balanceMinutes: 30, workedDays: 4, daysOff: 1, otherDays: 0, unfinished: ["2026-12-24"],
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

describe("escala 5x2", () => {
  // Cada letra é um dia, de segunda a domingo: T trabalhou, F folgou, A atestado, ponto sem marcação.
  const week = (pattern: string, monday = "2026-12-14") => map(...[...pattern].flatMap((letter, index) => {
    const date = `${monday.slice(0, 8)}${String(Number(monday.slice(8)) + index).padStart(2, "0")}`;
    return letter === "." ? [] : [day(letter === "T" ? { worked: true } : { kind: letter === "F" ? "off" : "sick" }, date)];
  }));
  const result = (pattern: string, today = "2026-12-31") => summarizeWeek("2026-12-14", week(pattern), today);

  it("não soma folga sozinha: só o dia marcado para receber", () => {
    expect(result("TTTTTFF")).toMatchObject({ status: "closed", bonusCents: 0 });
    expect(result("TTFTTTT")).toMatchObject({ status: "closed", off: 1, bonusCents: 0 });
    expect(result("TTTTTTT")).toMatchObject({ status: "closed", off: 0, bonusCents: 0 });
    const paid = week("TTFTTTT");
    paid.set("2026-12-16", day({ worked: true, paidOff: true }, "2026-12-16"));
    paid.set("2026-12-18", day({ worked: true, paidOff: true }, "2026-12-18"));
    expect(summarizeWeek("2026-12-14", paid, "2026-12-31").bonusCents).toBe(24000);
  });

  it("não dá valor certo para semana com dia sem marcar ou em andamento", () => {
    expect(result("..F....")).toMatchObject({ status: "pending", bonusCents: 0, unmarked: ["2026-12-14", "2026-12-15", "2026-12-17", "2026-12-18", "2026-12-19", "2026-12-20"] });
    expect(result("TTTTTT.", "2026-12-19")).toMatchObject({ status: "running", unmarked: [], bonusCents: 0 });
    expect(result("TTTTTTT", "2026-12-20").status).toBe("closed");
  });

  it("conta como trabalho a folga em que a pessoa bateu o ponto", () => {
    const days = week("TTTTTFF");
    days.set("2026-12-19", day({ ...full, kind: "off" }, "2026-12-19"));
    expect(summarizeWeek("2026-12-14", days, "2026-12-31")).toMatchObject({ worked: 6, off: 1, bonusCents: 0 });
  });

  it("põe cada semana no mês em que ela termina", () => {
    expect(weeksOfMonth("2026-12")).toEqual(["2026-11-30", "2026-12-07", "2026-12-14", "2026-12-21"]);
    expect(weeksOfMonth("2027-01")[0]).toBe("2026-12-28");
  });

  it("soma 120 por dia marcado e aplica a correção do mês", () => {
    const days = week("TTTTTTT");
    days.set("2026-12-14", day({ worked: true, paidOff: true }, "2026-12-14"));
    days.set("2026-12-15", day({ worked: true, paidOff: true }, "2026-12-15"));
    days.set("2026-12-16", day({ kind: "off", paidOff: true }, "2026-12-16"));
    expect(summarizePay("2026-12", days, -4000, "2026-12-26")).toMatchObject({
      paidDays: ["2026-12-14", "2026-12-15"],
      calculatedCents: 24000,
      adjustmentCents: -4000,
      totalCents: 20000,
    });
  });
});
