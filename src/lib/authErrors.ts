type AuthAction = "signup" | "login" | "recover" | "reset";

const FALLBACK: Record<AuthAction, string> = {
  signup: "Não foi possível criar a conta agora. Tente de novo em alguns minutos.",
  login: "Não foi possível entrar agora. Tente de novo em alguns minutos.",
  recover: "Não foi possível enviar o e-mail agora. Tente de novo em alguns minutos.",
  reset: "Não foi possível salvar a senha. Abra esta página pelo link mais recente do e-mail e tente de novo.",
};

const MESSAGES: Record<string, string> = {
  email_address_not_authorized: "O Contas ainda não consegue enviar e-mail para este endereço. Não é erro seu: avise quem cuida do aplicativo.",
  over_email_send_rate_limit: "O limite de envio de e-mails foi atingido. Seus dados estão certos: espere cerca de uma hora e tente de novo.",
  over_request_rate_limit: "Foram muitas tentativas seguidas. Espere alguns minutos e tente de novo.",
  email_address_invalid: "Este e-mail não foi aceito. Confira se está escrito certo ou use outro.",
  user_already_exists: "Este e-mail já tem conta. Entre com ele ou use “Esqueci a senha”.",
  email_exists: "Este e-mail já tem conta. Entre com ele ou use “Esqueci a senha”.",
  signup_disabled: "A criação de contas está desligada no momento. Avise quem cuida do aplicativo.",
  email_provider_disabled: "O acesso por e-mail está desligado no momento. Avise quem cuida do aplicativo.",
  invalid_credentials: "E-mail ou senha incorretos.",
  email_not_confirmed: "Falta confirmar o e-mail. Abra a mensagem que o Contas enviou e toque no link.",
  same_password: "A senha nova precisa ser diferente da atual.",
};

function weakPassword(error: object): string {
  const reasons = "reasons" in error && Array.isArray(error.reasons) ? error.reasons : [];
  const tips: string[] = [];
  if (reasons.includes("length")) tips.push("use mais caracteres");
  if (reasons.includes("characters")) tips.push("misture letras maiúsculas, minúsculas, números e símbolos");
  if (reasons.includes("pwned")) tips.push("escolha outra, porque esta já apareceu em vazamentos");
  return tips.length ? `Senha fraca: ${tips.join("; ")}.` : "Senha fraca. Use uma senha mais longa, com letras, números e símbolos.";
}

/** Diz o motivo real da recusa. Sem isso, um limite de envio parece erro de quem digitou. */
export function authErrorMessage(error: object, action: AuthAction): string {
  const code = "code" in error && typeof error.code === "string" ? error.code : "";
  if (code === "weak_password") return weakPassword(error);
  if (MESSAGES[code]) return MESSAGES[code];
  if ("name" in error && error.name === "AuthRetryableFetchError") return "Sem resposta do servidor. Confira a internet e tente de novo.";
  return code ? `${FALLBACK[action]} (código: ${code})` : FALLBACK[action];
}
