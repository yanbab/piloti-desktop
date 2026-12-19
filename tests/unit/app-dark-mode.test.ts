import { describe, expect, test } from "bun:test";
import { forcedScheme } from "@/core/config/color-scheme";
import { activate } from "../../rootfs/usr/share/piloti/plugins/app-dark-mode/index.js";

interface Item {
  checked: (id: string) => boolean;
  onSelect: (id: string) => void;
}

function plugin(current: "dark" | "light") {
  const own = new Map<string, string>();
  const theme = { current };
  let item: Item | undefined;
  activate({
    piloti: {
      theme,
      apps: {
        getSetting: (id: string) => own.get(id),
        setSetting: (id: string, _key: string, value: string | null) =>
          void (value === null ? own.delete(id) : own.set(id, value)),
      },
      desktop: { windows: { get: () => ({ appId: "texts" }) } },
    },
    windows: { addMenuItem: (added: Item) => void (item = added) },
  } as never);
  return { own, theme, item: item! };
}

describe("Dark Mode per app", () => {
  test("goes dark on a light desktop, light on a dark one, and back to following it", () => {
    for (const [desktop, other] of [["light", "dark"], ["dark", "light"]] as const) {
      const { own, item } = plugin(desktop);
      expect(item.checked("w")).toBe(desktop === "dark");
      item.onSelect("w");
      expect(own.get("texts")).toBe(other);
      expect(item.checked("w")).toBe(other === "dark");
      item.onSelect("w");
      expect(own.has("texts")).toBe(false);
    }
  });

  test("any other value follows the desktop", () => {
    expect([forcedScheme("dark"), forcedScheme("light"), forcedScheme("blue"), forcedScheme(undefined)]).toEqual([
      "dark",
      "light",
      undefined,
      undefined,
    ]);
  });
});
