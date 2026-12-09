import * as React from "react";
import { JsonTree } from "@/apps/console/JsonTree";

export function InspectorJsonCard({
  title,
  data,
  themeMode,
  count,
}: {
  title: string;
  data: unknown;
  themeMode: string;
  count?: number;
}) {
  const isObject = typeof data === "object" && data !== null;
  return (
    <div className="overflow-hidden rounded-ui-box bg-ui-group">
      <div className="flex items-center justify-between border-b border-ui-separator px-3.5 py-2">
        <span className="text-ui-body font-semibold text-ui-label">{title}</span>
        {count !== undefined && (
          <span className="rounded-full bg-black/6 px-2 py-0.5 text-ui-caption font-medium text-ui-label-secondary dark:bg-white/10">
            {count}
          </span>
        )}
      </div>
      <div className="p-3">
        {isObject ? (
          <JsonTree data={data as object} themeMode={themeMode} />
        ) : (
          <pre className="font-mono text-ui-body text-ui-label-secondary select-text">
            {String(data ?? "null")}
          </pre>
        )}
      </div>
    </div>
  );
}


