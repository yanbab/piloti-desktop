import * as React from "react";
import { isTextEditableVfsFile } from "@/core/files/file-types";
import { inferMimeType } from "@/core/xdg/xdg-mimeapps";
import type { Piloti } from "@/platform/shared/piloti";
import { listArchiveEntries } from "@/platform/shared/system-commands";
import { InfoPaneSection } from "@/ui/components/ui/info-pane";
import { _ } from "@/core/util/i18n";

export interface PreviewContext {
  path: string;
  name: string;
  mime: string;
  thumbnailUrl?: string;
  piloti: Piloti;
  systemServices: boolean;
}

export interface PreviewProvider {
  id: string;
  match: (ctx: PreviewContext) => boolean;
  render: (ctx: PreviewContext) => React.ReactNode;
}

const ARCHIVE_EXT = /\.(zip|tar|gz|tgz|bz2|tbz2|xz|txz|zst|7z|rar)$/i;

function ImagePreview({ thumbnailUrl }: { thumbnailUrl?: string }) {
  if (!thumbnailUrl) return null;
  return (
    <div className="px-2.5">
      <img src={thumbnailUrl} alt="" className="max-h-40 w-full object-contain" />
    </div>
  );
}

function TextPreview({ path, piloti }: { path: string; piloti: Piloti }) {
  const [text, setText] = React.useState<string | null>(null);
  React.useEffect(() => {
    let alive = true;
    void piloti.vfs
      .readText(path)
      .then((raw) => {
        if (!alive) return;
        setText(raw ? raw.split("\n").slice(0, 14).join("\n").slice(0, 1024) : "");
      })
      .catch(() => {
        if (alive) setText(null);
      });
    return () => {
      alive = false;
    };
  }, [path, piloti]);

  if (text === null) return null;
  if (text.length === 0) {
    return (
      <p className="ui-info-preview-empty">
        {_("Empty file")}
      </p>
    );
  }
  return (
    <pre className="max-h-40 overflow-hidden whitespace-pre-wrap break-words px-2.5 text-xs">
      {text}
    </pre>
  );
}

function ArchivePreview({
  path,
  piloti,
  systemServices,
}: {
  path: string;
  piloti: Piloti;
  systemServices: boolean;
}) {
  const [entries, setEntries] = React.useState<string[] | null>(null);
  React.useEffect(() => {
    if (!systemServices) {
      setEntries(null);
      return;
    }
    let alive = true;
    void listArchiveEntries(piloti, path, 24).then((list) => {
      if (alive) setEntries(list);
    });
    return () => {
      alive = false;
    };
  }, [path, piloti, systemServices]);

  if (!entries || entries.length === 0) return null;
  return (
    <ul className="max-h-36 space-y-0.5 overflow-y-auto px-2.5 text-xs">
      {entries.map((entry) => (
        <li key={entry} className="truncate">
          {entry}
        </li>
      ))}
    </ul>
  );
}

const BUILTIN_PREVIEW_PROVIDERS: PreviewProvider[] = [
  {
    id: "image",
    match: (ctx) => Boolean(ctx.thumbnailUrl) && ctx.mime.startsWith("image/"),
    render: (ctx) => <ImagePreview thumbnailUrl={ctx.thumbnailUrl} />,
  },
  {
    id: "thumbnail",
    match: (ctx) => Boolean(ctx.thumbnailUrl),
    render: (ctx) => <ImagePreview thumbnailUrl={ctx.thumbnailUrl} />,
  },
  {
    id: "archive",
    match: (ctx) => ARCHIVE_EXT.test(ctx.name),
    render: (ctx) => (
      <ArchivePreview
        path={ctx.path}
        piloti={ctx.piloti}
        systemServices={ctx.systemServices}
      />
    ),
  },
  {
    id: "text",
    match: (ctx) => isTextEditableVfsFile(ctx.name),
    render: (ctx) => <TextPreview path={ctx.path} piloti={ctx.piloti} />,
  },
];

const customProviders: PreviewProvider[] = [];

/** Registers a custom InfoPane preview provider (checked before built-ins). */
export function registerPreviewProvider(provider: PreviewProvider): () => void {
  customProviders.unshift(provider);
  return () => {
    const idx = customProviders.indexOf(provider);
    if (idx >= 0) customProviders.splice(idx, 1);
  };
}

export function InfoPaneFilePreview({
  path,
  name,
  thumbnailUrl,
  piloti,
  systemServices,
}: {
  path: string;
  name: string;
  thumbnailUrl?: string;
  piloti: Piloti;
  systemServices: boolean;
}) {
  const ctx: PreviewContext = {
    path,
    name,
    mime: inferMimeType(name, "file"),
    thumbnailUrl,
    piloti,
    systemServices,
  };
  const provider = [...customProviders, ...BUILTIN_PREVIEW_PROVIDERS].find((p) =>
    p.match(ctx),
  );
  if (!provider) return null;
  const content = provider.render(ctx);
  if (!content) return null;
  return <InfoPaneSection title={_("Preview")}>{content}</InfoPaneSection>;
}

