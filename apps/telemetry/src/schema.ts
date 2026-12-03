import { z } from "zod";

const rangeSchema = z.enum(["0", "1-10", "11-50", "51-200", "201-1000", "1001-5000", "5001+"]);

const connectorSchema = z.enum([
  "github",
  "gitlab",
  "google-workspace",
  "keycloak",
  "kubernetes",
  "postgres",
  "other",
]);

export const usageReportSchema = z.strictObject({
  schema: z.literal(1),
  installationId: z.uuidv4(),
  version: z
    .string()
    .regex(/^\d{4}\.\d{1,2}\.\d{1,3}$/)
    .nullable(),
  revision: z
    .string()
    .regex(/^[a-f0-9]{12}$/i)
    .nullable(),
  deployment: z.enum(["helm", "compose", "other"]),
  arch: z.enum(["amd64", "arm64", "other"]),
  postgresMajor: z.int().min(12).max(99),
  language: z.enum(["ru", "en"]),
  setupCompleted: z.boolean(),
  size: z.strictObject({
    people: rangeSchema,
    activePeople30d: rangeSchema,
    systems: rangeSchema,
    catalogItems: rangeSchema,
    activeGrants: rangeSchema,
    requests30d: rangeSchema,
  }),
  connectors: z.partialRecord(connectorSchema, rangeSchema),
  reconcile: z.strictObject({
    off: rangeSchema,
    observe: rangeSchema,
    enforce: rangeSchema,
  }),
  features: z.strictObject({
    emailNotify: z.boolean(),
    chatChannels: z.boolean(),
    registrationMode: z.enum(["domain", "closed", "open"]),
    approvalsMode: z.enum(["owner_or_admin", "owner_only", "owner_then_admin"]),
  }),
});
