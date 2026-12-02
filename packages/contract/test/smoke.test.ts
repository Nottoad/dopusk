import { describe, expect, it } from "bun:test";
import { treaty } from "@elysiajs/eden";
import { Elysia } from "elysia";
import { z } from "zod";

const smokeApp = new Elysia()
  .get("/health", () => ({ ok: true as const }))
  .post(
    "/items",
    ({ body }) => ({
      id: 1,
      name: body.name,
    }),
    {
      body: z.object({
        name: z.string().min(1),
      }),
    },
  )
  .patch(
    "/items/:id",
    ({ params, body }) => ({
      id: params.id,
      active: body.active,
    }),
    {
      params: z.object({
        id: z.string(),
      }),
      body: z.object({
        active: z.boolean(),
      }),
    },
  );

type SmokeApp = typeof smokeApp;

describe("Elysia + Eden smoke", () => {
  it("typechecks and executes three-route Elysia -> Eden chain", async () => {
    const client = treaty<SmokeApp>(smokeApp);

    const health = await client.health.get();
    expect(health.data).toEqual({ ok: true });
    const okCheck: boolean | undefined = health.data?.ok;
    expect(okCheck).toBe(true);

    const created = await client.items.post({ name: "alpha" });
    expect(created.data).toEqual({ id: 1, name: "alpha" });
    const createdName: string | undefined = created.data?.name;
    expect(createdName).toBe("alpha");

    const updated = await client.items({ id: "42" }).patch({ active: false });
    expect(updated.data).toEqual({ id: "42", active: false });
    const updatedActive: boolean | undefined = updated.data?.active;
    expect(updatedActive).toBe(false);
  });
});
