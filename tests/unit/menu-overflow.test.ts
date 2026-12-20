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

describe("menu bar overflow order", () => {
  const menus = ["File", "Edit", "View", "Window", "Help"];

  test("hides from the end, keeping the order", async () => {
    const { splitMenus } = await import("@/core/windows/menu-overflow");
    expect(splitMenus(menus, 5)).toEqual({ visible: menus, hidden: [] });
    expect(splitMenus(menus, 2)).toEqual({ visible: ["File", "Edit"], hidden: ["View", "Window", "Help"] });
    expect(splitMenus(menus, 0).hidden).toEqual(menus);
  });

  test("Help goes first into the overflow, then Window, View and Edit", () => {
    const widths = [40, 40, 40, 40, 40];
    const counts = [300, 250, 200, 150, 100].map((available) =>
      fittingMenus({ available, others: 0, widths, overflowWidth: 20, gap: 0 }),
    );
    expect(counts).toEqual([5, 4, 3, 2, 1]);
  });
});
