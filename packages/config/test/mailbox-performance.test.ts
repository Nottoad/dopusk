import { expect, it } from "bun:test";
import { parseMailbox } from "../src/schema";

it("rejects a long malformed mailbox within one second", () => {
  const start = performance.now();
  expect(parseMailbox(`name${" ".repeat(120_000)}!`)).toBeUndefined();
  expect(performance.now() - start).toBeLessThan(1000);
});
