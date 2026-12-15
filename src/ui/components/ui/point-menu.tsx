import * as React from "react";
import { createPortal } from "react-dom";
import { cn } from "@/core/util/utils";
import { PopupSurfaceScope, usePopupSurface } from "@/ui/hooks/popup-layer";
import { ChevronRightIcon } from "./symbols";
import { MENU_POPUP_CLASS, MENU_SUB_TRIGGER_CLASS } from "./menu-styles";

/** Room kept between a menu and the edges of the screen. */
const EDGE = 6;

const ITEM = '[role^="menuitem"]:not(:disabled)';

/** The items of one menu, without those of an open submenu. */
function itemsOf(menu: Element): HTMLElement[] {
  return [...menu.querySelectorAll<HTMLElement>(ITEM)].filter(
    (item) => item.closest('[role="menu"]') === menu,
  );
}

/**
 * The keys of an open menu. Every key stays in it: the list behind must not
 * move its selection or take Escape for itself.
 */
function handleMenuKey(event: KeyboardEvent, root: HTMLElement, close: () => void) {
  event.stopPropagation();
  const focused = document.activeElement;
  const menu = (focused && root.contains(focused) && focused.closest('[role="menu"]')) || root;
  const items = itemsOf(menu);
  const at = items.indexOf(focused as HTMLElement);
  const step = (to: number) => items[(to + items.length) % items.length]?.focus();
  switch (event.key) {
    case "Escape":
    case "Tab":
      close();
      break;
    case "ArrowDown":
      step(at + 1);
      break;
    case "ArrowUp":
      step(at < 0 ? -1 : at - 1);
      break;
    case "Home":
      step(0);
      break;
    case "End":
      step(-1);
      break;
    case "ArrowRight":
      if (focused instanceof HTMLElement && focused.getAttribute("aria-haspopup") === "menu") {
        focused.click();
      }
      break;
    case "ArrowLeft":
      if (menu !== root) menu.parentElement?.querySelector<HTMLElement>(ITEM)?.focus();
      break;
    default:
      return; // Enter and Space press the focused item.
  }
  event.preventDefault();
}

/**
 * A menu where the pointer was pressed, for items written by hand: kept on
 * screen whatever its height, closed by Escape or a press outside, walked with
 * the arrows. It gives the keyboard back to what had it.
 */
export function PointMenu({
  x,
  y,
  onClose,
  className,
  children,
}: {
  x: number;
  y: number;
  onClose: () => void;
  className?: string;
  children: React.ReactNode;
}) {
  const menuRef = React.useRef<HTMLDivElement>(null);
  const closeRef = React.useRef(onClose);
  closeRef.current = onClose;
  usePopupSurface(true, onClose);

  // Every render: items come late (the apps that open a file, Run).
  React.useLayoutEffect(() => {
    const menu = menuRef.current;
    if (!menu) return;
    const left = Math.min(x, window.innerWidth - menu.offsetWidth - EDGE);
    const top = Math.min(y, window.innerHeight - menu.offsetHeight - EDGE);
    menu.style.left = `${Math.max(EDGE, left)}px`;
    menu.style.top = `${Math.max(EDGE, top)}px`;
  });

  React.useEffect(() => {
    const menu = menuRef.current;
    if (!menu) return;
    const before = document.activeElement;
    menu.focus({ preventScroll: true });
    const onKeyDown = (event: KeyboardEvent) =>
      handleMenuKey(event, menu, () => closeRef.current());
    window.addEventListener("keydown", onKeyDown, true);
    return () => {
      window.removeEventListener("keydown", onKeyDown, true);
      // Unless the chosen item moved it (a rename field, a dialog).
      const lost = !document.activeElement || document.activeElement === document.body;
      if (lost && before instanceof HTMLElement) before.focus({ preventScroll: true });
    };
  }, []);

  return createPortal(
    <div
      data-popup-backdrop=""
      className="fixed inset-0 z-[500]"
      onClick={onClose}
      onContextMenu={(e) => {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }}
    >
      <div
        ref={menuRef}
        role="menu"
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
        // The pointer takes the highlight over from the arrows.
        onPointerMove={(e) => {
          const focused = document.activeElement;
          if (focused === menuRef.current || focused?.contains(e.target as Node)) return;
          menuRef.current?.focus({ preventScroll: true });
        }}
        className={cn(
          MENU_POPUP_CLASS,
          "fixed min-w-44 overflow-visible outline-none [&_button]:outline-none [&_button:focus]:bg-ui-menu-highlight",
          className,
        )}
      >
        <PopupSurfaceScope>{children}</PopupSurfaceScope>
      </div>
    </div>,
    document.body,
  );
}

/** An item that opens its entries in a menu beside it, on hover or click. */
export function PointSubmenu({ label, children }: { label: string; children: React.ReactNode }) {
  const [open, setOpen] = React.useState(false);
  const triggerRef = React.useRef<HTMLButtonElement>(null);
  const popupRef = React.useRef<HTMLDivElement>(null);
  const closeTimer = React.useRef<number | undefined>(undefined);
  const focusFirst = React.useRef(false);

  // Beside the item, flipped and lifted as needed to stay on screen.
  React.useLayoutEffect(() => {
    const trigger = triggerRef.current;
    const popup = popupRef.current;
    if (!open || !trigger || !popup) return;
    const at = trigger.getBoundingClientRect();
    const { offsetWidth: width, offsetHeight: height } = popup;
    const fitsRight = at.right + width <= window.innerWidth;
    popup.style.left = fitsRight ? "100%" : `${-width}px`;
    popup.style.top = `${Math.min(-6, window.innerHeight - at.top - height - EDGE)}px`;
    if (focusFirst.current) itemsOf(popup)[0]?.focus();
    focusFirst.current = false;
  }, [open]);

  React.useEffect(() => () => window.clearTimeout(closeTimer.current), []);

  const show = () => {
    window.clearTimeout(closeTimer.current);
    setOpen(true);
  };
  // A short delay lets the pointer cross other items on its way in.
  const hideSoon = () => {
    window.clearTimeout(closeTimer.current);
    closeTimer.current = window.setTimeout(() => setOpen(false), 200);
  };

  return (
    <div
      className="relative"
      onPointerEnter={show}
      onPointerLeave={hideSoon}
      // The arrows went back to the parent menu, or past it.
      onBlur={(e) => {
        const to = e.relatedTarget;
        if (popupRef.current?.contains(e.target) && to instanceof Node && !popupRef.current.contains(to)) {
          if (!e.currentTarget.matches(":hover")) setOpen(false);
        }
      }}
    >
      <button
        ref={triggerRef}
        type="button"
        role="menuitem"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={(e) => {
          // From the keyboard (no pointer detail), go to its first item.
          if (e.detail === 0) {
            if (open && popupRef.current) itemsOf(popupRef.current)[0]?.focus();
            else focusFirst.current = true;
          }
          show();
        }}
        className={cn(
          MENU_SUB_TRIGGER_CLASS,
          "w-full text-left hover:bg-ui-menu-highlight",
          open && "bg-ui-menu-highlight",
        )}
      >
        <span className="flex-1">{label}</span>
        <ChevronRightIcon className="size-3.5" strokeWidth={2.25} />
      </button>
      {open && (
        <div ref={popupRef} role="menu" className={cn(MENU_POPUP_CLASS, "absolute z-10 w-max min-w-44 overflow-visible")}>
          {children}
        </div>
      )}
    </div>
  );
}
