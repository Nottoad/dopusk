export interface ListQuery {
  limit: number;
  cursor?: string;
  sort?: string;
}

export interface ListPage<T> {
  items: T[];
  nextCursor: string | null;
}
