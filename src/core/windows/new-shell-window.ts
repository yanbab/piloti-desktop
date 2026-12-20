/** The window an app of the shell opens in: where, how big, on which workspace. */
import type { AppDefinition, BuiltinAppId } from "@/core/data/catalog";
import { computeCenteredOrCascadedPosition } from "@/core/windows/cascade-position";
import type { SavedWindowBounds } from "@/core/windows/spatial-window-bounds";
import type { DesktopWindowInstance } from "@/core/windows/types";
import { clampWindowBounds, clampWorkspace, defaultMinWindowSize } from "@/core/windows/window-bounds";

export interface NewShellWindow {
  id: string;
  appId: string;
  builtin: BuiltinAppId;
  definition: AppDefinition;
  payload?: string;
  isolated: boolean;
  forceCsd?: boolean;
  /** Where this app and document last was. */
  remembered?: SavedWindowBounds;
  /** The windows there are, to cascade from those of the same app. */
  windows: readonly DesktopWindowInstance[];
  screen: { width: number; height: number };
  /** Kept free at the bottom by the cascade (the Dock). */
  bottomInset?: number;
  workspaces: { active: number; count: number };
  zIndex: number;
}

export function newShellWindow(w: NewShellWindow): DesktopWindowInstance {
  const { definition, remembered, screen, builtin, payload } = w;
  const minSize = definition.minSize ?? defaultMinWindowSize(definition.defaultSize);
  const size = {
    width: remembered?.size.width ?? Math.min(definition.defaultSize.width, screen.width - 48),
    height: remembered?.size.height ?? Math.min(definition.defaultSize.height, screen.height - 120),
  };
  const sameApp = w.windows
    .filter((other) => other.appId === w.appId && !other.minimized)
    .sort((a, b) => a.zIndex - b.zIndex)
    .map((other) => other.position);
  const workspace = clampWorkspace(w.workspaces.active, w.workspaces.count);
  const occupied = w.windows
    .filter((other) => other.appId !== w.appId && !other.minimized && (other.pinned || other.workspace === workspace))
    .map((other) => ({ ...other.position, ...other.size }));
  const bounds = clampWindowBounds(
    computeCenteredOrCascadedPosition(
      sameApp,
      size,
      screen.width,
      screen.height,
      remembered?.position,
      w.bottomInset,
      occupied,
    ),
    size,
    screen.width,
    screen.height,
    { minWidth: minSize.width, minHeight: minSize.height },
  );
  const holdsDocument = builtin === "texts" || builtin === "images";
  return {
    id: w.id,
    appId: w.appId,
    title: (holdsDocument && payload ? payload.split("/").pop() : "") || definition.name,
    iconName: definition.iconName,
    builtinComponent: builtin,
    isolated: w.isolated,
    clientFrame: w.forceCsd ?? builtin !== "terminal",
    workspace,
    position: bounds.position,
    size: bounds.size,
    minSize,
    minimized: false,
    maximized: remembered?.maximized ?? false,
    zIndex: w.zIndex,
    payload,
  };
}
