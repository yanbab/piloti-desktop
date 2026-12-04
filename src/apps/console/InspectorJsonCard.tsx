import * as React from "react";
import { ObjectView, themeGitHubLight, themeOneDark } from "react-obj-view";
import "react-obj-view/dist/react-obj-view.css";

export function InspectorJsonCard({
  title,
  data,
  themeMode,
  expandLevel = 1,
  count,
}: {
  title: string;
  data: unknown;
  themeMode: string;
  expandLevel?: number;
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
          <ObjectView
            valueGetter={() => data}
            name={title}
            expandLevel={expandLevel}
            style={
              {
                ...(themeMode === "light" ? themeGitHubLight : themeOneDark),
                backgroundColor: "transparent",
                "--bigobjview-bg-color": "transparent",
                fontSize: "var(--ui-font-body)",
              } as React.CSSProperties
            }
          />
        ) : (
          <pre className="font-mono text-ui-body text-ui-label-secondary select-text">
            {String(data ?? "null")}
          </pre>
        )}
      </div>
    </div>
  );
}


