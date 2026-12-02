import { expect, it } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { Avatar, parseSvgAttributes } from "../src/components/Art";

it("parses long malformed SVG attributes within one second", () => {
  const rawAttrs = `role="img" aria-label="x" ${"-".repeat(120_000)}!`;
  const start = performance.now();
  const props = parseSvgAttributes(rawAttrs);
  const elapsed = performance.now() - start;
  expect(props).toEqual({ role: "img", "aria-label": "x" });
  expect(elapsed).toBeLessThan(1000);
});

it("renders an avatar with a long malformed label within one second", () => {
  const start = performance.now();
  const html = renderToStaticMarkup(<Avatar seed="person" label={`x" ${"-".repeat(120_000)}!`} />);
  expect(html).toContain("<svg");
  expect(performance.now() - start).toBeLessThan(1000);
});
