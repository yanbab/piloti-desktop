import { describe, expect, test } from "bun:test";
import { fittingMenus } from "@/core/windows/menu-overflow";

const widths = [40, 40, 40, 40];
const fit = (available: number) => fittingMenus({ available, others: 100, widths, overflowWidth: 20, gap: 2 });

describe("menu bar overflow", () => {
  test("shows every menu when they fit, without a button", () => {
    expect(fit(268)).toBe(4);
  });

  test("keeps room for the button once one is left out", () => {
    expect(fit(267)).toBe(3);
    expect(fit(185)).toBe(1);
    expect(fit(100)).toBe(0);
  });
});
