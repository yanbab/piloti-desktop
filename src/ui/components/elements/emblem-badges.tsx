import { AlertCircleIcon, BriefcaseIcon, StarIcon, TagIcon } from "lucide-react";
import { EMBLEM_META, type EmblemId } from "@/platform/shared/emblems";
import { _ } from "@/core/util/i18n";
import { cn } from "@/core/util/utils";

const ICONS = { favorite: StarIcon, important: AlertCircleIcon, work: BriefcaseIcon } as const;

/** The round tag badges stacked at the top right of a big icon (the info pane's). */
export function EmblemBadges({ emblems }: { emblems: readonly EmblemId[] }) {
  if (emblems.length === 0) return null;
  return (
    <div className="pointer-events-none absolute -top-1 -right-1 z-10 flex flex-col items-center">
      {emblems.map((emblem, index) => {
        const Icon = ICONS[emblem as keyof typeof ICONS] ?? TagIcon;
        return (
          <span
            key={emblem}
            aria-label={_(EMBLEM_META[emblem].label)}
            style={index > 0 ? { marginTop: "-9px" } : undefined}
            className={cn(
              "flex size-7 items-center justify-center rounded-full shadow-xs ring-1 ring-black/25 dark:ring-white/20",
              EMBLEM_META[emblem].badgeBgClass,
            )}
          >
            <Icon className="size-4" />
          </span>
        );
      })}
    </div>
  );
}
