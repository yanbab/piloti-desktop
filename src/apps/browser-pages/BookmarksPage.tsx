import * as React from "react";
import { BookmarkIcon, XIcon } from "lucide-react";
import { Button } from "@/ui/components/ui/button";
import { EmptyState } from "@/ui/components/ui/empty-state";
import { FilePathDialog } from "@/ui/components/ui/file-path-dialog";
import { SearchField } from "@/ui/components/ui/search-field";
import { BrowserPageFrame, BrowserPageList, BrowserPageNote, BrowserPageRow, SiteLetter } from "@/ui/components/elements/browser-page";
import type { BrowserPagesHost } from "@/apps/browser-pages/host";
import { siteOf, titleOf } from "@/apps/browser-pages/site";
import { exportBookmarksHtml, parseBookmarksHtml } from "@/core/address/bookmarks-html";
import { usePiloti } from "@/platform/shared/piloti";
import { _ } from "@/core/util/i18n";

export function BookmarksPage({ host }: { host: BrowserPagesHost }) {
  const piloti = usePiloti();
  const [query, setQuery] = React.useState("");
  const [importing, setImporting] = React.useState(false);
  const [note, setNote] = React.useState("");
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const shown = [...host.bookmarks]
    .reverse()
    .filter((b) => words.every((word) => `${b.title} ${b.url}`.toLowerCase().includes(word)));

  const exportFile = async () => {
    const path = `${host.downloadsFolder}/bookmarks.html`;
    try {
      await piloti.vfs.write(path, exportBookmarksHtml(host.bookmarks));
      setNote(_("Saved to %s", path));
    } catch {
      setNote(_("Could not save the bookmarks file."));
    }
  };
  const importFile = async (path: string) => {
    const text = await piloti.vfs.readText(path).catch(() => null);
    const found = text ? parseBookmarksHtml(text) : [];
    host.addBookmarks(found);
    setNote(found.length ? _("%d bookmarks read.", found.length) : _("No bookmarks found in that file."));
  };

  return (
    <BrowserPageFrame
      title={_("Bookmarks")}
      actions={
        <>
          <Button variant="outline" size="sm" onClick={() => setImporting(true)}>
            {_("Import…")}
          </Button>
          <Button variant="outline" size="sm" disabled={host.bookmarks.length === 0} onClick={() => void exportFile()}>
            {_("Export")}
          </Button>
        </>
      }
    >
      <SearchField size="xl" value={query} placeholder={_("Search bookmarks")} aria-label={_("Search bookmarks")} onChange={(event) => setQuery(event.target.value)} />
      {note && <BrowserPageNote>{note}</BrowserPageNote>}
      {shown.length === 0 ? (
        <EmptyState
          icon={<BookmarkIcon />}
          title={query ? _("No matching bookmarks") : _("No bookmarks yet")}
          description={query ? undefined : _("Press Ctrl+D on a page to keep it here.")}
        />
      ) : (
        <BrowserPageList>
          {shown.map((bookmark) => (
            <BrowserPageRow
              key={bookmark.url}
              leading={<SiteLetter site={siteOf(bookmark.url)} />}
              title={titleOf(bookmark)}
              subtitle={siteOf(bookmark.url)}
              onOpen={() => host.go(bookmark.url)}
              actions={
                <Button variant="ghost" size="icon-sm" aria-label={_("Remove bookmark")} onClick={() => host.removeBookmark(bookmark.url)}>
                  <XIcon />
                </Button>
              }
            />
          ))}
        </BrowserPageList>
      )}
      {importing && (
        <FilePathDialog
          open
          onOpenChange={setImporting}
          mode="open"
          vfs={piloti.vfs}
          initialPath={`${host.downloadsFolder}/`}
          title={_("Import Bookmarks")}
          confirmLabel={_("Import")}
          filter={(name) => /\.html?$/i.test(name)}
          onConfirm={(path) => void importFile(path)}
        />
      )}
    </BrowserPageFrame>
  );
}
