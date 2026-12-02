export interface BulkOpenItem {
  id: number;
  revision: number;
}

export interface BulkOpenResult {
  opened: number[];
  failed: Array<{ id: number; error: unknown }>;
}

// One request per item: a stale revision on one row must not stop the others.
export async function openItemsForRequests(
  items: readonly BulkOpenItem[],
  open: (item: BulkOpenItem) => Promise<unknown>,
): Promise<BulkOpenResult> {
  const result: BulkOpenResult = { opened: [], failed: [] };
  for (const item of items) {
    try {
      await open(item);
      result.opened.push(item.id);
    } catch (error) {
      result.failed.push({ id: item.id, error });
    }
  }
  return result;
}
