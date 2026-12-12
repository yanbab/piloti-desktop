import * as React from "react";
import { clockNow } from "@/core/system/clock";
import { dateLocale } from "@/core/system/date-locale";
import { describeTimeZones, searchTimeZones, type TimeZoneInfo } from "@/core/system/time-zones";
import { _ } from "@/core/util/i18n";
import { usePiloti } from "@/platform/shared/piloti";
import { listTimeZones } from "@/platform/shared/system-commands";
import { Command, CommandInput, CommandItem, CommandList, CommandShortcut } from "@/ui/components/ui/command";
import { Dialog, DialogContent, DialogTitle } from "@/ui/components/ui/dialog";

/** Every time zone by city; typing finds a city, a country, "UTC+1" or a zone's name. */
export function TimeZoneDialog({
  current,
  onChoose,
  onClose,
}: {
  current: string;
  onChoose: (timeZone: string) => void;
  onClose: () => void;
}) {
  const piloti = usePiloti();
  const [zones, setZones] = React.useState<readonly TimeZoneInfo[] | null>(null);
  const [query, setQuery] = React.useState("");
  const [selected, setSelected] = React.useState(current);

  React.useEffect(() => {
    let shown = true;
    void listTimeZones(piloti)
      .catch(() => [])
      .then((ids) => shown && setZones(describeTimeZones(ids, dateLocale(), clockNow())));
    return () => {
      shown = false;
    };
  }, [piloti]);

  // Opens on the zone in use.
  const listRef = React.useRef<HTMLDivElement | null>(null);
  React.useEffect(() => {
    const list = listRef.current;
    const row = zones && list?.querySelector<HTMLElement>("[data-checked]");
    if (!list || !row) return;
    const gap = row.getBoundingClientRect().top - list.getBoundingClientRect().top;
    list.scrollTop += gap - (list.clientHeight - row.offsetHeight) / 2;
  }, [zones]);

  const found = React.useMemo(() => searchTimeZones(zones ?? [], query), [zones, query]);
  const active = found.some((zone) => zone.id === selected) ? selected : (found[0]?.id ?? "");

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent variant="menu" showCloseButton={false} className="sm:max-w-[440px]">
        <DialogTitle className="sr-only">{_("Time Zone")}</DialogTitle>
        <Command label={_("Time Zone")} shouldFilter={false} value={active} onValueChange={setSelected}>
          <CommandInput
            autoFocus
            placeholder={_("City, country or UTC+1")}
            value={query}
            onValueChange={(next) => {
              setQuery(next);
              // The best match; the whole list starts at the current zone.
              setSelected(next ? "" : current);
            }}
            onClear={() => setQuery("")}
          />
          <CommandList ref={listRef} className="h-80">
            {found.map((zone) => (
              <CommandItem
                key={zone.id}
                value={zone.id}
                data-checked={zone.id === current || undefined}
                onSelect={() => onChoose(zone.id)}
              >
                <span className="min-w-0 flex-1 truncate">
                  {[zone.city, zone.country].filter(Boolean).join(", ")}
                </span>
                <CommandShortcut>{zone.offset}</CommandShortcut>
              </CommandItem>
            ))}
            {zones && found.length === 0 && <CommandItem disabled>{_("No time zone matches")}</CommandItem>}
          </CommandList>
        </Command>
      </DialogContent>
    </Dialog>
  );
}
