import { z } from "zod";
import {
  connectorErrorReasonSchema,
  isoDatetimeSchema,
  localeSchema,
  outboxOperationSchema,
  outboxStatusSchema,
  paramIdSchema,
  personSummarySchema,
  positiveIdSchema,
  userRoleSchema,
} from "../common";

export const meResponseSchema = z.object({
  email: z.email(),
  person: personSummarySchema,
  role: userRoleSchema,
  locale: localeSchema,
  owns: z.array(positiveIdSchema),
  adminCount: z.number().int().nonnegative().optional(),
});
export type MeResponse = z.infer<typeof meResponseSchema>;

export const updateMeBodySchema = z.object({
  locale: localeSchema,
});
export type UpdateMeBody = z.infer<typeof updateMeBodySchema>;

export const taskParamsSchema = z.object({
  id: paramIdSchema,
});

export const taskResponseSchema = z.object({
  id: positiveIdSchema,
  operation: outboxOperationSchema,
  status: outboxStatusSchema,
  attempts: z.number().int().nonnegative(),
  result: z.record(z.string(), z.unknown()).optional(),
  error: connectorErrorReasonSchema.optional(),
  createdAt: isoDatetimeSchema,
  finishedAt: isoDatetimeSchema.optional(),
});
export type TaskResponse = z.infer<typeof taskResponseSchema>;
