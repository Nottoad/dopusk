import { z } from "zod";
import {
  createListQuerySchema,
  createListResponseSchema,
  isoDatetimeSchema,
  optionalQueryString,
  paramUserIdSchema,
  personSummarySchema,
  userRoleSchema,
} from "../common";

export const adminUsersListQuerySchema = createListQuerySchema({
  filters: {
    q: optionalQueryString,
    role: userRoleSchema.optional(),
  },
});
export type AdminUsersListQuery = z.infer<typeof adminUsersListQuerySchema>;

export const adminUserSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  email: z.email(),
  person: personSummarySchema.optional(),
  role: userRoleSchema,
  banned: z.boolean(),
  banReason: z.string().optional(),
  lastSignInAt: isoDatetimeSchema.optional(),
});
export type AdminUser = z.infer<typeof adminUserSchema>;

export const adminUsersListResponseSchema = createListResponseSchema(adminUserSchema);
export type AdminUsersListResponse = z.infer<typeof adminUsersListResponseSchema>;

export const adminUserIdParamsSchema = z.object({
  id: paramUserIdSchema,
});

const userSessionSchema = z.object({
  id: z.string().min(1),
  createdAt: isoDatetimeSchema,
  expiresAt: isoDatetimeSchema,
  ipAddress: z.string().optional(),
  userAgent: z.string().optional(),
});
export type UserSession = z.infer<typeof userSessionSchema>;

export const mySessionsResponseSchema = z.object({
  items: z.array(userSessionSchema.extend({ current: z.boolean() })),
});
export type MySessionsResponse = z.infer<typeof mySessionsResponseSchema>;

export const userSessionsResponseSchema = z.object({
  items: z.array(userSessionSchema),
});
export type UserSessionsResponse = z.infer<typeof userSessionsResponseSchema>;

export const banUserBodySchema = z.object({
  reason: z.string().min(1),
});
export type BanUserBody = z.infer<typeof banUserBodySchema>;

export const unbanUserBodySchema = z.object({
  reason: z.string().optional(),
});
export type UnbanUserBody = z.infer<typeof unbanUserBodySchema>;

export const revokeSessionsResponseSchema = z.object({
  revoked: z.number().int().nonnegative(),
});
export type RevokeSessionsResponse = z.infer<typeof revokeSessionsResponseSchema>;
