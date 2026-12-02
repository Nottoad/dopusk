import { describe, expect, it } from "bun:test";
import { extractFaviconLinksFromHtml } from "../src/handlers/favicon";

const page = new URL("https://portal.example.com/");

describe("favicon HTML discovery", () => {
  it("ignores links hidden in comments and scripts and decodes entities once", async () => {
    const html = `<!-- <link rel="icon" href="/comment.png"> -->
      <script>"<link rel='icon' href='/script.png'>"</script >
      <link rel="icon" href="/icon.png?a=&amp;#38;">`;
    const links = await extractFaviconLinksFromHtml(html, page, page.origin);
    expect(links.map((link) => link.href)).toEqual(["https://portal.example.com/icon.png?a=&#38;"]);
  });

  it("does not form a link by removing a comment", async () => {
    const links = await extractFaviconLinksFromHtml(
      '<li<!-- comment -->nk rel="icon" href="/joined.png">',
      page,
      page.origin,
    );
    expect(links).toEqual([]);
  });

  it("handles a long unterminated comment within one second", async () => {
    const start = performance.now();
    const links = await extractFaviconLinksFromHtml("<!--".repeat(50_000), page, page.origin);
    expect(links).toEqual([]);
    expect(performance.now() - start).toBeLessThan(1000);
  });
});
