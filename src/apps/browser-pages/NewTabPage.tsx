import * as React from "react";
import { BrowserPageFrame, BrowserPageHeading, BrowserPageSearch, BrowserPageTile } from "@/ui/components/elements/browser-page";
import type { BrowserPagesHost } from "@/apps/browser-pages/host";
import { siteOf, titleOf } from "@/apps/browser-pages/site";
import { _ } from "@/core/util/i18n";

const MOST_VISITED = 8;
const BOOKMARKS = 12;

export function NewTabPage({ host }: { host: BrowserPagesHost }) {
  const [text, setText] = React.useState("");
  const input = React.useRef<HTMLInputElement>(null);
  React.useEffect(() => input.current?.focus(), []);
  const visited = React.useMemo(
    () => [...host.history].sort((a, b) => b.visits - a.visits || b.last - a.last).slice(0, MOST_VISITED),
    [host.history],
  );
  const bookmarks = host.bookmarks.slice(-BOOKMARKS).reverse();
  return (
    <BrowserPageFrame wide>
      <div className="pt-10 pb-2">
        <BrowserPageSearch
          ref={input}
          value={text}
          placeholder={_("Search the web or type an address")}
          aria-label={_("Search the web or type an address")}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && text.trim()) host.go(text);
          }}
        />
      </div>
      {visited.length > 0 && (
        <section className="flex flex-col gap-2">
          <BrowserPageHeading>{_("Most visited")}</BrowserPageHeading>
          <div className="flex flex-wrap gap-2">
            {visited.map((entry) => (
              <BrowserPageTile key={entry.url} title={titleOf(entry)} site={siteOf(entry.url)} onOpen={() => host.go(entry.url)} />
            ))}
          </div>
        </section>
      )}
      {bookmarks.length > 0 && (
        <section className="flex flex-col gap-2">
          <BrowserPageHeading>{_("Bookmarks")}</BrowserPageHeading>
          <div className="flex flex-wrap gap-2">
            {bookmarks.map((entry) => (
              <BrowserPageTile key={entry.url} title={titleOf(entry)} site={siteOf(entry.url)} onOpen={() => host.go(entry.url)} />
            ))}
          </div>
        </section>
      )}
    </BrowserPageFrame>
  );
}
