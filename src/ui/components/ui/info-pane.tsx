import * as React from "react"
import { PanelRightIcon } from "lucide-react";

import { _ } from "@/core/util/i18n"
import { cn } from "@/core/util/utils"
import { PanelResizeHandle, usePanelWidth } from "@/ui/components/ui/resizable-panel"

/**
 * The right-hand info pane (Folders' "Get Info", App Store details): a
 * resizable side panel using the sidebar's resize code, and its toggle.
 * Dragging it narrower than `collapseBelow` closes it.
 *
 * Its content: an `InfoPaneHeader` (big icon, name, a line or two), then
 * `InfoPaneRows` of `InfoPaneRow` (label left, value right) and
 * `InfoPaneSection`s. Apps fill these in; how they look stays here.
 */
export function useInfoPane(
  id: string,
  /** Keeps open and width for the next window, e.g. in the app's settings. */
  remember?: {
    read: () => { open: boolean; width: number }
    write: (patch: { open?: boolean; width?: number }) => void
  },
) {
  const [open, setOpen] = React.useState(() => remember?.read().open ?? false)
  const rememberRef = React.useRef(remember)
  rememberRef.current = remember
  React.useEffect(() => {
    rememberRef.current?.write({ open })
  }, [open])
  const panel = usePanelWidth({
    storage: remember && {
      read: () => ({ width: remember.read().width, collapsed: false }),
      write: ({ width }) => remember.write({ width }),
    },
    id,
    side: "left",
    defaultWidth: 240,
    min: 200,
    max: 420,
    collapseBelow: 150,
    onCollapsedChange: (collapsed) => {
      if (collapsed) setOpen(false)
    },
  })
  const { setCollapsed } = panel
  React.useEffect(() => {
    if (open) setCollapsed(false)
  }, [open, setCollapsed])
  return { open, setOpen, panel }
}

export function InfoPane({
  pane,
  label,
  className,
  children,
}: {
  pane: ReturnType<typeof useInfoPane>
  label?: string
  className?: string
  children: React.ReactNode
}) {
  if (!pane.open) return null
  const { panel } = pane
  return (
    <div
      data-slot="info-pane"
      className={cn(
        "relative flex shrink-0",
        // TODO: use the shared motion library once it lands.
        !panel.dragging && "transition-[width] duration-200 ease-[var(--fx-ease-settle)]"
      )}
      style={{ width: panel.width }}
    >
      <PanelResizeHandle
        side="left"
        dragging={panel.dragging}
        handleProps={panel.handleProps}
        label={_("Resize info pane")}
        style={{ left: -4 }}
      />
      <aside
        aria-label={label ?? _("Info Pane")}
        // The main pane's background, a separator, no header bar.
        className={cn(
          "flex min-w-0 flex-1 flex-col gap-4 overflow-y-auto border-l border-ui-separator px-3 pt-5 pb-3 text-ui-label",
          className
        )}
      >
        {children}
      </aside>
    </div>
  )
}

/** The headerbar button that shows or hides the info pane: the sidebar icon (never an (i)). */
export function InfoPaneToggle({
  pane,
  icon: Icon = PanelRightIcon,
}: {
  pane: ReturnType<typeof useInfoPane>
  icon?: React.ComponentType<{ className?: string }>
}) {
  return (
    <button
      type="button"
      aria-label={_("Toggle Info Pane")}
      title={_("Get Info")}
      aria-pressed={pane.open}
      onClick={() => pane.setOpen((v) => !v)}
      className={cn(
        "flex size-ui-toolbar items-center justify-center rounded-ui-control transition-colors",
        pane.open
          ? "bg-black/10 text-ui-label dark:bg-white/15"
          : "text-ui-label-secondary hover-fill:bg-black/8 hover-fill:text-ui-label dark:hover-fill:bg-white/10"
      )}
    >
      <Icon className="size-4" />
    </button>
  )
}

/** The top of the pane: a big icon, the name, and up to two lines under it. */
export function InfoPaneHeader({
  icon,
  title,
  subtitle,
  detail,
  children,
}: {
  icon: React.ReactNode
  title: React.ReactNode
  subtitle?: React.ReactNode
  detail?: React.ReactNode
  /** Under the text: actions such as Install or Open. */
  children?: React.ReactNode
}) {
  return (
    <header data-slot="info-pane-header" className="flex flex-col items-center gap-1 text-center">
      <div className="mb-2 size-24 shrink-0 [&>*]:size-full">{icon}</div>
      <h2 className="w-full text-ui-title font-bold break-words text-ui-label select-text">
        {title}
      </h2>
      {subtitle && <p className="w-full text-ui-body text-ui-label-secondary">{subtitle}</p>}
      {detail && <p className="w-full text-ui-small text-ui-label-secondary">{detail}</p>}
      {children && <div className="mt-2 flex w-full gap-2 [&>*]:flex-1">{children}</div>}
    </header>
  )
}

/** A titled group under the header, such as Tags. */
export function InfoPaneSection({
  title,
  children,
}: {
  title: React.ReactNode
  children: React.ReactNode
}) {
  return (
    <section data-slot="info-pane-section" className="flex flex-col gap-1.5">
      <h3 className="px-1 text-ui-small font-semibold text-ui-label-secondary">{title}</h3>
      {children}
    </section>
  )
}

/** Rows in a rounded group, as in Settings. */
export function InfoPaneRows({ children }: { children: React.ReactNode }) {
  return (
    <dl data-slot="info-pane-rows" className="ui-form-group">
      {children}
    </dl>
  )
}

/** A row: the label on the left, the value on the right (cut with … when long). */
export function InfoPaneRow({
  label,
  value,
  title,
}: {
  label: React.ReactNode
  value: React.ReactNode
  /** The whole value, shown on hover when it is cut. */
  title?: string
}) {
  return (
    <div data-slot="info-pane-row" className="ui-form-row min-w-0">
      <dt className="shrink-0 text-ui-body text-ui-label-secondary">{label}</dt>
      <dd
        title={title}
        className="min-w-0 truncate text-right text-ui-body text-ui-label select-text"
      >
        {value}
      </dd>
    </div>
  )
}
