import * as React from "react"
import { MinusIcon, PanelRightIcon, PlusIcon } from "lucide-react";
import { Button } from "@/ui/components/ui/button"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/ui/components/ui/select"
import { Switch } from "@/ui/components/ui/switch"
import { ChevronDownIcon } from "@/ui/components/ui/symbols"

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
  const { panel } = pane
  const hostRef = React.useRef<HTMLDivElement | null>(null)
  const [overlay, setOverlay] = React.useState(false)

  React.useLayoutEffect(() => {
    const parent = hostRef.current?.parentElement
    if (!parent) return
    const update = () => setOverlay(parent.clientWidth < 580)
    update()
    const observer = new ResizeObserver(update)
    observer.observe(parent)
    return () => observer.disconnect()
  }, [])

  return (
    <div ref={hostRef} className="contents">
      {overlay && pane.open && (
        <div
          aria-hidden="true"
          onClick={() => pane.setOpen(false)}
          className="absolute inset-0 z-20 bg-black/25 transition-opacity duration-200 dark:bg-black/45"
        />
      )}
      <div
        data-slot="info-pane"
        aria-hidden={!pane.open}
        inert={!pane.open || undefined}
        className={cn(
          "flex shrink-0 overflow-hidden",
          overlay
            ? "absolute inset-y-0 right-0 z-30 bg-ui-window shadow-xl transition-transform duration-200 ease-[var(--fx-ease-settle)]"
            : "relative",
          overlay && (pane.open ? "translate-x-0" : "pointer-events-none translate-x-full"),
          !overlay && !panel.dragging && "transition-[width] duration-200 ease-[var(--fx-ease-settle)]",
          !overlay && !pane.open && "pointer-events-none",
        )}
        style={{ width: overlay ? panel.width : pane.open ? panel.width : 0 }}
      >
        {pane.open && (
          <PanelResizeHandle
            side="left"
            dragging={panel.dragging}
            handleProps={panel.handleProps}
            label={_("Resize info pane")}
            style={{ left: -4 }}
          />
        )}
        <aside
          aria-label={label ?? _("Info Pane")}
          style={{ width: panel.width }}
          className={cn(
            "flex min-w-0 shrink-0 flex-col gap-4 overflow-y-auto border-l border-ui-separator px-3 pt-5 pb-3 text-ui-label",
            className
          )}
        >
          {children}
        </aside>
      </div>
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
      <div className="mb-1 size-16 shrink-0 [&>*]:size-full">{icon}</div>
      <h2 className="w-full text-ui-title font-bold break-words text-ui-label select-text">
        {title}
      </h2>
      {subtitle && <p className="w-full text-ui-body text-ui-label-secondary">{subtitle}</p>}
      {detail && <p className="w-full text-ui-body text-ui-label-secondary">{detail}</p>}
      {children && <div className="mt-2 flex w-full gap-2 [&>*]:flex-1">{children}</div>}
    </header>
  )
}

/**
 * A card under the header: a title with an arrow on the right that folds it,
 * then its content in a rounded group. The first card (Infos) has no title:
 * use `InfoPaneRows` for it.
 */
export function InfoPaneSection({
  title,
  defaultOpen = true,
  children,
}: {
  title: React.ReactNode
  defaultOpen?: boolean
  children: React.ReactNode
}) {
  const [open, setOpen] = React.useState(defaultOpen)
  const bodyId = React.useId()
  return (
    <section data-slot="info-pane-section" className="flex flex-col gap-1.5">
      <h3 className="text-ui-body font-semibold text-ui-label-secondary">
        <button
          type="button"
          aria-expanded={open}
          aria-controls={bodyId}
          onClick={() => setOpen((v) => !v)}
          className="flex w-full cursor-default items-center justify-between px-1 py-0.5 text-left"
        >
          {title}
          <ChevronDownIcon
            className={cn("size-3.5 transition-transform duration-150", !open && "-rotate-90")}
          />
        </button>
      </h3>
      {open && (
        <div id={bodyId} data-slot="info-pane-card" className="ui-form-group">
          {children}
        </div>
      )}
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

/** A row with a control on the right: `children` is the switch, menu or stepper. */
export function InfoPaneControlRow({
  label,
  children,
}: {
  label: React.ReactNode
  children: React.ReactNode
}) {
  return (
    <div data-slot="info-pane-row" className="ui-form-row min-w-0">
      <span className="min-w-0 shrink text-ui-body text-ui-label">{label}</span>
      <div className="flex shrink-0 items-center gap-1">{children}</div>
    </div>
  )
}

export function InfoPaneSwitchRow({
  label,
  checked,
  onChange,
}: {
  label: string
  checked: boolean
  onChange: (checked: boolean) => void
}) {
  return (
    <InfoPaneControlRow label={label}>
      <Switch size="sm" aria-label={label} checked={checked} onCheckedChange={onChange} />
    </InfoPaneControlRow>
  )
}

export function InfoPaneSelectRow<V extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string
  value: V
  options: readonly { value: V; label: string }[]
  onChange: (value: V) => void
}) {
  return (
    <InfoPaneControlRow label={label}>
      <Select items={options} value={value} onValueChange={(next) => onChange(next as V)}>
        <SelectTrigger size="sm" aria-label={label}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {options.map((o) => (
            <SelectItem key={o.value} value={o.value}>
              {o.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </InfoPaneControlRow>
  )
}

/** A number with − and + buttons. */
export function InfoPaneStepperRow({
  label,
  value,
  min,
  max,
  onChange,
}: {
  label: string
  value: number
  min: number
  max: number
  onChange: (value: number) => void
}) {
  return (
    <InfoPaneControlRow label={label}>
      <span className="min-w-4 text-right text-ui-body text-ui-label tabular-nums">{value}</span>
      <Button
        variant="secondary"
        size="icon"
        aria-label={_("Decrease")}
        disabled={value <= min}
        onClick={() => onChange(value - 1)}
      >
        <MinusIcon className="size-3.5" />
      </Button>
      <Button
        variant="secondary"
        size="icon"
        aria-label={_("Increase")}
        disabled={value >= max}
        onClick={() => onChange(value + 1)}
      >
        <PlusIcon className="size-3.5" />
      </Button>
    </InfoPaneControlRow>
  )
}
