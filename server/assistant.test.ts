import { beforeEach, describe, expect, it, vi } from "vitest";

type Row = Record<string, unknown>;
const db = vi.hoisted(() => ({ writes: [] as Array<{ table: string; op: string; rows: Row[]; where?: unknown[] }>, tables: {} as Record<string, Row[]>, group: false, ai: null as unknown, prompts: [] as string[], noWorked: false }));

vi.mock("./supabase", () => {
  const write = (table: string, op: string, rows: Row[]) => {
    const key = (row: Row) => row.external_id ?? row.id;
    const repeated = op === "insert" && db.writes.some((old) => old.table === table && old.op === "insert" && old.rows.some((a) => rows.some((b) => key(a) != null && key(a) === key(b))));
    const entry = { table, op, rows, where: [] as unknown[] };
    if (!repeated) db.writes.push(entry);
    const result = { data: { id: "wallet" }, error: repeated ? { code: "23505", message: "duplicate key" } : null };
    const chain: any = Object.assign(Promise.resolve(result), { select: () => ({ single: async () => result }) });
    for (const name of ["eq", "in", "gte"]) chain[name] = (...args: unknown[]) => { entry.where.push(args); return chain; };
    return chain;
  };
  return {
    requireUser: async () => ({ id: "user-1", email: "pessoa@example.com", token: "token" }),
    consumeAiQuota: async () => undefined,
    userClient: () => ({
      from: (table: string) => ({
        select: () => ({ range: async () => ({ data: db.tables[table] ?? [], error: null }) }),
        insert: (value: Row | Row[]) => write(table, "insert", [value].flat() as Row[]),
        update: (value: Row) => write(table, "update", [value]),
        upsert: (value: Row) => db.noWorked && "worked" in value
          ? Promise.resolve({ error: { code: "PGRST204", message: "Could not find the 'worked' column of 'work_days' in the schema cache" } })
          : write(table, "upsert", [value]),
        delete: () => write(table, "delete", []),
      }),
    }),
  };
});
vi.mock("./household", () => ({ householdBundle: async () => (db.group ? { parts: [] } : null) }));
vi.mock("./gemini", async (original) => ({
  ...(await original<typeof import("./gemini")>()),
  geminiJson: async (prompt: string) => {
    db.prompts.push(prompt);
    if (db.ai == null) throw new Error("fora do ar");
    return typeof db.ai === "string" ? db.ai : JSON.stringify(db.ai);
  },
}));

import { clientToday, handleAssistant } from "./assistant";

const TODAY = new Date().toLocaleDateString("sv");

async function ask(body: Row) {
  let status = 0;
  let payload: any = null;
  await handleAssistant({ method: "POST", headers: {}, body: { mode: "interpret", ...body } }, {
    setHeader: () => undefined,
    end: () => undefined,
    status: (code) => ({ json: (value) => { status = code; payload = value; } }),
  });
  return { status, payload };
}
const save = (preview: unknown) => ask({ mode: "confirm", kind: "preview", preview });
const saved = (table: string) => db.writes.filter((item) => item.table === table).flatMap((item) => item.rows);
const spent = (description: string, amount: number | null, more: Row = {}) => ({ description, type: "expense", amount, installments: 1, date: null, ...more });
const stored = (id: string, description: string, more: Row = {}) => ({ id, user_id: "user-1", description, amount_cents: 12000, type: "expense", occurred_on: "2026-11-10", due_on: "2026-11-10", status: "paid", notes: null, ...more });
const ID = "11111111-1111-4111-8111-111111111111";
const ID2 = "22222222-2222-4222-8222-222222222222";

beforeEach(() => {
  db.writes = [];
  db.tables = {};
  db.group = false;
  db.ai = null;
  db.prompts = [];
  db.noWorked = false;
  vi.stubEnv("GEMINI_API_KEY", "teste");
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
});

describe("a IA entende tudo e só grava depois da confirmação", () => {
  it("separa vários lançamentos e o ponto de uma frase só", async () => {
    db.ai = {
      launches: [spent("mercado", 80, { date: "2026-11-10" }), spent("Uber", 30.5), { description: "Salário", type: "income", amount: 3000, date: "2026-11-05", monthly: true }],
      work: [{ work_on: TODAY, clock_in: "8:00", break_start: "12:00" }, { work_on: TODAY, clock_out: "17:30" }],
    };
    const { payload } = await ask({ text: "gastei 80 no mercado, trinta e cinquenta de uber, caiu o salário..." });
    expect(payload.preview.launches.map((item: Row) => [item.description, item.amount_cents, item.type, item.occurred_on])).toEqual([
      ["Mercado", 8000, "expense", "2026-11-10"],
      ["Uber", 3050, "expense", TODAY],
      ["Salário", 300000, "income", "2026-11-05"],
    ]);
    expect(payload.preview.work).toEqual([{ work_on: TODAY, kind: null, clock_in: "08:00", break_start: "12:00", break_end: null, clock_out: "17:30" }]);
    expect(payload.reply).toMatch(/usei hoje/);
    expect(db.writes).toEqual([]);

    const { status, payload: done } = await save(payload.preview);
    expect(status).toBe(200);
    expect(done.reply).toMatch(/salvo/);
    expect(saved("transactions").map((row) => row.description)).toEqual(["Mercado", "Uber"]);
    expect(saved("recurrences")[0]).toMatchObject({ description: "Salário", type: "income", frequency: "monthly", day_of_month: 5 });
    expect(saved("work_days")).toEqual([{ user_id: "user-1", work_on: TODAY, clock_in: "08:00", break_start: "12:00", clock_out: "17:30" }]);
  });

  it("confirmar duas vezes não repete nada", async () => {
    db.ai = { launches: [spent("Mercado", 80), { ...spent("Aluguel", 900), monthly: true }] };
    const { payload } = await ask({ text: "mercado 80 e aluguel 900 todo mês" });
    await save(payload.preview);
    const again = await save(payload.preview);
    expect(again.payload.reply).toMatch(/já estavam salvos/);
    expect(saved("transactions")).toHaveLength(1);
    expect(saved("recurrences")).toHaveLength(1);
  });

  it("um item novo entra mesmo quando o outro já estava salvo", async () => {
    db.ai = { launches: [spent("Mercado", 80), spent("Uber", 30)] };
    const { payload } = await ask({ text: "mercado 80 e uber 30" });
    await save({ ...payload.preview, launches: payload.preview.launches.slice(0, 1) });
    await save(payload.preview);
    expect(saved("transactions").map((row) => row.description)).toEqual(["Mercado", "Uber"]);
  });

  it("calcula o total quando a pessoa diz o valor da parcela", async () => {
    db.ai = { launches: [spent("Geladeira", 200, { installments: 3, per_installment: true, date: TODAY })] };
    const { payload } = await ask({ text: "geladeira 3x de 200" });
    await save(payload.preview);
    const rows = saved("transactions");
    expect(rows.map((row) => row.amount_cents)).toEqual([20000, 20000, 20000]);
    expect(rows.map((row) => row.status)).toEqual(["paid", "planned", "planned"]);
    expect(new Set(rows.map((row) => row.installment_group_id)).size).toBe(1);
  });

  it("pergunta o valor que faltou e completa com a resposta curta", async () => {
    db.ai = { launches: [spent("Farmácia", null)] };
    const first = await ask({ text: "passei na farmácia" });
    expect(first.payload.preview).toBeUndefined();
    expect(first.payload.reply).toMatch(/valor de Farmácia/);
    const second = await ask({ text: "45", interview: first.payload.interview, history: [] });
    expect(second.payload.preview.launches[0]).toMatchObject({ description: "Farmácia", amount_cents: 4500, occurred_on: TODAY });
  });

  it("com vários itens, o que ficou sem valor não pode ser salvo", async () => {
    db.ai = { launches: [spent("Mercado", 80), spent("Farmácia", null)] };
    const { payload } = await ask({ text: "mercado 80 e farmácia" });
    expect(payload.reply).toMatch(/Falta completar/);
    expect((await save(payload.preview)).status).toBe(400);
    expect(db.writes).toEqual([]);
  });

  it("marca o dia trabalhado sem horário e a folga", async () => {
    db.ai = { work: [{ work_on: "2026-11-10", kind: "work" }, { work_on: "2026-11-11", kind: "off" }, { work_on: "2026-11-12", kind: "work", clock_in: "08:00" }] };
    const { payload } = await ask({ text: "terça trabalhei, quarta folguei e quinta entrei às 8" });
    expect(payload.reply).toMatch(/3 coisas/);
    await save(payload.preview);
    expect(saved("work_days")).toEqual([
      { user_id: "user-1", work_on: "2026-11-10", kind: "work", worked: true },
      { user_id: "user-1", work_on: "2026-11-11", kind: "off", worked: false },
      { user_id: "user-1", work_on: "2026-11-12", clock_in: "08:00" },
    ]);
  });

  it("sem a migration 004, a folga continua funcionando e o dia sem horário avisa", async () => {
    db.noWorked = true;
    db.ai = { work: [{ work_on: "2026-11-11", kind: "off" }] };
    expect((await save((await ask({ text: "quarta foi folga" })).payload.preview)).status).toBe(200);
    expect(saved("work_days")).toEqual([{ user_id: "user-1", work_on: "2026-11-11", kind: "off" }]);
    db.ai = { work: [{ work_on: "2026-11-10", kind: "work" }] };
    const { status, payload } = await save((await ask({ text: "terça trabalhei" })).payload.preview);
    expect(status).toBe(400);
    expect(payload.error).toMatch(/004/);
  });

  it("usa a categoria da pessoa quando ela já existe", async () => {
    db.tables.categories = [{ id: ID, name: "Mercado", kind: "expense", color: "#000000" }];
    db.ai = { launches: [spent("Supermercado", 80), spent("Presente", 50)] };
    const { payload } = await ask({ text: "supermercado 80 e presente 50" });
    await save(payload.preview);
    expect(saved("transactions").map((row) => row.category_id)).toEqual([ID, null]);
  });

  it("corrige a prévia que está esperando, sem trocar o identificador", async () => {
    db.ai = { launches: [spent("Mercado", 80)] };
    const { payload } = await ask({ text: "mercado 80" });
    db.ai = { revises: true, launches: [spent("Mercado", 90, { date: TODAY })] };
    const next = await ask({ text: "na verdade foi 90", pending: payload.preview });
    expect(db.prompts[1]).toMatch(/Prévia esperando/);
    expect(next.payload.replaces).toBe(true);
    expect(next.payload.preview.launches[0]).toMatchObject({ amount_cents: 9000, request_id: payload.preview.launches[0].request_id });
  });

  it("responde perguntas com os números do aplicativo, não os da IA", async () => {
    db.tables.transactions = [stored(ID, "Mercado", { occurred_on: TODAY, due_on: TODAY })];
    db.ai = { query: { metric: "month_overview" }, reply: "Você gastou R$ 999" };
    const { payload } = await ask({ text: "como tá meu mês?" });
    expect(payload.reply).toMatch(/120,00/);
    expect(payload.reply).not.toMatch(/999/);
  });

  it("descarta data e resposta sem sentido da IA", async () => {
    db.ai = { launches: [spent("Mercado", 80, { date: "2026-02-31", installments: 900 })] };
    const { payload } = await ask({ text: "mercado 80" });
    expect(payload.preview.launches[0]).toMatchObject({ occurred_on: TODAY, installments: 48 });
    db.ai = "isto não é json";
    expect((await ask({ text: "gastei 80 de mercado hoje" })).payload.reply).toMatch(/modo simples/);
  });
});

describe("mudanças no que já está salvo", () => {
  it("apagar passa pela prévia e vai para a lixeira", async () => {
    db.tables.transactions = [stored(ID, "Conta de luz")];
    db.ai = { change: { action: "delete", target: "conta de luz" } };
    const { payload } = await ask({ text: "apaga a conta de luz" });
    expect(payload.preview.change).toMatchObject({ target_id: ID, action: "delete" });
    expect(db.writes).toEqual([]);
    await save(payload.preview);
    expect(db.writes).toMatchObject([{ table: "transactions", op: "update", rows: [{ notes: "[[lixeira]]" }], where: [["id", ID]] }]);
  });

  it("corrige o valor", async () => {
    db.tables.transactions = [stored(ID, "Luz")];
    db.ai = { change: { action: "update", target: "luz", new_amount: 135.9 } };
    const { payload } = await ask({ text: "a luz foi 135,90" });
    await save(payload.preview);
    expect(saved("transactions")).toEqual([{ amount_cents: 13590 }]);
  });

  it("pergunta qual é quando há mais de um com o mesmo nome", async () => {
    db.tables.transactions = [stored(ID, "Luz"), stored(ID2, "Luz", { occurred_on: "2026-10-10", due_on: "2026-10-10" })];
    db.ai = { change: { action: "delete", target: "luz" } };
    const { payload } = await ask({ text: "apaga a luz" });
    expect(payload.reply).toMatch(/Achei mais de um/);
    expect(payload.preview).toBeUndefined();
  });

  it("recusa mexer em lançamento que não está na lista da pessoa", async () => {
    const { status } = await save({ launches: [], work: [], household: false, change: { target_id: ID, action: "delete", title: "x", detail: "x", patch: {} } });
    expect(status).toBe(400);
    expect(db.writes).toEqual([]);
  });
});

describe("sem a IA e outros casos", () => {
  for (const household of [false, true]) {
    it(`usa as regras simples e avisa (${household ? "grupo" : "pessoal"})`, async () => {
      const { payload } = await ask({ text: "gastei 80 de mercado hoje", household });
      expect(payload.preview.launches[0]).toMatchObject({ description: "Mercado", amount_cents: 8000 });
      expect(payload.preview.household).toBe(household);
      expect(payload.reply).toMatch(/modo simples/);
      expect(db.writes).toEqual([]);
    });
  }

  it("devolve o que ouviu no áudio e avisa quando não consegue ouvir", async () => {
    const audio = { mime: "audio/webm;codecs=opus", data: "AAAA" };
    db.ai = { transcript: "gastei oitenta no mercado", launches: [spent("Mercado", 80)] };
    expect((await ask({ audio })).payload.heard).toBe("gastei oitenta no mercado");
    db.ai = null;
    expect((await ask({ audio })).status).toBe(503);
  });

  it("no grupo, a confirmação leva ao calendário do grupo", async () => {
    db.group = true;
    const { payload } = await ask({ text: "gastei 80 de mercado hoje", household: true });
    expect((await save(payload.preview)).payload.place.to).toMatch(/^\/conjunto\?dia=/);
  });

  it("usa o dia do aparelho, no máximo um dia longe do servidor", () => {
    expect(clientToday("2026-12-25", "2026-12-26")).toBe("2026-12-25");
    expect(clientToday("2020-01-01", "2026-12-26")).toBe("2026-12-26");
    expect(clientToday(undefined, "2026-12-26")).toBe("2026-12-26");
  });
});
