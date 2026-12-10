import * as React from "react"
import { ChevronDownIcon, RefreshCwIcon, ChevronRightIcon } from "@/ui/components/ui/symbols";

import { cn } from "@/core/util/utils"

// The grouped form layout of System Settings: section titles above rounded
// groups of rows, each row a label on the left and a control on the right.
function GroupedForm({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="grouped-form"
      className={cn(
        "ui-form",
        className
      )}
      {...props}
    />
  )
}

function GroupedFormSection({
  className,
  ...props
}: React.ComponentProps<"section">) {
  return (
    <section
      data-slot="grouped-form-section"
      className={cn("ui-form-section", className)}
      {...props}
    />
  )
}

function GroupedFormSectionTitle({
  className,
  ...props
}: React.ComponentProps<"h3">) {
  return (
    <h3
      data-slot="grouped-form-section-title"
      className={cn(
        "ui-form-section-title",
        className
      )}
      {...props}
    />
  )
}

// One rounded box of rows.
function GroupedFormGroup({
  className,
  ...props
}: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="grouped-form-group"
      className={cn(
        "ui-form-group",
        className
      )}
      {...props}
    />
  )
}

function GroupedFormRow({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="grouped-form-row"
      className={cn(
        "ui-form-row",
        className
      )}
      {...props}
    />
  )
}

// The left side of a row: a title with an optional description below it.
function GroupedFormRowLabel({
  className,
  ...props
}: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="grouped-form-row-label"
      className={cn("ui-form-row-label min-w-0 flex-1", className)}
      {...props}
    />
  )
}

function GroupedFormRowTitle({
  className,
  ...props
}: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="grouped-form-row-title"
      className={cn("ui-form-row-title truncate", className)}
      {...props}
    />
  )
}

function GroupedFormRowDescription({
  className,
  ...props
}: React.ComponentProps<"p">) {
  return (
    <p
      data-slot="grouped-form-row-description"
      className={cn(
        "ui-form-row-description truncate",
        className
      )}
      {...props}
    />
  )
}

// The right side of a row: a switch, pop-up button, checkboxes and so on.
function GroupedFormRowControl({
  className,
  ...props
}: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="grouped-form-row-control"
      className={cn("ui-form-row-control shrink-0", className)}
      {...props}
    />
  )
}

// A full-row clickable expander row (Adwaita/macOS style) with only a chevron on the right.
function GroupedFormExpanderRow({
  title,
  description,
  expanded,
  onToggle,
  className,
}: {
  title: React.ReactNode
  description?: React.ReactNode
  expanded: boolean
  onToggle: () => void
  className?: string
}) {
  return (
    <button
      type="button"
      aria-expanded={expanded}
      onClick={onToggle}
      data-slot="grouped-form-row"
      className={cn("ui-form-row", className)}
    >
      <GroupedFormRowLabel>
        <GroupedFormRowTitle>{title}</GroupedFormRowTitle>
        {description && (
          <GroupedFormRowDescription>{description}</GroupedFormRowDescription>
        )}
      </GroupedFormRowLabel>
      <GroupedFormRowControl>
        {expanded ? (
          <ChevronDownIcon className="size-4 text-ui-label-secondary" />
        ) : (
          <ChevronRightIcon className="size-4 text-ui-label-secondary" />
        )}
      </GroupedFormRowControl>
    </button>
  )
}

/** A group whose header row opens a list of rows below it (Settings › Security permissions). */
function GroupedFormAccordion({
  title,
  description,
  badge,
  open,
  onOpenChange,
  children,
  className,
}: {
  title: React.ReactNode
  description?: React.ReactNode
  /** A small count shown beside the title. */
  badge?: React.ReactNode
  open: boolean
  onOpenChange: (open: boolean) => void
  children: React.ReactNode
  className?: string
}) {
  return (
    <div className={className}>
      <button
        type="button"
        onClick={() => onOpenChange(!open)}
        aria-expanded={open}
        data-slot="settings-list-row"
        className={cn(
          "flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors",
          open ? "bg-black/4 dark:bg-white/6" : "hover-fill:bg-black/3 dark:hover-fill:bg-white/4"
        )}
      >
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="text-ui-body font-semibold text-ui-label">{title}</span>
            {badge != null && (
              <span className="rounded-full bg-black/6 px-2 py-0.5 text-ui-caption font-medium text-ui-label-secondary dark:bg-white/10">
                {badge}
              </span>
            )}
          </div>
          {description && (
            <div className="truncate text-ui-small text-ui-label-tertiary">{description}</div>
          )}
        </div>
        <ChevronDownIcon
          className={cn(
            "size-4 shrink-0 text-ui-label-tertiary transition-transform duration-150",
            open && "rotate-180"
          )}
        />
      </button>
      {open && (
        <div className="divide-y divide-ui-separator/70 border-t border-ui-separator/70">{children}</div>
      )}
    </div>
  )
}

/** Above a list whose values are still being read. */
function GroupedFormLoading({ children }: { children: React.ReactNode }) {
  return (
    <div role="status" className="flex items-center gap-2 px-1 text-ui-small text-ui-label-secondary">
      <RefreshCwIcon className="size-3.5 animate-spin" />
      {children}
    </div>
  )
}

/** What went wrong, under a row's description. */
function GroupedFormRowError({ children }: { children: React.ReactNode }) {
  return <span role="alert" className="block text-ui-red">{children}</span>
}

export {
  GroupedFormRowError,
  GroupedForm,
  GroupedFormAccordion,
  GroupedFormExpanderRow,
  GroupedFormGroup,
  GroupedFormLoading,
  GroupedFormRow,
  GroupedFormRowControl,
  GroupedFormRowDescription,
  GroupedFormRowLabel,
  GroupedFormRowTitle,
  GroupedFormSection,
  GroupedFormSectionTitle,
}
