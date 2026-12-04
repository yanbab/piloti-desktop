import * as React from "react";
import { cn } from "@/core/util/utils";
import { useFocusTrap } from "@/ui/hooks/use-focus-trap";

export type ModalSheetScope = "window" | "fixed" | "portal";
export type ModalSheetSize = "xs" | "sm" | "md" | "lg" | "xl";

export interface ModalSheetProps {
  scope?: ModalSheetScope;
  size?: ModalSheetSize;
  align?: "center" | "top";
  role?: "dialog" | "alertdialog";
  labelledBy?: string;
  ariaLabel?: string;
  onDismiss?: () => void;
  dismissOnBackdrop?: boolean;
  as?: "div" | "form";
  onSubmit?: React.FormEventHandler<HTMLFormElement>;
  dataSlot?: string;
  className?: string;
  cardClassName?: string;
  children: React.ReactNode;
}

/**
 * Shared modal container for in-window prompts and desktop portals.
 * Uses `ui-material-menu` + `.ui-modal-*` tokens and traps keyboard focus.
 */
export function ModalSheet({
  scope = "window",
  size = "xs",
  align = "center",
  role = "dialog",
  labelledBy,
  ariaLabel,
  onDismiss,
  dismissOnBackdrop = false,
  as = "div",
  onSubmit,
  dataSlot,
  className,
  cardClassName,
  children,
}: ModalSheetProps) {
  const cardRef = React.useRef<HTMLElement | null>(null);
  useFocusTrap(cardRef, true, onDismiss);

  const setCardRef = React.useCallback((node: HTMLElement | null) => {
    cardRef.current = node;
  }, []);

  const sharedCardProps = {
    role,
    "aria-modal": true as const,
    "aria-labelledby": labelledBy,
    "aria-label": ariaLabel,
    tabIndex: -1,
    "data-slot": dataSlot,
    "data-size": size !== "xs" ? size : undefined,
    onClick: (e: React.MouseEvent) => e.stopPropagation(),
    className: cn("ui-modal-card ui-material-menu", cardClassName),
  };

  return (
    <div
      data-scope={scope}
      data-align={align !== "center" ? align : undefined}
      onClick={dismissOnBackdrop ? onDismiss : undefined}
      className={cn("ui-modal-backdrop", className)}
    >
      {as === "form" ? (
        <form ref={setCardRef} onSubmit={onSubmit} {...sharedCardProps}>
          {children}
        </form>
      ) : (
        <div ref={setCardRef} {...sharedCardProps}>
          {children}
        </div>
      )}
    </div>
  );
}

