import * as React from "react";
import { Button } from "@/ui/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/ui/components/ui/select";
import { GroupedFormGroup, GroupedFormRow, GroupedFormRowControl, GroupedFormRowDescription, GroupedFormRowLabel, GroupedFormRowTitle } from "@/ui/components/ui/grouped-form";
import { BrowserPageFrame, BrowserPageHeading } from "@/ui/components/elements/browser-page";
import type { BrowserPagesHost } from "@/apps/browser-pages/host";
import { clearSince } from "@/core/address/history-groups";
import { _ } from "@/core/util/i18n";

type Range = "hour" | "day" | "week" | "all";

export function SettingsPage({ host }: { host: BrowserPagesHost }) {
  const [range, setRange] = React.useState<Range>("day");
  const [done, setDone] = React.useState(false);
  const labels: Record<Range, string> = {
    hour: _("The last hour"),
    day: _("The last day"),
    week: _("The last week"),
    all: _("Everything"),
  };
  return (
    <BrowserPageFrame title={_("Browser Settings")}>
      <section className="flex flex-col gap-2">
        <BrowserPageHeading>{_("Clear browsing data")}</BrowserPageHeading>
        <GroupedFormGroup>
          <GroupedFormRow>
            <GroupedFormRowLabel>
              <GroupedFormRowTitle>{_("Pages visited")}</GroupedFormRowTitle>
              <GroupedFormRowDescription>{done ? _("Done.") : _("Bookmarks stay.")}</GroupedFormRowDescription>
            </GroupedFormRowLabel>
            <GroupedFormRowControl>
              <Select
                value={range}
                items={Object.entries(labels).map(([value, label]) => ({ value, label }))}
                onValueChange={(value) => {
                  setRange(value as Range);
                  setDone(false);
                }}
              >
                <SelectTrigger size="sm" aria-label={_("Time range")}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(labels).map(([value, label]) => (
                    <SelectItem key={value} value={value}>
                      {label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  host.clearHistorySince(clearSince(range, Date.now()));
                  setDone(true);
                }}
              >
                {_("Clear")}
              </Button>
            </GroupedFormRowControl>
          </GroupedFormRow>
        </GroupedFormGroup>
      </section>
    </BrowserPageFrame>
  );
}
