import * as React from "react";

/** A card of rows in columns; the last column takes what is left. */
export function ColumnTable({
  title,
  head,
  rows,
  empty,
}: {
  title?: string;
  head?: readonly string[];
  rows: readonly (readonly React.ReactNode[])[];
  empty?: string;
}) {
  return (
    <section className="flex shrink-0 flex-col gap-1.5">
      {title && <span className="px-1 text-ui-body font-semibold text-ui-label">{title}</span>}
      <div className="overflow-hidden rounded-ui-box bg-ui-group">
        {rows.length === 0 ? (
          <div className="px-4 py-3 text-ui-body text-ui-label-tertiary">{empty}</div>
        ) : (
          <table className="w-full text-left text-ui-body text-ui-label select-text">
            {head && (
              <thead>
                <tr className="border-b border-ui-separator text-ui-small text-ui-label-secondary">
                  {head.map((cell) => (
                    <th key={cell} className="px-4 py-1.5 font-medium">{cell}</th>
                  ))}
                </tr>
              </thead>
            )}
            <tbody className="divide-y divide-ui-separator/70">
              {rows.map((row, i) => (
                <tr key={i}>
                  {row.map((cell, j) => (
                    <td
                      key={j}
                      className={j === row.length - 1 ? "w-full px-4 py-1.5 break-all" : "px-4 py-1.5 whitespace-nowrap tabular-nums"}
                    >
                      {cell}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </section>
  );
}
