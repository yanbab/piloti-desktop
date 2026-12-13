import * as React from "react";
import { onShellEvent, type ShellEventMap } from "@/core/windows/shell-events";
import { sendToModule } from "@/platform/shared/module-ipc";
import { usePiloti } from "@/platform/shared/piloti";
import { DRAG_THRESHOLD } from "@/ui/fx/drag-feedback";

/** How often a module under a shell drag hears where it is. */
const MODULE_OVER_MS = 33;

/**
 * While the shell drags anything (items, a window, a divider), a layer over
 * the module's view: the engine gives each pointer move to the surface under
 * the pointer, so without it the view would take the drag and its release
 * from the shell. Items dragged over it are reported to the module, which
 * lights the folder under them (it takes the drop through `routeItemDrop`).
 * With `windowId` (a Browser page), the window takes the drop.
 * A drag started in the module itself never shows it: the shell saw no press.
 */
export function DropShield({ instance, windowId }: { instance?: string | null; windowId?: string }) {
  const piloti = usePiloti();
  const [shown, setShown] = React.useState(false);
  React.useEffect(() => {
    let press: { x: number; y: number } | null = null;
    const onDown = (e: PointerEvent) => {
      if (e.button === 0) press = { x: e.clientX, y: e.clientY };
    };
    const onMove = (e: PointerEvent) => {
      if ((e.buttons & 1) === 0) {
        press = null;
        setShown(false);
        return;
      }
      if (press && Math.hypot(e.clientX - press.x, e.clientY - press.y) > DRAG_THRESHOLD) setShown(true);
    };
    const onUp = () => {
      press = null;
      setShown(false);
    };
    window.addEventListener("pointerdown", onDown, true);
    window.addEventListener("pointermove", onMove, true);
    window.addEventListener("pointerup", onUp, true);
    window.addEventListener("pointercancel", onUp, true);
    window.addEventListener("blur", onUp);
    return () => {
      window.removeEventListener("pointerdown", onDown, true);
      window.removeEventListener("pointermove", onMove, true);
      window.removeEventListener("pointerup", onUp, true);
      window.removeEventListener("pointercancel", onUp, true);
      window.removeEventListener("blur", onUp);
    };
  }, []);
  // A control of the module's titlebar was dragged: the window follows, and
  // the layer keeps the pointer in the shell until the release (or 15 s).
  React.useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const off = () => {
      clearTimeout(timer);
      setShown(false);
    };
    const onWindowDrag = (detail: ShellEventMap["piloti:module-drag-window"]) => {
      const d = detail;
      if (d.instance !== instance) return;
      clearTimeout(timer);
      if (!d.on) return setShown(false);
      setShown(true);
      timer = setTimeout(off, 15_000);
    };
    const offWindowDrag = onShellEvent("piloti:module-drag-window", onWindowDrag);
    return () => {
      offWindowDrag();
      clearTimeout(timer);
    };
  }, [instance]);
  // Items dragged over the view: the module lights its folder under them.
  React.useEffect(() => {
    if (!instance) return;
    let over = false;
    let sentAt = 0;
    const leave = () => {
      if (!over) return;
      over = false;
      sendToModule(piloti, { to: instance, type: "drag", state: "leave" });
    };
    const onDrag = (detail: ShellEventMap["piloti:file-drag"]) => {
      const rect = document
        .querySelector(`[data-module-instance="${CSS.escape(instance)}"]`)
        ?.getBoundingClientRect();
      const paths = (detail?.items ?? []).flatMap((i) => (i.path?.startsWith("/") ? [i.path] : []));
      if (!detail?.active || !rect || detail.clientX === undefined || detail.clientY === undefined) {
        leave();
        return;
      }
      const inside =
        detail.clientX >= rect.left && detail.clientX < rect.right &&
        detail.clientY >= rect.top && detail.clientY < rect.bottom;
      if (!inside || paths.length === 0) {
        leave();
        return;
      }
      const now = performance.now();
      if (over && now - sentAt < MODULE_OVER_MS) return;
      over = true;
      sentAt = now;
      sendToModule(piloti, {
        to: instance,
        type: "drag",
        state: "over",
        paths,
        x: detail.clientX - rect.left,
        y: detail.clientY - rect.top,
      });
    };
    const offDrag = onShellEvent("piloti:file-drag", onDrag);
    return () => {
      offDrag();
      leave();
    };
  }, [instance, piloti]);
  // It takes drops for the module: the engine may not list the view under it.
  return shown ? (
    <div
      data-drop-shield
      data-module-instance={instance ?? undefined}
      data-drop-window-id={windowId}
      className="absolute inset-0 z-30"
    />
  ) : null;
}
