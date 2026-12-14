import { cn } from "@/core/util/utils";

export type StyleMode = "system" | "light" | "dark";

/** A small stylised window in light or dark colours; Auto is half of each. */
function MiniWindow({ dark }: { dark: boolean }) {
  const frame = dark ? "#303030" : "#fafafa";
  const bar = dark ? "#242424" : "#ebebeb";
  const line = dark ? "#5e5c64" : "#c0bfbc";
  return (
    <div className="flex h-full w-full flex-col overflow-hidden" style={{ background: frame }}>
      <div className="flex h-[9px] shrink-0 items-center gap-[3px] px-1.5" style={{ background: bar }}>
        <span className="size-[3px] rounded-full" style={{ background: line }} />
        <span className="size-[3px] rounded-full" style={{ background: line }} />
      </div>
      <div className="flex flex-1 gap-1.5 p-1.5">
        <div className="w-4 rounded-[2px]" style={{ background: bar }} />
        <div className="flex flex-1 flex-col gap-1">
          <span className="h-[3px] w-3/4 rounded-full" style={{ background: "var(--color-ui-accent, #3584e4)" }} />
          <span className="h-[3px] w-full rounded-full" style={{ background: line }} />
          <span className="h-[3px] w-2/3 rounded-full" style={{ background: line }} />
        </div>
      </div>
    </div>
  );
}

export function StyleThumbnails({
  value,
  onChange,
  labels,
}: {
  value: StyleMode;
  onChange: (mode: StyleMode) => void;
  labels: Record<StyleMode | "group", string>;
}) {
  const options: { id: StyleMode; label: string }[] = [
    { id: "system", label: labels.system },
    { id: "light", label: labels.light },
    { id: "dark", label: labels.dark },
  ];
  return (
    <div role="radiogroup" aria-label={labels.group} className="flex gap-3">
      {options.map(({ id, label }) => {
        const selected = value === id;
        return (
          <button
            key={id}
            type="button"
            role="radio"
            aria-checked={selected}
            onClick={() => onChange(id)}
            className="group flex flex-col items-center gap-1.5 outline-none"
          >
            <span
              className={cn(
                "relative block h-[54px] w-[86px] overflow-hidden rounded-[8px] ring-1 ring-black/15 transition-shadow group-focus-visible:ring-2 group-focus-visible:ring-ui-accent/60 dark:ring-white/20",
                selected && "ring-2 ring-ui-accent",
              )}
            >
              {id === "system" ? (
                <>
                  <span className="absolute inset-0"><MiniWindow dark={false} /></span>
                  <span className="absolute inset-0" style={{ clipPath: "polygon(100% 0, 100% 100%, 0 100%)" }}>
                    <MiniWindow dark />
                  </span>
                </>
              ) : (
                <MiniWindow dark={id === "dark"} />
              )}
            </span>
            <span className={cn("text-ui-small", selected ? "font-medium text-ui-label" : "text-ui-label-secondary")}>
              {label}
            </span>
          </button>
        );
      })}
    </div>
  );
}
