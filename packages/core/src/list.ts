export interface ListPage<T> {
  items: T[];
  nextCursor: string | null;
}
