import { z } from "zod";
import {
  createListQuerySchema,
  isoDatetimeSchema,
  optionalQueryString,
  ownerPersonSchema,
  reconcileModeSchema,
  systemMarkSchema,
} from "../common";

export const adminSystemSummarySchema = z.object({
  code: z.string().min(1),
  name: z.string().min(1),
  type: z.string().min(1),
  connection: z.record(z.string(), z.unknown()),
  reconcileCeiling: reconcileModeSchema,
  effectiveCeiling: reconcileModeSchema,
  snapshotAt: isoDatetimeSchema.nullable(),
  snapshotMissing: z.boolean(),
  lastCheck: z
    .object({
      ok: z.boolean(),
      checkedAt: isoDatetimeSchema,
      message: z.string().optional(),
    })
    .optional(),
  mark: systemMarkSchema,
  iconAt: isoDatetimeSchema.optional(),
  owners: z.array(ownerPersonSchema).optional(),
});
export type AdminSystemSummary = z.infer<typeof adminSystemSummarySchema>;

export const adminSystemsListResponseSchema = z.object({
  items: z.array(adminSystemSummarySchema),
});
export type AdminSystemsListResponse = z.infer<typeof adminSystemsListResponseSchema>;

export const systemObjectsQuerySchema = createListQuerySchema({
  filters: {
    kind: z.enum(["group", "role", "account"]).optional(),
    q: optionalQueryString,
  },
});
export type SystemObjectsQuery = z.infer<typeof systemObjectsQuerySchema>;

export const snapshotObjectSchema = z.object({
  externalId: z.string().min(1),
  kind: z.enum(["group", "role", "account"]),
  name: z.string().optional(),
  parentExternalId: z.string().optional(),
  attrs: z.record(z.string(), z.unknown()),
  forbidden: z.boolean().optional(),
  seenAt: isoDatetimeSchema,
});
export type SnapshotObject = z.infer<typeof snapshotObjectSchema>;

export const systemObjectsResponseSchema = z.object({
  items: z.array(snapshotObjectSchema),
  nextCursor: z.string().nullable(),
  snapshotAt: isoDatetimeSchema.nullable(),
  snapshotMissing: z.boolean(),
});
export type SystemObjectsResponse = z.infer<typeof systemObjectsResponseSchema>;
