import { DownloadState, type Download } from "@domicile-desktop/sdk/desktop/downloads";
import { EmptyState } from "@/ui/components/ui/empty-state";
import { Button } from "@/ui/components/ui/button";
import { DownloadIcon } from "@/ui/components/ui/symbols";
import { BrowserPageFrame, BrowserPageList, BrowserPageRow } from "@/ui/components/elements/browser-page";
import type { BrowserPagesHost } from "@/apps/browser-pages/host";
import { formatFileSize as fileSizeLabel } from "@/core/files/file-size";
import { _ } from "@/core/util/i18n";

const nameOf = (path: string): string => path.slice(path.lastIndexOf("/") + 1) || path;

function status(download: Download): string {
  if (download.state === DownloadState.Failed) return _("Failed");
  if (download.state === DownloadState.Complete) return fileSizeLabel(download.totalBytes || download.receivedBytes);
  return download.totalBytes > 0
    ? _("%s of %s", fileSizeLabel(download.receivedBytes), fileSizeLabel(download.totalBytes))
    : fileSizeLabel(download.receivedBytes);
}

export function DownloadsPage({ host }: { host: BrowserPagesHost }) {
  const list = [...host.downloads].reverse();
  return (
    <BrowserPageFrame title={_("Downloads")}>
      {list.length === 0 ? (
        <EmptyState
          icon={<DownloadIcon />}
          title={_("No downloads")}
          description={host.hasDownloads ? undefined : _("Downloads are listed on the desktop, not in the web demo.")}
        />
      ) : (
        <BrowserPageList>
          {list.map((download) => (
            <BrowserPageRow
              key={download.id}
              title={nameOf(download.path)}
              subtitle={status(download)}
              onOpen={download.state === DownloadState.Complete ? () => host.openFile(download.path) : undefined}
              actions={
                <Button variant="outline" size="sm" onClick={() => host.showInFolder(download.path)}>
                  {_("Show in Folder")}
                </Button>
              }
            />
          ))}
        </BrowserPageList>
      )}
    </BrowserPageFrame>
  );
}
