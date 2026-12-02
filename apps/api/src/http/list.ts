import { z } from "zod";

export const DEFAULT_LIST_LIMIT = 50;
export const MAX_LIST_LIMIT = 100;

const emptyToUndefined = (value: unknown): unknown => (value === "" ? undefined : value);

export const listLimitSchema = z.preprocess(
  emptyToUndefined,
  z.coerce.number().int().min(1).max(MAX_LIST_LIMIT).default(DEFAULT_LIST_LIMIT),
);

export const listCursorSchema = z.preprocess(emptyToUndefined, z.string().min(1).optional());

export const listQuerySchema = z.object({
  limit: listLimitSchema,
  cursor: listCursorSchema,
});

export type ListQueryInput = z.infer<typeof listQuerySchema>;

export function createListQuerySchema<TFilters extends z.ZodRawShape>(options: {
  filters: TFilters;
}) {
  return z.object({
    limit: listLimitSchema,
    cursor: listCursorSchema,
    ...options.filters,
  });
}

export function createListResponseSchema<TItem extends z.ZodType>(itemSchema: TItem) {
  return z.object({
    items: z.array(itemSchema),
    nextCursor: z.string().nullable(),
  });
}
