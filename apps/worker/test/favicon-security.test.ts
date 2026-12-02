import { describe, expect, it } from "bun:test";
import { extractFaviconLinksFromHtml, fetchSystemFavicon } from "../src/handlers/favicon";

const page = new URL("https://portal.example.com/");

describe("favicon HTML discovery", () => {
  it("normalizes the fallback URL while preserving the original page path", async () => {
    const requestedUrls: string[] = [];
    const result = await fetchSystemFavicon(" https://portal.example.com/tools/// ", {
      fetch: async (input) => {
        const url = input instanceof Request ? input.url : input.toString();
        requestedUrls.push(url);
        return new Response(null, { status: 404 });
      },
    });

    expect(result.ok).toBe(false);
    expect(requestedUrls).toEqual([
      "https://portal.example.com/tools///",
      "https://portal.example.com/tools/favicon.ico",
    ]);
  });

  it("ignores links hidden in comments and scripts and decodes entities once", async () => {
    const html = `<!-- <link rel="icon" href="/comment.png"> -->
      <script>"<link rel='icon' href='/script.png'>"</script >
      <link rel="icon" href="/icon.png?a=&amp;#38;">`;
    const links = await extractFaviconLinksFromHtml(html, page, page.origin);
    expect(links.map((link) => link.href)).toEqual(["https://portal.example.com/icon.png?a=&#38;"]);
  });

  it("decodes numeric character references with leading zeros", async () => {
    const links = await extractFaviconLinksFromHtml(
      '<link rel="icon" href="/a&#00000047;b.png"><link rel="icon" href="/c&#x0000002F;d.png">',
      page,
      page.origin,
    );
    expect(links.map((link) => link.pathname)).toEqual(["/a/b.png", "/c/d.png"]);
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
