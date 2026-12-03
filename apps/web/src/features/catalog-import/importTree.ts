import type { ImportGroupPreviewItem } from "@dopusk/contract";

interface ImportTreeRow {
  group: ImportGroupPreviewItem;
  depth: number;
  subgroups: number;
}

export function buildImportTree(
  groups: readonly ImportGroupPreviewItem[],
): ReadonlyMap<string, ImportTreeRow> | null {
  if (!groups.some(({ parentPath }) => parentPath !== undefined)) return null;

  const paths = new Set(groups.map(({ path }) => path));
  const childrenByParent = new Map<string | null, ImportGroupPreviewItem[]>();
  for (const group of groups) {
    const parent = group.parentPath && paths.has(group.parentPath) ? group.parentPath : null;
    const children = childrenByParent.get(parent) ?? [];
    children.push(group);
    childrenByParent.set(parent, children);
  }

  const rows = new Map<string, ImportTreeRow>();
  const visit = (group: ImportGroupPreviewItem, depth: number): number => {
    const row = { group, depth, subgroups: 0 };
    rows.set(group.path, row);
    for (const child of childrenByParent.get(group.path) ?? []) {
      row.subgroups += visit(child, depth + 1);
    }
    return row.subgroups + Number(group.path.startsWith("group:"));
  };
  for (const root of childrenByParent.get(null) ?? []) visit(root, 0);
  return rows;
}
