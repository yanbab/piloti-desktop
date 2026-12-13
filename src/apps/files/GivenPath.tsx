import * as React from "react";

/**
 * A window started in advance shows `first`, then what it is `given`, as a
 * window opened on it would: nothing of the first one is left, history included.
 */
export function GivenPath({
  first,
  given,
  onDrawn,
  children,
}: {
  first: string | null;
  given?: Promise<string | null>;
  onDrawn: () => void;
  children: (path: string | null) => React.ReactNode;
}) {
  const [path, setPath] = React.useState(first);
  const [told, setTold] = React.useState(false);
  React.useEffect(() => {
    let gone = false;
    void given?.then((next) => {
      if (gone) return;
      if (next) setPath(next);
      setTold(true);
    });
    return () => {
      gone = true;
    };
  }, [given]);
  const drawn = React.useRef(onDrawn);
  drawn.current = onDrawn;
  React.useEffect(() => {
    if (!told) return;
    const frame = requestAnimationFrame(() => drawn.current());
    return () => cancelAnimationFrame(frame);
  }, [told]);
  return <React.Fragment key={path ?? ""}>{children(path)}</React.Fragment>;
}
