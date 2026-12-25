import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { NodeRequest, NodeResponse } from "./http";

const { requireUser, adminClient } = vi.hoisted(() => ({ requireUser: vi.fn(), adminClient: vi.fn() }));
vi.mock("./supabase", () => ({ requireUser, adminClient }));

import { handleAdmin } from "./admin";

const OWNER = "11111111-1111-4111-8111-111111111111";
const SECOND = "22222222-2222-4222-8222-222222222222";
const INTRUDER = "99999999-9999-4999-8999-999999999999";
const EMAIL = "dono@exemplo.com";

async function call(id: string, url = "/api/admin") {
  requireUser.mockResolvedValue({ id, email: EMAIL, token: "token" });
  const result = { status: 0, body: {} as Record<string, unknown> };
  const res: NodeResponse = {
    setHeader: () => undefined,
    end: () => undefined,
    status: (code) => ({
      json: (body) => {
        result.status = code;
        result.body = body as Record<string, unknown>;
      },
    }),
  };
  await handleAdmin({ method: "GET", url, headers: {} } as NodeRequest, res);
  return result;
}

describe("acesso ao painel de administração", () => {
  beforeEach(() => {
    vi.stubEnv("ADMIN_EMAIL", EMAIL);
    vi.stubEnv("ADMIN_USER_ID", OWNER);
    const query = {
      select: () => Object.assign(Promise.resolve({ data: [], error: null }), { range: async () => ({ data: [], error: null }) }),
    };
    adminClient.mockReturnValue({
      auth: { admin: { listUsers: async () => ({ data: { users: [{ id: OWNER, email: EMAIL, created_at: "2026-01-01T00:00:00Z" }] }, error: null }) } },
      from: () => query,
    });
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.clearAllMocks();
  });

  it("recusa quem se cadastrou com o e-mail do administrador, sem ler dados", async () => {
    for (const url of ["/api/admin", "/api/admin?probe=1"]) {
      const result = await call(INTRUDER, url);
      expect(result.status).toBe(403);
      expect(result.body).not.toHaveProperty("users");
    }
    expect(adminClient).not.toHaveBeenCalled();
  });

  it("fica fechado quando só ADMIN_EMAIL está definido", async () => {
    vi.stubEnv("ADMIN_USER_ID", " , ");
    expect((await call(OWNER)).status).toBe(503);
    expect((await call("")).status).toBe(503);
    expect(adminClient).not.toHaveBeenCalled();
  });

  it("libera os dados para o ID do administrador", async () => {
    const result = await call(OWNER);
    expect(result.status).toBe(200);
    expect(result.body.users).toHaveLength(1);
  });

  it("aceita vários IDs, com espaços e maiúsculas", async () => {
    vi.stubEnv("ADMIN_USER_ID", ` ${OWNER} , ${SECOND.toUpperCase()} `);
    expect(await call(SECOND, "/api/admin?probe=1")).toEqual({ status: 200, body: { admin: true } });
  });
});
