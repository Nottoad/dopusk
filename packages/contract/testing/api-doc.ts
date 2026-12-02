export interface DocRouteEntry {
  method: string;
  path: string;
  caller: string;
}

function expandDocPaths(rawPathCell: string): string[] {
  const matches = [...rawPathCell.matchAll(/`([^`]+)`/g)].map((m) => m[1]?.trim() ?? "");
  const tokens = matches.filter((t) => t.startsWith("/"));
  if (tokens.length === 0) return [];

  const first = tokens[0] ?? "";
  const lastSlash = first.lastIndexOf("/");
  const firstParent = lastSlash > 0 ? first.slice(0, lastSlash) : "";

  return tokens.map((tok, idx) => {
    if (idx === 0) return tok;
    if (tok.startsWith("/api/") || firstParent === "") {
      return tok;
    }
    return `${firstParent}${tok}`;
  });
}

interface ColumnIndices {
  method: number;
  path: number;
  caller: number;
  dto: number;
}

function splitMarkdownRow(line: string): string[] {
  const cells: string[] = [];
  let current = "";
  let inCode = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i] ?? "";
    if (ch === "`") {
      inCode = !inCode;
      current += ch;
    } else if (ch === "|" && !inCode) {
      cells.push(current.trim());
      current = "";
    } else {
      current += ch;
    }
  }
  cells.push(current.trim());
  if (cells.length >= 2 && cells[0] === "" && cells[cells.length - 1] === "") {
    return cells.slice(1, -1);
  }
  return cells;
}

function isSeparatorRow(cells: string[]): boolean {
  return cells.length > 0 && cells.every((c) => /^:?-{2,}:?$/.test(c));
}

function resolveColumnIndices(cells: string[]): ColumnIndices | null {
  const normalized = cells.map((c) => c.toLowerCase());
  const method = normalized.indexOf("method");
  const path = normalized.indexOf("path");
  const caller = normalized.indexOf("caller");
  const dto = normalized.indexOf("dto");
  if (method === -1 || path === -1 || caller === -1 || dto === -1) {
    return null;
  }
  return { method, path, caller, dto };
}

export function parseApiMarkdownRoutes(markdown: string): DocRouteEntry[] {
  const entries: DocRouteEntry[] = [];
  let columns: ColumnIndices | null = null;

  for (const line of markdown.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed.startsWith("|")) {
      columns = null;
      continue;
    }
    const cells = splitMarkdownRow(trimmed);
    if (isSeparatorRow(cells)) continue;

    const header = resolveColumnIndices(cells);
    if (header !== null) {
      columns = header;
      continue;
    }

    if (columns === null) continue;
    const minLength = Math.max(columns.method, columns.path, columns.caller, columns.dto) + 1;
    if (cells.length < minLength) continue;

    const method = cells[columns.method] ?? "";
    const pathCell = cells[columns.path] ?? "";
    const caller = cells[columns.caller] ?? "";
    if (!/^(?:GET|POST|PUT|PATCH|DELETE|\*)$/.test(method)) continue;

    for (const path of expandDocPaths(pathCell)) {
      entries.push({ method, path, caller });
    }
  }

  if (entries.length === 0) {
    throw new Error(
      "No API routes parsed from markdown; expected table headers Method, Path, Caller, DTO",
    );
  }

  return entries;
}
