import { afterEach, describe, expect, it } from "bun:test";
import { findTabDropTarget, TAB_APP_ATTR, TAB_DROP_ATTR } from "@/shell/windows/browser-tab-drop";

function rect(left: number, top: number, width: number, height: number): DOMRect {
  return {
    left,
    top,
    width,
    height,
    right: left + width,
    bottom: top + height,
    x: left,
    y: top,
    toJSON: () => ({}),
  } as DOMRect;
}

interface FakeEl {
  dataset: Record<string, string>;
  attrs: Record<string, string>;
  closest: (sel: string) => FakeEl | null;
  querySelector: (sel: string) => FakeEl | null;
  querySelectorAll: (sel: string) => FakeEl[];
  getAttribute: (name: string) => string | null;
  getBoundingClientRect: () => DOMRect;
}

function makeEl(opts: {
  dataset?: Record<string, string>;
  attrs?: Record<string, string>;
  rect?: DOMRect;
  closestMap?: Record<string, FakeEl | null>;
  qsMap?: Record<string, FakeEl | null>;
  qsaMap?: Record<string, FakeEl[]>;
}): FakeEl {
  const el: FakeEl = {
    dataset: opts.dataset ?? {},
    attrs: opts.attrs ?? {},
    closest: (sel) => opts.closestMap?.[sel] ?? null,
    querySelector: (sel) => opts.qsMap?.[sel] ?? null,
    querySelectorAll: (sel) => opts.qsaMap?.[sel] ?? [],
    getAttribute: (name) => el.attrs[name] ?? null,
    getBoundingClientRect: () => opts.rect ?? rect(0, 0, 0, 0),
  };
  return el;
}

describe("tab drop target matching", () => {
  const hadDocument = "document" in globalThis;
  const originalDocument = (globalThis as { document?: unknown }).document;

  afterEach(() => {
    if (hadDocument) {
      (globalThis as { document?: unknown }).document = originalDocument;
    } else {
      delete (globalThis as { document?: unknown }).document;
    }
  });

  it("matches another window of the same appId using its window titlebar when single-tab", () => {
    const titlebar = makeEl({ rect: rect(100, 50, 500, 36) });
    const host = makeEl({
      attrs: { [TAB_DROP_ATTR]: "browser:term-2", [TAB_APP_ATTR]: "terminal" },
    });
    const frame = makeEl({
      dataset: { windowId: "browser:term-2" },
      qsMap: {
        [`[${TAB_DROP_ATTR}]`]: host,
        '[data-slot="window-titlebar"]': titlebar,
      },
    });
    const hit = makeEl({ closestMap: { "[data-window-id]": frame } });

    (globalThis as { document?: unknown }).document = {
      elementsFromPoint: () => [hit],
    };

    const match = findTabDropTarget(200, 68, "browser:term-1", "terminal");
    expect(match).not.toBeNull();
    expect(match?.windowId).toBe("browser:term-2");
    expect(match?.index).toBe(1);

    const mismatch = findTabDropTarget(200, 68, "browser:term-1", "browser");
    expect(mismatch).toBeNull();
  });

  it("skips the excluded carried window and matches a covered same-app tab bar", () => {
    const carried = makeEl({ dataset: { windowId: "browser:ed-2" } });
    const carriedHit = makeEl({ closestMap: { "[data-window-id]": carried } });

    const tab = makeEl({ rect: rect(44, 44, 150, 28) });
    const bar = makeEl({
      rect: rect(40, 40, 600, 36),
      qsaMap: { "[data-tab-id]": [tab], "[data-tab-pinned]": [] },
    });
    const host = makeEl({
      attrs: { [TAB_DROP_ATTR]: "browser:ed-1", [TAB_APP_ATTR]: "editor" },
      qsMap: { '[data-slot="browser-tab-bar"]:not([hidden])': bar },
    });
    const target = makeEl({
      dataset: { windowId: "browser:ed-1" },
      qsMap: { [`[${TAB_DROP_ATTR}]`]: host },
    });
    const targetHit = makeEl({ closestMap: { "[data-window-id]": target } });

    (globalThis as { document?: unknown }).document = {
      elementsFromPoint: () => [carriedHit, targetHit],
    };

    const match = findTabDropTarget(220, 55, "browser:ed-2", "editor");
    expect(match?.windowId).toBe("browser:ed-1");
    expect(match?.index).toBe(1);
  });
});
