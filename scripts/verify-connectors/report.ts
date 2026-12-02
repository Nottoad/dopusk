export type Status = "PASS" | "FAIL" | "SKIPPED";

export interface Row {
  readonly system: string;
  readonly check: string;
  readonly status: "PLAN" | Status;
  readonly detail: string;
}

export function renderReport(lines: readonly string[], rows: readonly Row[]): string[] {
  const header = ["SYSTEM", "CHECK", "RESULT", "DETAIL"];
  const cells = [header, ...rows.map((row) => [row.system, row.check, row.status, row.detail])];
  const widths = header.map((_, column) =>
    Math.max(...cells.map((row) => row[column]?.length ?? 0)),
  );
  const line = (row: string[]): string =>
    row
      .map((cell, column) => (column === row.length - 1 ? cell : cell.padEnd(widths[column] ?? 0)))
      .join("  ")
      .trimEnd();

  return [
    ...lines,
    "",
    line(header),
    widths.map((width) => "-".repeat(width)).join("  "),
    ...cells.slice(1).map(line),
  ];
}
