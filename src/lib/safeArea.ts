export interface ScreenInfo {
  /** App instalado, aberto pelo ícone, em um aparelho Android. */
  installedAndroid: boolean;
  portrait: boolean;
  screenHeight: number;
  /** Maior altura vista nesta posição, para o teclado aberto não confundir a conta. */
  windowHeight: number;
  insetTop: number;
  insetBottom: number;
}

const STATUS_BAR = 40;
const BUTTON_BAR = 48;

/**
 * Alguns Androids desenham o app por baixo das barras e informam espaço zero.
 * A altura mostra isso: se a janela ocupa a tela inteira, nenhuma barra foi descontada;
 * se falta só a altura de uma barra de notificação, a de botões não foi.
 */
export function missingBars(info: ScreenInfo): { top: number; bottom: number } {
  if (!info.installedAndroid || !info.portrait) return { top: 0, bottom: 0 };
  const reserved = info.screenHeight - info.windowHeight;
  return {
    top: reserved < 8 && info.insetTop === 0 ? STATUS_BAR : 0,
    bottom: reserved < 44 && info.insetBottom === 0 ? BUTTON_BAR : 0,
  };
}

/** Altura das barras do celular, como o CSS está usando agora. */
export function safeArea() {
  const probe = document.createElement("div");
  probe.style.cssText = "position:fixed;visibility:hidden;pointer-events:none;padding-top:var(--safe-top);padding-bottom:var(--safe-bottom);padding-left:env(safe-area-inset-left);padding-right:env(safe-area-inset-right)";
  document.body.append(probe);
  const style = getComputedStyle(probe);
  const area = {
    top: parseFloat(style.paddingTop) || 0,
    bottom: parseFloat(style.paddingBottom) || 0,
    left: parseFloat(style.paddingLeft) || 0,
    right: parseFloat(style.paddingRight) || 0,
  };
  probe.remove();
  return area;
}

export function watchSafeArea() {
  const root = document.documentElement;
  const standalone = window.matchMedia("(display-mode: standalone)");
  let width = 0;
  let tallest = 0;

  function update() {
    if (window.innerWidth !== width) {
      width = window.innerWidth;
      tallest = 0;
    }
    tallest = Math.max(tallest, window.innerHeight);
    root.style.removeProperty("--bar-top");
    root.style.removeProperty("--bar-bottom");
    const inset = safeArea();
    const bars = missingBars({
      installedAndroid: standalone.matches && /Android/.test(navigator.userAgent),
      portrait: window.screen.height > window.screen.width,
      screenHeight: window.screen.height,
      windowHeight: tallest,
      insetTop: inset.top,
      insetBottom: inset.bottom,
    });
    if (bars.top) root.style.setProperty("--bar-top", `${bars.top}px`);
    if (bars.bottom) root.style.setProperty("--bar-bottom", `${bars.bottom}px`);
  }

  update();
  window.addEventListener("resize", update);
  window.addEventListener("pageshow", update);
  standalone.addEventListener("change", update);
}
