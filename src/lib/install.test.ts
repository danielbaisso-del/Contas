import { describe, expect, it } from "vitest";
import { installGuide } from "@/lib/install";

describe("passo a passo de instalar", () => {
  it("reconhece o aparelho", () => {
    const mac = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko)";
    expect(installGuide("Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) CriOS/130 Safari/604.1", 5)).toBe("ios");
    expect(installGuide(`${mac} Version/18.0 Safari/605.1.15`, 5)).toBe("ios");
    expect(installGuide(`${mac} Version/18.0 Safari/605.1.15`, 0)).toBe("mac-safari");
    expect(installGuide(`${mac} Chrome/130.0 Safari/537.36`, 0)).toBe("desktop");
    expect(installGuide("Mozilla/5.0 (Linux; Android 15) Chrome/130 Mobile Safari/537.36", 5)).toBe("android");
    expect(installGuide("Mozilla/5.0 (Windows NT 10.0; rv:130.0) Gecko/20100101 Firefox/130.0", 0)).toBe("firefox");
  });
});
