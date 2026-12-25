import { describe, expect, it } from "vitest";
import { missingBars, type ScreenInfo } from "@/lib/safeArea";

const phone: ScreenInfo = { installedAndroid: true, portrait: true, screenHeight: 873, windowHeight: 873, insetTop: 0, insetBottom: 0 };

describe("barras do celular", () => {
  it("reserva as duas quando a janela ocupa a tela inteira e o aparelho informa zero", () => {
    expect(missingBars(phone)).toEqual({ top: 40, bottom: 48 });
  });
  it("reserva só a de botões quando a de notificação já foi descontada", () => {
    expect(missingBars({ ...phone, windowHeight: 845 })).toEqual({ top: 0, bottom: 48 });
  });
  it("não mexe quando o aparelho informa as medidas ou já descontou as barras", () => {
    expect(missingBars({ ...phone, insetTop: 36, insetBottom: 24 })).toEqual({ top: 0, bottom: 0 });
    expect(missingBars({ ...phone, windowHeight: 801 })).toEqual({ top: 0, bottom: 0 });
  });
  it("não mexe no navegador, no iPhone nem com o celular deitado", () => {
    expect(missingBars({ ...phone, installedAndroid: false })).toEqual({ top: 0, bottom: 0 });
    expect(missingBars({ ...phone, portrait: false })).toEqual({ top: 0, bottom: 0 });
  });
});
