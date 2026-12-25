import { useSyncExternalStore } from "react";

interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

export type InstallGuide = "ios" | "android" | "mac-safari" | "firefox" | "desktop";

const INSTALLED = "contas-instalado";
const listeners = new Set<() => void>();
let offer: InstallPromptEvent | null = null;

function emit() {
  for (const listener of listeners) listener();
}

function remember(installed: boolean) {
  try {
    if (installed) localStorage.setItem(INSTALLED, "1");
    else localStorage.removeItem(INSTALLED);
  } catch { /* sem armazenamento, o botão só continua aparecendo */ }
}

/** O navegador avisa uma vez, logo ao abrir. Por isso é chamado antes de o app ser desenhado. */
export function watchInstall() {
  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    offer = event as InstallPromptEvent;
    remember(false);
    emit();
  });
  window.addEventListener("appinstalled", () => {
    offer = null;
    remember(true);
    emit();
  });
  window.matchMedia("(display-mode: standalone)").addEventListener("change", emit);
}

function installed(): boolean {
  if (window.matchMedia("(display-mode: standalone)").matches) return true;
  if ((navigator as Navigator & { standalone?: boolean }).standalone) return true;
  try {
    return localStorage.getItem(INSTALLED) === "1";
  } catch {
    return false;
  }
}

export function installGuide(agent: string, touchPoints: number): InstallGuide {
  if (/iPhone|iPad|iPod/.test(agent) || (/Macintosh/.test(agent) && touchPoints > 1)) return "ios";
  if (/Android/.test(agent)) return "android";
  if (/Firefox/.test(agent)) return "firefox";
  if (/Macintosh/.test(agent) && /Safari/.test(agent) && !/Chrome|Chromium|Edg/.test(agent)) return "mac-safari";
  return "desktop";
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useInstalled(): boolean {
  return useSyncExternalStore(subscribe, installed);
}

/** Abre a janela de instalar do navegador. Devolve false quando ele não tem uma, e aí mostramos o passo a passo. */
export async function openInstallPrompt(): Promise<boolean> {
  if (!offer) return false;
  const current = offer;
  offer = null;
  await current.prompt();
  await current.userChoice;
  return true;
}
