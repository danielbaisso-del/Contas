import { useState, type ReactNode } from "react";
import { Download, X } from "lucide-react";
import { order } from "@/components/motion";
import { Button, Modal } from "@/components/ui";
import { installGuide, openInstallPrompt, useInstalled, type InstallGuide } from "@/lib/install";

const STEPS: Record<InstallGuide, string[]> = {
  ios: [
    "Toque em Compartilhar, o quadrado com uma seta para cima. Se não aparecer, toque antes nos três pontos.",
    "Role a lista e toque em Adicionar à Tela de Início.",
    "Toque em Adicionar. O ícone do Contas aparece junto dos seus apps. Na primeira vez, entre de novo com a sua conta.",
  ],
  android: [
    "Toque nos três pontos, no canto do navegador.",
    "Toque em Instalar app ou em Adicionar à tela inicial.",
    "Confirme. O ícone do Contas aparece junto dos seus apps.",
  ],
  "mac-safari": ["No menu do Safari, abra Arquivo.", "Clique em Adicionar ao Dock.", "Confirme. O Contas passa a abrir pelo Dock."],
  firefox: ["Abra este mesmo endereço no Chrome ou no Edge.", "Clique em Baixar o app por lá."],
  desktop: ["Procure o ícone de instalar no fim da barra de endereço. No Chrome e no Edge, ele também fica no menu de três pontos.", "Clique em Instalar.", "O Contas abre em uma janela própria."],
};

/** Botão de baixar em qualquer lugar da tela. Some quando o app já está instalado. */
export function InstallApp({ children }: { children: (open: () => void) => ReactNode }) {
  const installed = useInstalled();
  const [guide, setGuide] = useState<InstallGuide | null>(null);

  async function open() {
    if (!(await openInstallPrompt())) setGuide(installGuide(navigator.userAgent, navigator.maxTouchPoints));
  }

  if (installed) return null;
  return (
    <>
      {children(() => void open())}
      {guide ? (
        <Modal title="Baixar o app" onClose={() => setGuide(null)}>
          <p className="text-sm leading-6 text-muted">O Contas é instalado direto pelo navegador, sem loja de aplicativos.</p>
          <ol className="mt-4 space-y-3">
            {STEPS[guide].map((step, index) => (
              <li key={step} className="row-in flex items-start gap-3 text-sm leading-6" style={order(index * 3)}>
                <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-accent text-xs font-semibold text-white">{index + 1}</span>
                <span>{step}</span>
              </li>
            ))}
          </ol>
          <Button className="mt-5 min-h-12 w-full" onClick={() => setGuide(null)}>Entendi</Button>
        </Modal>
      ) : null}
    </>
  );
}

const HIDE_KEY = "contas-convite-baixar";

/** Convite no Calendário. Fechado uma vez, não volta; o botão do menu continua. */
export function InstallCard() {
  const [hidden, setHidden] = useState(() => {
    try {
      return localStorage.getItem(HIDE_KEY) === "1";
    } catch {
      return false;
    }
  });
  if (hidden) return null;
  return (
    <InstallApp>
      {(open) => (
        <section aria-label="Baixar o app" className="rise flex items-center gap-2 rounded-3xl border border-line bg-surface p-3 min-[360px]:gap-3">
          <img src="/icon-192.png" alt="" width={44} height={44} className="hidden h-11 w-11 shrink-0 rounded-xl min-[360px]:block" />
          <p className="min-w-0 flex-1 text-sm font-medium leading-5">Tenha o Contas na tela inicial</p>
          <Button className="px-3" onClick={open}><Download size={16} /> Baixar</Button>
          <button type="button" className="press -ml-1 grid h-10 w-9 shrink-0 place-items-center rounded-xl text-muted" aria-label="Esconder convite" onClick={() => { setHidden(true); try { localStorage.setItem(HIDE_KEY, "1"); } catch { /* volta na próxima visita */ } }}><X size={18} /></button>
        </section>
      )}
    </InstallApp>
  );
}
