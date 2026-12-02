import { expect, it } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { Avatar } from "../src/components/Art";

it("renders an avatar with a long malformed label within one second", () => {
  const start = performance.now();
  const html = renderToStaticMarkup(<Avatar seed="person" label={`x" ${"-".repeat(120_000)}!`} />);
  expect(html).toContain("<svg");
  expect(performance.now() - start).toBeLessThan(1000);
});
