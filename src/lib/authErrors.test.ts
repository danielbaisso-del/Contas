import { AuthApiError, AuthRetryableFetchError, AuthWeakPasswordError } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import { authErrorMessage } from "@/lib/authErrors";

describe("mensagens de conta", () => {
  it("não culpa a pessoa quando o envio de e-mail falha", () => {
    for (const code of ["email_address_not_authorized", "over_email_send_rate_limit"]) {
      const text = authErrorMessage(new AuthApiError("x", 400, code), "signup");
      expect(text).toContain("e-mail");
      expect(text).not.toMatch(/senha|código/);
    }
  });
  it("explica a senha fraca", () => {
    expect(authErrorMessage(new AuthWeakPasswordError("x", 422, ["length"]), "signup")).toBe("Senha fraca: use mais caracteres.");
    expect(authErrorMessage(new AuthWeakPasswordError("x", 422, []), "reset")).toContain("Senha fraca");
  });
  it("mostra o código de um erro desconhecido e separa falha de rede", () => {
    expect(authErrorMessage(new AuthApiError("x", 500, "unexpected_failure"), "signup")).toContain("unexpected_failure");
    expect(authErrorMessage(new AuthRetryableFetchError("x", 0), "login")).toContain("internet");
  });
});
