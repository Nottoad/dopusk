import { describe, expect, it } from "bun:test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { z } from "zod";
import { type ErrorEnvelope, errorEnvelopeSchema, REJECTION_REASONS } from "../src/index";

const snapshotSchema = z.object({
  components: z.object({
    schemas: z.object({
      ErrorEnvelope: z.object({
        properties: z.object({
          details: z.object({
            properties: z
              .object({ reason: z.object({ enum: z.array(z.string()) }).optional() })
              .optional(),
            additionalProperties: z.unknown(),
          }),
        }),
      }),
    }),
  }),
});

describe("published error schema", () => {
  it("lists every rejection reason in ErrorEnvelope.details.reason and still allows other details", () => {
    const raw = readFileSync(resolve(import.meta.dir, "../openapi.json"), "utf8");
    const details = snapshotSchema.parse(JSON.parse(raw)).components.schemas.ErrorEnvelope
      .properties.details;

    expect(details.properties?.reason?.enum).toEqual([...REJECTION_REASONS]);
    expect(details.additionalProperties).not.toBe(false);
  });

  it("keeps the other detail fields when it parses an error envelope", () => {
    const details: NonNullable<ErrorEnvelope["details"]> = {
      reason: "open_grant_exists",
      issues: [{ path: "items.0.entitlementId", message: "open_grant_exists" }],
      items: [{ index: 0, grantId: 5 }],
    };

    const parsed = errorEnvelopeSchema.parse({ code: "conflict", message: "Conflict", details });

    expect(parsed.details).toEqual(details);
  });
});
