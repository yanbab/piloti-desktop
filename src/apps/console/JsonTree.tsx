import * as React from "react";
import { ObjectView, themeGitHubLight, themeOneDark } from "react-obj-view";
import "react-obj-view/dist/react-obj-view.css";

/** The entries of an object or array, one tree each: no enclosing root line. */
export function JsonTree({ data, themeMode }: { data: object; themeMode: string }) {
  const style = {
    ...(themeMode === "light" ? themeGitHubLight : themeOneDark),
    backgroundColor: "transparent",
    "--bigobjview-bg-color": "transparent",
    fontSize: "var(--ui-font-body)",
  } as React.CSSProperties;
  const entries = Object.entries(data);
  if (entries.length === 0) {
    return <code>{Array.isArray(data) ? "[]" : "{}"}</code>;
  }
  return (
    <>
      {entries.map(([key, value]) => (
        <ObjectView key={key} valueGetter={() => value} name={key} expandLevel={1} style={style} />
      ))}
    </>
  );
}
