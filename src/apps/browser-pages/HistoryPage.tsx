import * as React from "react";
import { XIcon } from "lucide-react";
import { Button } from "@/ui/components/ui/button";
import { ConfirmDialog } from "@/ui/components/ui/confirm-dialog";
import { SearchField } from "@/ui/components/ui/search-field";
import { EmptyState } from "@/ui/components/ui/empty-state";
import { ClockIcon } from "@/ui/components/ui/symbols";
import { BrowserPageFrame, BrowserPageHeading, BrowserPageList, BrowserPageRow, SiteLetter } from "@/ui/components/elements/browser-page";
import type { BrowserPagesHost } from "@/apps/browser-pages/host";
import { siteOf, titleOf } from "@/apps/browser-pages/site";
import { daysAgo, historyByDay } from "@/core/address/history-groups";
import { _ } from "@/core/util/i18n";

const time = new Intl.DateTimeFormat(undefined, { hour: "2-digit", minute: "2-digit" });
const date = new Intl.DateTimeFormat(undefined, { weekday: "long", day: "numeric", month: "long", year: "numeric" });

function dayLabel(day: number): string {
  const ago = daysAgo(day, Date.now());
  return ago === 0 ? _("Today") : ago === 1 ? _("Yesterday") : date.format(day);
}

export function HistoryPage({ host }: { host: BrowserPagesHost }) {
  const [query, setQuery] = React.useState("");
  const [confirming, setConfirming] = React.useState(false);
  const days = React.useMemo(() => historyByDay(host.history, query), [host.history, query]);
  return (
    <BrowserPageFrame
      title={_("History")}
      actions={
        <Button variant="outline" size="sm" disabled={host.history.length === 0} onClick={() => setConfirming(true)}>
          {_("Clear History…")}
        </Button>
      }
    >
      <SearchField size="xl" value={query} placeholder={_("Search history")} aria-label={_("Search history")} onChange={(event) => setQuery(event.target.value)} />
      {days.length === 0 && (
        <EmptyState icon={<ClockIcon />} title={query ? _("No matching pages") : _("No history yet")} />
      )}
      {days.map(({ day, entries }) => (
        <section key={day} className="flex flex-col gap-2">
          <BrowserPageHeading>{dayLabel(day)}</BrowserPageHeading>
          <BrowserPageList>
            {entries.map((entry) => (
              <BrowserPageRow
                key={entry.url}
                leading={<SiteLetter site={siteOf(entry.url)} />}
                title={titleOf(entry)}
                subtitle={siteOf(entry.url)}
                meta={time.format(entry.last)}
                onOpen={() => host.go(entry.url)}
                actions={
                  <Button variant="ghost" size="icon-sm" aria-label={_("Remove from history")} onClick={() => host.removeHistoryEntry(entry.url)}>
                    <XIcon />
                  </Button>
                }
              />
            ))}
          </BrowserPageList>
        </section>
      ))}
      {confirming && (
        <ConfirmDialog
          title={_("Clear all history?")}
          description={_("The pages you visited are forgotten. Bookmarks stay.")}
          confirmLabel={_("Clear History")}
          destructive
          onCancel={() => setConfirming(false)}
          onConfirm={() => {
            host.clearHistorySince(0);
            setConfirming(false);
          }}
        />
      )}
    </BrowserPageFrame>
  );
}
