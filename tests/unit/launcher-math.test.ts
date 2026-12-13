import { describe, expect, it } from "bun:test";
import { evaluateLauncherMath } from "@/shell/launcher/launcher-math";

describe("evaluateLauncherMath", () => {
  it("evaluates arithmetic with operator precedence and parentheses", () => {
    expect(evaluateLauncherMath("1920 / 16 * 9")?.result).toBe("1,080");
    expect(evaluateLauncherMath("(2 + 3) * 4")?.result).toBe("20");
  });

  it("evaluates exponents, hex, binary, and math functions", () => {
    expect(evaluateLauncherMath("2^16")?.result).toBe("65,536");
    expect(evaluateLauncherMath("2**10")?.result).toBe("1,024");
    expect(evaluateLauncherMath("0xff")?.result).toBe("255");
    expect(evaluateLauncherMath("sqrt(144) + 6")?.result).toBe("18");
  });

  it("reads and writes numbers as the language does", () => {
    const french = evaluateLauncherMath("1234,5 * 2", "fr-FR");
    expect(french?.rawValue).toBe(2469);
    expect(french?.result).toBe((2469).toLocaleString("fr-FR"));
    expect(evaluateLauncherMath("7 / 2", "fr-FR")?.result).toBe("3,5");
    // A result put back in the field.
    expect(evaluateLauncherMath(`${french?.result} + 1`, "fr-FR")?.rawValue).toBe(2470);
    expect(evaluateLauncherMath("1.5 * 2", "fr-FR")?.rawValue).toBe(3);
    expect(evaluateLauncherMath("1,234 * 2", "en-US")?.rawValue).toBe(2468);
    expect(evaluateLauncherMath("1,5 * 2", "en-US")).toBeNull();
  });

  it("converts length, mass, temperature, data, time, and speed units", () => {
    expect(evaluateLauncherMath("10 km to m", "en-US")?.result).toBe("10,000 m");
    expect(evaluateLauncherMath("100 f in c", "en-US")?.rawValue).toBeCloseTo(37.777778, 5);
    expect(evaluateLauncherMath("2 gb to mb", "en-US")?.result).toBe("2,000 MB");
    expect(evaluateLauncherMath("1 gib to mib", "en-US")?.result).toBe("1,024 MiB");
    expect(evaluateLauncherMath("90 min in h", "en-US")?.result).toBe("1.5 h");
    expect(evaluateLauncherMath("1,5 kg en g", "fr-FR")?.result).toBe("1\u202f500 g");
    expect(evaluateLauncherMath("10 km to kg", "en-US")).toBeNull();
  });

  it("returns null for plain numbers, text queries, or division by zero", () => {
    expect(evaluateLauncherMath("42")).toBeNull();
    expect(evaluateLauncherMath("firefox")).toBeNull();
    expect(evaluateLauncherMath("10 / 0")).toBeNull();
  });
});

