import { describe, expect, it } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { ExternalLinkIcon, HomeIcon, PinIcon } from "../src/components/Icons";
import { ResourceTile, ResourceTiles } from "../src/components/ResourceTiles";

describe("ResourceTile", () => {
  it("renders a built-in glyph, name, host, link attributes, and optional metadata", () => {
    const html = renderToStaticMarkup(
      <ResourceTile
        name="Grafana"
        host="grafana.example.com"
        href="https://grafana.example.com"
        openLabel="Open “Grafana” in a new tab"
        glyph={7}
        expiringLabel="3 d"
        expiringTitle="Expires in 3 days"
        rolesLabel="2 roles"
        pinned
        pinLabel="Unpin “Grafana”"
        pinTitle="Unpin"
        onTogglePin={() => {}}
      />,
    );

    expect(html).toContain('href="https://grafana.example.com"');
    expect(html).toContain('target="_blank"');
    expect(html).toContain('rel="noopener noreferrer"');
    expect(html).toContain('aria-label="Open “Grafana” in a new tab"');
    expect(html).toContain('class="sys"');
    expect(html).not.toContain("<img");
    expect(html).toContain("grafana.example.com");
    expect(html).toContain("lt-warn");
    expect(html).toContain("3 d");
    expect(html).toContain("2 roles");
    expect(html).toContain('aria-pressed="true"');
    expect(html).toContain('aria-label="Unpin “Grafana”"');
    expect(html).toContain("lt-pin pinned");
    expect(html).toContain("lt-ext");
  });

  it("omits pin button and metadata row when optional props are absent", () => {
    const html = renderToStaticMarkup(
      <ResourceTile
        name="Airflow"
        host="airflow.example.com"
        href="http://localhost:8080/home"
        openLabel="Open “Airflow” in a new tab"
        glyph={4}
      />,
    );

    expect(html).toContain('href="http://localhost:8080/home"');
    expect(html).not.toContain("lt-meta");
    expect(html).not.toContain("lt-pin");
    expect(html).not.toContain("<button");
  });

  it("strips unsafe or credential-bearing URLs from href", () => {
    const unsafe = [
      "javascript:alert(1)",
      "data:text/html,<script>alert(1)</script>",
      "https://user:secret@grafana.example.com",
      "ftp://files.example.com",
      "not-a-url",
    ];
    for (const href of unsafe) {
      const html = renderToStaticMarkup(
        <ResourceTile
          name="Unsafe"
          host="unsafe.example.com"
          href={href}
          openLabel="Open “Unsafe” in a new tab"
        />,
      );
      expect(html).not.toContain("href=");
      expect(html).not.toContain('target="_blank"');
    }
  });
});

describe("ResourceTiles", () => {
  it("renders skeleton tiles when loading", () => {
    const html = renderToStaticMarkup(<ResourceTiles loading skeletonCount={4} />);

    expect(html).toContain('aria-busy="true"');
    expect(html.match(/lt-sk-mark/g)?.length).toBe(4);
  });

  it("renders empty fallback when there are no visible children", () => {
    const html = renderToStaticMarkup(
      <ResourceTiles empty={<div data-empty="yes" />}>
        {null}
        {false}
      </ResourceTiles>,
    );

    expect(html).toContain('data-empty="yes"');
    expect(html).not.toContain("ltiles");
  });
});

describe("Launcher icons", () => {
  it("renders HomeIcon, ExternalLinkIcon, and both PinIcon states as decorative 16px SVGs", () => {
    const icons = [
      renderToStaticMarkup(<HomeIcon />),
      renderToStaticMarkup(<ExternalLinkIcon />),
      renderToStaticMarkup(<PinIcon />),
      renderToStaticMarkup(<PinIcon filled />),
    ];

    for (const markup of icons) {
      expect(markup).toContain('aria-hidden="true"');
      expect(markup).toContain('width="16"');
      expect(markup).toContain('height="16"');
      expect(markup).toContain('viewBox="0 0 16 16"');
    }
    expect(icons[2]).not.toContain('fill="currentColor"');
    expect(icons[3]).toContain('fill="currentColor"');
  });
});
