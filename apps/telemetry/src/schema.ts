import { z } from "zod";

const rangeSchema = z.enum(["0", "1-10", "11-50", "51-200", "201-1000", "1001-5000", "5001+"]);

const usageConnectorSchema = z.enum([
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
  deployment: z.enum(["helm", "compose", "other"]),
  size: z.strictObject({
    people: rangeSchema,
    systems: rangeSchema,
    catalogItems: rangeSchema,
    activeGrants: rangeSchema,
  }),
  connectors: z.partialRecord(usageConnectorSchema, rangeSchema),
  reconcile: z.strictObject({
    off: rangeSchema,
    observe: rangeSchema,
    enforce: rangeSchema,
  }),
});
