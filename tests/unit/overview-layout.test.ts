import { describe, expect, test } from "bun:test";
import { computeOverviewLayouts, computeOverviewWindowLayouts, overviewFrameOf, overviewNeighbour } from "@/shell/overview/overview-layout";
import type { DesktopWindowInstance } from "@/ui/context/WindowsContext";

const workArea = { x: 0, y: 0, width: 1440, height: 790 };
const stage = { width: 1440, height: 870 };
const win = (extra: Partial<DesktopWindowInstance>) =>
  ({ id: "a", position: { x: 500, y: 200 }, size: { width: 400, height: 300 }, ...extra }) as DesktopWindowInstance;

describe("overview layout", () => {
  test("a maximized window starts from the work area, not from its saved bounds", () => {
    const frameOf = overviewFrameOf(workArea, stage);
    const layout = computeOverviewWindowLayouts([win({ maximized: true })], 1440, 870, frameOf).get("a")!;
    expect(layout.dx).toBeCloseTo(layout.targetX - workArea.x);
    expect(layout.dy).toBeCloseTo(layout.targetY - workArea.y);
    expect(layout.scaledWidth / layout.scaledHeight).toBeCloseTo(1440 / 790);
  });

  test("a fullscreen window fills the stage; others keep their bounds", () => {
    const frameOf = overviewFrameOf(workArea, stage);
    expect(frameOf(win({ fullscreen: true }))).toEqual({ x: 0, y: 0, ...stage });
    expect(frameOf(win({}))).toEqual({ x: 500, y: 200, width: 400, height: 300 });
  });

  test("each workspace is spread out on its own, whichever is active", () => {
    const windows = [win({ id: "a", workspace: 1 }), win({ id: "b", workspace: 2 }), win({ id: "c", workspace: 2 })];
    const on1 = computeOverviewLayouts(windows, 1, workArea, stage);
    const on2 = computeOverviewLayouts(windows, 2, workArea, stage);
    expect([...on1.keys()].sort()).toEqual(["a", "b", "c"]);
    for (const id of ["a", "b", "c"]) expect(on2.get(id)).toEqual(on1.get(id)!);
  });

  test("arrows go to the nearest window that way", () => {
    const windows = [
      win({ id: "a", position: { x: 0, y: 0 } }),
      win({ id: "b", position: { x: 500, y: 0 } }),
      win({ id: "c", position: { x: 0, y: 400 } }),
      win({ id: "d", position: { x: 500, y: 400 } }),
    ];
    const layouts = [...computeOverviewWindowLayouts(windows, 1440, 870).values()];
    expect(overviewNeighbour(layouts, "a", "right")).toBe("b");
    expect(overviewNeighbour(layouts, "a", "down")).toBe("c");
    expect(overviewNeighbour(layouts, "d", "left")).toBe("c");
    expect(overviewNeighbour(layouts, "d", "up")).toBe("b");
    expect(overviewNeighbour(layouts, "a", "up")).toBeUndefined();
    expect(overviewNeighbour(layouts, "b", "right")).toBeUndefined();
  });
});
