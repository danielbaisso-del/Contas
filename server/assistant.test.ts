import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({ writes: [] as Array<{ table: string; op: string; rows: Record<string, unknown>[] }>, accounts: [] as Record<string, unknown>[], group: false }));

vi.mock("./supabase", () => ({
  requireUser: async () => ({ id: "user-1", email: "pessoa@example.com", token: "token" }),
  userClient: () => ({
    from: (table: string) => ({
      select: () => ({ range: async () => ({ data: table === "accounts" ? db.accounts : [], error: null }) }),
      insert: (value: Record<string, unknown> | Record<string, unknown>[]) => {
        const rows = Array.isArray(value) ? value : [value];
        const repeated = table === "transactions" && db.writes.some((write) => write.rows.some((old) => rows.some((row) => row.external_id === old.external_id)));
        if (!repeated) db.writes.push({ table, op: "insert", rows });
        const result = { data: { id: "wallet" }, error: repeated ? { code: "23505", message: "duplicate key" } : null };
        return Object.assign(Promise.resolve(result), { select: () => ({ single: async () => result }) });
      },
      update: (value: Record<string, unknown>) => ({ eq: async () => { db.writes.push({ table, op: "update", rows: [value] }); return { error: null }; } }),
    }),
  }),
}));
vi.mock("./household", () => ({ householdBundle: async () => (db.group ? { parts: [] } : null) }));

import { handleAssistant } from "./assistant";

async function ask(body: Record<string, unknown>) {
  let status = 0;
  let payload: any = null;
  await handleAssistant({ method: "POST", headers: {}, body }, {
    setHeader: () => undefined,
    end: () => undefined,
    status: (code) => ({ json: (value) => { status = code; payload = value; } }),
  });
  return { status, payload };
}

beforeEach(() => {
  db.writes = [];
  db.accounts = [];
  db.group = false;
});

describe("assistente só grava depois da confirmação", () => {
  for (const household of [false, true]) {
    it(`frase completa vira prévia, sem gravar (${household ? "grupo" : "pessoal"})`, async () => {
      const { status, payload } = await ask({ mode: "interpret", text: "gastei 80 de mercado hoje", household });
      expect(status).toBe(200);
      expect(payload.launch.draft).toMatchObject({ description: "Mercado", amount_cents: 8000, household });
      expect(db.writes).toEqual([]);
    });
  }

  it("grava o que foi confirmado, com as correções da prévia", async () => {
    const { payload } = await ask({ mode: "interpret", text: "gastei 80 de mercado hoje" });
    const { status, payload: saved } = await ask({ mode: "confirm", kind: "launch", draft: { ...payload.launch.draft, amount_cents: 9050, occurred_on: "2026-01-10" } });
    expect(status).toBe(200);
    expect(saved.place.to).toBe("/?dia=2026-01-10");
    const rows = db.writes.filter((write) => write.table === "transactions").flatMap((write) => write.rows);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ description: "Mercado", amount_cents: 9050, type: "expense", status: "paid", account_id: "wallet", installment_group_id: null });
  });

  it("grava uma linha por parcela, no mesmo grupo", async () => {
    const { payload } = await ask({ mode: "interpret", text: "geladeira em 3 parcelas de 200 hoje" });
    await ask({ mode: "confirm", kind: "launch", draft: payload.launch.draft });
    const rows = db.writes.filter((write) => write.table === "transactions").flatMap((write) => write.rows);
    expect(rows.map((row) => row.amount_cents)).toEqual([20000, 20000, 20000]);
    expect(rows.map((row) => row.status)).toEqual(["paid", "planned", "planned"]);
    expect(new Set(rows.map((row) => row.installment_group_id)).size).toBe(1);
  });

  it("confirmar a mesma prévia duas vezes grava uma vez só", async () => {
    const { payload } = await ask({ mode: "interpret", text: "gastei 80 de mercado hoje" });
    await ask({ mode: "confirm", kind: "launch", draft: payload.launch.draft });
    const again = await ask({ mode: "confirm", kind: "launch", draft: payload.launch.draft });
    expect(again.status).toBe(200);
    expect(again.payload.reply).toMatch(/já estava salvo/);
    expect(db.writes.filter((write) => write.table === "transactions")).toHaveLength(1);
  });

  it("recusa confirmação incompleta sem gravar", async () => {
    const { payload } = await ask({ mode: "interpret", text: "gastei 80 de mercado hoje" });
    const { status } = await ask({ mode: "confirm", kind: "launch", draft: { ...payload.launch.draft, amount_cents: 0 } });
    expect(status).toBe(400);
    expect(db.writes).toEqual([]);
  });

  it("no grupo, a confirmação leva ao calendário do grupo", async () => {
    db.group = true;
    const { payload } = await ask({ mode: "interpret", text: "gastei 80 de mercado hoje", household: true });
    const { payload: saved } = await ask({ mode: "confirm", kind: "launch", draft: payload.launch.draft });
    expect(saved.place.to).toMatch(/^\/conjunto\?dia=/);
  });
});
