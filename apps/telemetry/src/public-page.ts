import { anonymityThreshold, readPublicSnapshot } from "./public-aggregate.ts";
import { type Locale, publicMessages } from "./public-messages.ts";

const styles = `
:root { color-scheme: light dark; --line: color-mix(in srgb, CanvasText 22%, Canvas); }
body { margin: auto; max-inline-size: 64rem; padding: 1.5rem; font: 1rem/1.5 system-ui, sans-serif; }
nav { display: flex; justify-content: space-between; gap: 1rem; padding-block-end: 1rem; border-block-end: thin solid var(--line); }
nav a:first-child { font-weight: 700; }
h1 { margin-block: 0 0.5rem; font-size: clamp(1.75rem, 5vw, 2.75rem); line-height: 1.15; }
h2 { margin-block: 0 0.75rem; font-size: 1.125rem; }
header { margin-block: 2rem; }
header p, footer p, section p { margin: 0; }
dl { margin-block: 1.25rem 0; }
dd { margin: 0; font-size: 1.5rem; font-weight: 700; }
.grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 22rem), 1fr)); gap: 1rem; align-items: start; }
section { padding: 1rem; border: thin solid var(--line); border-radius: 0.75rem; }
table { inline-size: 100%; border-collapse: collapse; }
th, td { padding-block: 0.375rem; text-align: start; border-block-end: thin solid var(--line); }
tbody th { font-weight: 400; }
tr > :last-child { padding-inline-start: 1rem; text-align: end; font-variant-numeric: tabular-nums; }
tbody tr:last-child > * { border-block-end: 0; }
footer { margin-block: 1.5rem; max-inline-size: 72ch; }
`;

function escapeHtml(text: string): string {
  return text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

export async function publicPage(db: D1Database, locale: Locale): Promise<Response> {
  const rows = await readPublicSnapshot(db).catch(() => null);
  const copy = publicMessages[locale];
  const numbers = new Intl.NumberFormat(locale);
  const minimum = numbers.format(anonymityThreshold);
  const date = new Intl.DateTimeFormat(locale, { dateStyle: "long", timeZone: "UTC" });
  const countryNames = new Intl.DisplayNames(locale, { type: "region", fallback: "none" });
  const total = rows?.find((row) => row.metric === "installations");
  const period = total
    ? `${date.formatRange(new Date(total.starts), new Date(total.day))} · ${copy.utc}`
    : rows
      ? copy.noSummary
      : copy.unavailable;
  const summary = total
    ? `<dl><dt>${copy.reporting}</dt><dd>${
        total.installations > 0 && total.installations < anonymityThreshold
          ? copy.belowThreshold(minimum)
          : numbers.format(total.installations)
      }</dd></dl>`
    : "";
  const sections =
    rows && total && total.installations >= anonymityThreshold
      ? (["version", "deployment", "country", "connector"] as const)
          .map((metric) => {
            const section = copy.sections[metric];
            const items = rows
              .filter((row) => row.metric === metric)
              .map(({ value, installations }) => {
                let label = value;
                if (value === "other") label = copy.other;
                else if (value === "unknown") label = copy.unknown;
                else if (metric === "country" && /^[A-Z]{2}$/.test(value)) {
                  label = countryNames.of(value) ?? value;
                } else if (Object.hasOwn(copy.productNames, value)) {
                  label = copy.productNames[value] ?? value;
                }
                const count =
                  installations < anonymityThreshold
                    ? copy.withheld
                    : numbers.format(installations);
                return `<tr><th scope="row">${escapeHtml(label)}</th><td>${count}</td></tr>`;
              });
            return `<section aria-labelledby="${metric}">
              <h2 id="${metric}">${section.heading}</h2>
              ${
                items.length > 0
                  ? `<table>
                    <thead><tr><th scope="col">${section.label}</th><th scope="col">${copy.count}</th></tr></thead>
                    <tbody>${items.join("")}</tbody>
                  </table>`
                  : `<p>${copy.noGroups}</p>`
              }
            </section>`;
          })
          .join("")
      : "";
  const alternate = locale === "en" ? { lang: "ru", path: "/ru/" } : { lang: "en", path: "/" };
  const site = locale === "en" ? "https://dopusk.dev/" : "https://dopusk.dev/ru/";
  const styleHash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(styles));
  const styleSource = btoa(String.fromCharCode(...new Uint8Array(styleHash)));

  const html = `<!doctype html>
<html lang="${locale}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${copy.title} · ${copy.brand}</title>
  <style>${styles}</style>
</head>
<body>
  <nav><a href="${site}">${copy.brand}</a><a href="${alternate.path}" lang="${alternate.lang}" hreflang="${alternate.lang}">${copy.language}</a></nav>
  <main>
    <header>
      <h1>${copy.title}</h1>
      <p>${escapeHtml(period)}</p>
      ${summary}
    </header>
    ${sections ? `<div class="grid">${sections}</div>` : ""}
    ${total ? `<footer><p>${copy.privacy(minimum)}</p></footer>` : ""}
  </main>
</body>
</html>`;

  return new Response(html, {
    status: rows ? 200 : 503,
    headers: {
      "Cache-Control": rows ? "public, max-age=3600" : "no-store",
      "Content-Language": locale,
      "Content-Security-Policy": `default-src 'none'; style-src 'sha256-${styleSource}'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`,
      "Content-Type": "text/html; charset=utf-8",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
