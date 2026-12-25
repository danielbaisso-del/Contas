import { describe, expect, it } from "vitest";
import { dayLabel, dueGroup, dueLabel, explainTotals, nameSuggestions, periodTotals, presetRange } from "@/domain/explain";
import { amountLines } from "@/domain/launches";

const today = "2026-12-25";

describe("explicações", () => {
  it("soma o período e traduz em uma frase", () => {
    const totals = periodTotals([{ kind: "income", amountCents: 100_000 }, { kind: "expense", amountCents: 48_000 }]);
    expect(totals).toEqual({ inCents: 100_000, outCents: 48_000, leftCents: 52_000 });
    expect(explainTotals(totals)).toBe("De cada R$ 100 que entram, R$ 48 saem.");
  });

  it("não arredonda a sobra para tudo ou nada", () => {
    expect(explainTotals({ inCents: 100_000, outCents: 99_900, leftCents: 100 })).toContain("Quase tudo");
    expect(explainTotals({ inCents: 100_000, outCents: 100, leftCents: 99_900 })).toContain("Quase nada");
    expect(explainTotals({ inCents: 0, outCents: 100, leftCents: -100 })).toContain("Só há gastos");
    expect(explainTotals({ inCents: 100, outCents: 0, leftCents: 100 })).toContain("Só há dinheiro entrando");
    expect(explainTotals({ inCents: 100, outCents: 300, leftCents: -200 })).toMatch(/passaram.*2,00/);
  });

  it("diz o dia em relação a hoje", () => {
    expect(dayLabel(today, today)).toBe("Hoje");
    expect(dayLabel("2026-12-24", today)).toBe("Ontem");
    expect(dayLabel("2026-12-28", today)).toBe("Segunda-feira, 28 de dezembro");
  });

  it("separa as contas pelo prazo", () => {
    expect(dueLabel("2026-12-15", today)).toBe("Atrasou há 10 dias");
    expect(dueLabel("2027-01-01", today)).toBe("Faltam 7 dias");
    expect(["2026-12-24", today, "2027-01-01", "2027-01-24", "2027-01-25"].map((day) => dueGroup(day, today))).toEqual(["late", "week", "week", "month", "later"]);
  });

  it("sugere primeiro os nomes mais usados, sem repetir", () => {
    const row = (name: string, kind: "income" | "expense" = "expense") => ({ name, kind, synthetic: false });
    expect(nameSuggestions([row("Padaria"), row("mercado"), row("Mercado"), row("Tênis (1/3)"), row("Bônus", "income")], "expense")).toEqual(["mercado", "Padaria", "Tênis", "Transporte"]);
  });

  it("calcula os períodos prontos na virada do ano", () => {
    expect(presetRange("last", "2027-01-31")).toEqual({ start: "2026-12-01", end: "2026-12-31" });
    expect(presetRange("quarter", "2027-01-31")).toEqual({ start: "2026-11-01", end: "2027-01-31" });
  });

  it("arredonda o valor no quadrinho em vez de cortar", () => {
    expect(amountLines(13_334, "expense")).toEqual(["−133"]);
    expect(amountLines(1_850, "expense")).toEqual(["−19"]);
    expect(amountLines(450, "income")).toEqual(["+4,5"]);
    expect(amountLines(99_990, "income")).toEqual(["+1", "mil"]);
    expect(amountLines(420_000, "income")).toEqual(["+4,2", "mil"]);
    expect(amountLines(1_234_567, "expense")).toEqual(["−12", "mil"]);
    expect(amountLines(123_456_789, "expense")).toEqual(["−1,2", "mi"]);
  });
});
