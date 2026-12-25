import { describe, expect, it } from "vitest";
import { launchConfirmation, launchReady, launchSummary, previewAnswer } from "@/domain/launchDraft";
import { conductSimple } from "@/domain/simpleEntry";

const ID = "11111111-1111-4111-8111-111111111111";

function preview(text: string) {
  const state = conductSimple(text, null, "2026-11-11").state;
  return state ? launchConfirmation(state, false, ID)?.draft ?? null : null;
}

describe("prévia do lançamento", () => {
  it("monta a prévia de um gasto à vista", () => {
    const draft = preview("gastei 80 de mercado hoje");
    expect(draft).toMatchObject({ description: "Mercado", amount_cents: 8000, type: "expense", occurred_on: "2026-11-11", installments: 1 });
    expect(draft && launchReady(draft)).toBe(true);
  });

  it("soma o total quando a pessoa fala o valor de cada parcela", () => {
    const draft = preview("geladeira em 3 parcelas de 200 hoje");
    expect(draft).toMatchObject({ amount_cents: 60000, installments: 3 });
    expect(draft && launchSummary(draft)).toMatch(/3 parcelas de R\$\s200,00, somando R\$\s600,00/);
  });

  it("não monta prévia com dado faltando", () => {
    expect(preview("recebi 3200 hoje")).toBeNull();
  });

  it("bloqueia salvar com nome, valor ou data vazios", () => {
    const draft = preview("gastei 80 de mercado hoje");
    if (!draft) throw new Error("sem prévia");
    expect(launchReady({ ...draft, description: " " })).toBe(false);
    expect(launchReady({ ...draft, amount_cents: 0 })).toBe(false);
    expect(launchReady({ ...draft, occurred_on: "" })).toBe(false);
  });

  it("só confirma com um sim claro", () => {
    for (const text of ["sim", "Sim, pode salvar.", "Pode salvar", "isso mesmo", "tá certo"]) expect(previewAnswer(text)).toBe("confirm");
    for (const text of ["não", "cancela", "deixa pra lá"]) expect(previewAnswer(text)).toBe("dismiss");
    for (const text of ["muda o valor para 90", "na verdade foi 90", "não, corrige a data"]) expect(previewAnswer(text)).toBe("edit");
    for (const text of ["sim, mas foi 90", "gastei 50 de padaria hoje", "paguei a troca de óleo 90 hoje", "só isso"]) expect(previewAnswer(text)).toBeNull();
  });
});
