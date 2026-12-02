import { type IconName, iconFragment } from "./icons.ts";
import type { ArchLabels } from "./messages/types.ts";

function esc(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function nodeIcon(name: IconName, x: number, y: number, accent = false): string {
  const bg = accent ? "var(--accsoft)" : "var(--sunken)";
  const fg = accent ? "var(--acctext)" : "var(--ink)";
  return [
    `<rect x="${x}" y="${y}" width="28" height="28" rx="6" fill="${bg}"/>`,
    `<g transform="translate(${x + 6} ${y + 6})" color="${fg}">${iconFragment(name)}</g>`,
  ].join("");
}

function arrowHead(x: number, y: number, dir: "right" | "left" | "down" | "up"): string {
  switch (dir) {
    case "right":
      return `<path d="M${x - 6} ${y - 4.5}L${x} ${y}L${x - 6} ${y + 4.5}" fill="none" stroke="var(--field)" stroke-width="1.8" stroke-linecap="square" stroke-linejoin="miter"/>`;
    case "left":
      return `<path d="M${x + 6} ${y - 4.5}L${x} ${y}L${x + 6} ${y + 4.5}" fill="none" stroke="var(--field)" stroke-width="1.8" stroke-linecap="square" stroke-linejoin="miter"/>`;
    case "down":
      return `<path d="M${x - 4.5} ${y - 6}L${x} ${y}L${x + 4.5} ${y - 6}" fill="none" stroke="var(--field)" stroke-width="1.8" stroke-linecap="square" stroke-linejoin="miter"/>`;
    case "up":
      return `<path d="M${x - 4.5} ${y + 6}L${x} ${y}L${x + 4.5} ${y + 6}" fill="none" stroke="var(--field)" stroke-width="1.8" stroke-linecap="square" stroke-linejoin="miter"/>`;
  }
}

function protoPill(cx: number, cy: number, text: string): string {
  const w = Math.max(40, text.length * 7.4 + 14);
  const x = Math.round(cx - w / 2);
  const y = Math.round(cy - 10);
  return [
    `<rect x="${x}" y="${y}" width="${Math.round(w)}" height="20" rx="4" fill="var(--sunken)" stroke="var(--line)" stroke-width="1"/>`,
    `<text class="site-arch-proto" x="${cx}" y="${cy + 4}" text-anchor="middle">${esc(text)}</text>`,
  ].join("");
}

function renderDesktop(l: ArchLabels): string {
  const parts: string[] = [];

  // Subtle container zone around PostgreSQL + api + worker (inside your network)
  parts.push(
    '<rect x="192" y="10" width="604" height="136" rx="14" fill="none" stroke="var(--line)" stroke-width="1.2" stroke-dasharray="4 4"/>',
  );

  // Connectors & arrows (drawn behind nodes)
  // Browser -> api (HTTPS)
  parts.push('<path d="M148 78H200" stroke="var(--field)" stroke-width="1.8"/>');
  parts.push(arrowHead(202, 78, "right"));
  parts.push(protoPill(175, 56, l.https));

  // api -> PostgreSQL (SQL)
  parts.push('<path d="M352 78H400" stroke="var(--field)" stroke-width="1.8"/>');
  parts.push(arrowHead(402, 78, "right"));
  parts.push(protoPill(378, 56, l.sql));

  // worker -> PostgreSQL (SQL)
  parts.push('<path d="M628 78H580" stroke="var(--field)" stroke-width="1.8"/>');
  parts.push(arrowHead(578, 78, "left"));
  parts.push(protoPill(602, 56, l.sql));

  // api -> IdP (OIDC)
  parts.push('<path d="M278 122V184" stroke="var(--field)" stroke-width="1.8"/>');
  parts.push(arrowHead(278, 186, "down"));
  parts.push(protoPill(278, 155, l.oidc));

  // worker -> external systems + notifications
  parts.push(
    '<path d="M784 78H828M808 78V226H828" fill="none" stroke="var(--field)" stroke-width="1.8" stroke-linejoin="miter"/>',
  );
  parts.push(arrowHead(830, 78, "right"));
  parts.push(arrowHead(830, 226, "right"));

  // Node 1: Browser
  parts.push(
    '<rect x="12" y="34" width="136" height="88" rx="12" fill="var(--card)" stroke="var(--line)" stroke-width="1.2"/>',
  );
  parts.push(nodeIcon("browser", 24, 46));
  parts.push(`<text class="site-arch-title" x="24" y="94">${esc(l.browser)}</text>`);
  parts.push(`<text class="site-arch-sub" x="24" y="111">${esc(l.browserSub)}</text>`);

  // Node 2: dopusk api
  parts.push(
    '<rect x="204" y="34" width="148" height="88" rx="12" fill="var(--card)" stroke="var(--line)" stroke-width="1.2"/>',
  );
  parts.push(nodeIcon("server", 216, 46));
  parts.push(`<text class="site-arch-mono" x="216" y="94">${esc(l.api)}</text>`);
  parts.push(`<text class="site-arch-sub" x="216" y="111">${esc(l.apiSub)}</text>`);

  // Node 3: IdP (sign-in only)
  parts.push(
    '<rect x="204" y="188" width="148" height="76" rx="12" fill="var(--card)" stroke="var(--line)" stroke-width="1.2"/>',
  );
  parts.push(nodeIcon("key", 216, 200));
  parts.push(`<text class="site-arch-title" x="252" y="219">${esc(l.idp)}</text>`);
  parts.push(`<text class="site-arch-sub" x="216" y="248">${esc(l.idpSub)}</text>`);

  // Node 4: PostgreSQL (central source of truth)
  parts.push(
    '<rect x="404" y="24" width="172" height="108" rx="12" fill="var(--card)" stroke="var(--ink)" stroke-width="1.5"/>',
  );
  parts.push(nodeIcon("database", 418, 36));
  parts.push(`<text class="site-arch-title" x="454" y="55">${esc(l.db)}</text>`);
  parts.push(`<text class="site-arch-sub" x="418" y="88">${esc(l.dbSub)}</text>`);
  parts.push(`<text class="site-arch-muted" x="418" y="108">${esc(l.dbNote)}</text>`);

  // Node 5: dopusk worker
  parts.push(
    '<rect x="628" y="34" width="156" height="88" rx="12" fill="var(--card)" stroke="var(--line)" stroke-width="1.2"/>',
  );
  parts.push(nodeIcon("settings", 640, 46, true));
  parts.push(`<text class="site-arch-mono" x="640" y="94">${esc(l.worker)}</text>`);
  parts.push(`<text class="site-arch-accent" x="640" y="111">${esc(l.workerSub)}</text>`);

  // Node 6: Target systems via connectors
  parts.push(
    '<rect x="832" y="24" width="196" height="108" rx="12" fill="var(--card)" stroke="var(--line)" stroke-width="1.2"/>',
  );
  parts.push(nodeIcon("plug", 846, 36));
  parts.push(`<text class="site-arch-title" x="882" y="55">${esc(l.systems)}</text>`);
  parts.push(`<text class="site-arch-sub" x="846" y="88">${esc(l.systemsSub)}</text>`);
  parts.push(`<text class="site-arch-muted" x="846" y="108">${esc(l.systemsExamples)}</text>`);

  // Node 7: Notifications
  parts.push(
    '<rect x="832" y="188" width="196" height="76" rx="12" fill="var(--card)" stroke="var(--line)" stroke-width="1.2"/>',
  );
  parts.push(nodeIcon("inbox", 846, 200));
  parts.push(`<text class="site-arch-title" x="882" y="219">${esc(l.notify)}</text>`);
  parts.push(`<text class="site-arch-sub" x="846" y="248">${esc(l.notifySub)}</text>`);

  return `<svg class="site-arch-svg desktop" role="img" aria-label="${esc(l.ariaLabel)}" width="1040" height="278" viewBox="0 0 1040 278" fill="none">${parts.join("")}</svg>`;
}

function renderMobile(l: ArchLabels): string {
  const parts: string[] = [];

  // Browser -> api
  parts.push('<path d="M90 68V104" stroke="var(--field)" stroke-width="1.8"/>');
  parts.push(arrowHead(90, 106, "down"));
  parts.push(protoPill(128, 87, l.https));

  // api -> IdP
  parts.push('<path d="M170 148H214" stroke="var(--field)" stroke-width="1.8"/>');
  parts.push(arrowHead(216, 148, "right"));
  parts.push(protoPill(194, 126, l.oidc));

  // api -> PostgreSQL
  parts.push('<path d="M90 176V210" stroke="var(--field)" stroke-width="1.8"/>');
  parts.push(arrowHead(90, 212, "down"));
  parts.push(protoPill(124, 194, l.sql));

  // worker -> PostgreSQL (upward)
  parts.push('<path d="M170 326V292" stroke="var(--field)" stroke-width="1.8"/>');
  parts.push(arrowHead(170, 290, "up"));
  parts.push(protoPill(204, 309, l.sql));

  // worker -> systems & notifications (shared left distribution bus)
  parts.push(
    '<path d="M36 396V552H56M36 472H56" fill="none" stroke="var(--field)" stroke-width="1.8" stroke-linejoin="miter"/>',
  );
  parts.push(arrowHead(58, 472, "right"));
  parts.push(arrowHead(58, 552, "right"));

  // Node 1: Browser
  parts.push(
    '<rect x="12" y="10" width="316" height="58" rx="12" fill="var(--card)" stroke="var(--line)" stroke-width="1.2"/>',
  );
  parts.push(nodeIcon("browser", 24, 25));
  parts.push(`<text class="site-arch-title" x="62" y="37">${esc(l.browser)}</text>`);
  parts.push(`<text class="site-arch-sub" x="62" y="54">${esc(l.browserSub)}</text>`);

  // Node 2: dopusk api
  parts.push(
    '<rect x="12" y="108" width="158" height="68" rx="12" fill="var(--card)" stroke="var(--line)" stroke-width="1.2"/>',
  );
  parts.push(nodeIcon("server", 24, 120));
  parts.push(`<text class="site-arch-mono" x="58" y="139">${esc(l.api)}</text>`);
  parts.push(`<text class="site-arch-sub" x="24" y="164">${esc(l.apiSub)}</text>`);

  // Node 3: IdP
  parts.push(
    '<rect x="218" y="108" width="110" height="68" rx="12" fill="var(--card)" stroke="var(--line)" stroke-width="1.2"/>',
  );
  parts.push(nodeIcon("key", 228, 118));
  parts.push(`<text class="site-arch-title" x="262" y="137">${esc(l.idp)}</text>`);
  parts.push(`<text class="site-arch-sub" x="228" y="164">${esc(l.idpSub)}</text>`);

  // Node 4: PostgreSQL
  parts.push(
    '<rect x="12" y="214" width="316" height="74" rx="12" fill="var(--card)" stroke="var(--ink)" stroke-width="1.5"/>',
  );
  parts.push(nodeIcon("database", 24, 228));
  parts.push(`<text class="site-arch-title" x="62" y="243">${esc(l.db)}</text>`);
  parts.push(`<text class="site-arch-sub" x="62" y="261">${esc(l.dbSub)}</text>`);
  parts.push(`<text class="site-arch-muted" x="62" y="277">${esc(l.dbNote)}</text>`);

  // Node 5: dopusk worker
  parts.push(
    '<rect x="12" y="328" width="316" height="68" rx="12" fill="var(--card)" stroke="var(--line)" stroke-width="1.2"/>',
  );
  parts.push(nodeIcon("settings", 24, 348, true));
  parts.push(`<text class="site-arch-mono" x="62" y="360">${esc(l.worker)}</text>`);
  parts.push(`<text class="site-arch-accent" x="62" y="378">${esc(l.workerSub)}</text>`);

  // Node 6: Target systems via connectors
  parts.push(
    '<rect x="60" y="432" width="268" height="80" rx="12" fill="var(--card)" stroke="var(--line)" stroke-width="1.2"/>',
  );
  parts.push(nodeIcon("plug", 72, 446));
  parts.push(`<text class="site-arch-title" x="108" y="462">${esc(l.systems)}</text>`);
  parts.push(`<text class="site-arch-sub" x="108" y="481">${esc(l.systemsSub)}</text>`);
  parts.push(`<text class="site-arch-muted" x="108" y="499">${esc(l.systemsExamples)}</text>`);

  // Node 7: Notifications
  parts.push(
    '<rect x="60" y="524" width="268" height="58" rx="12" fill="var(--card)" stroke="var(--line)" stroke-width="1.2"/>',
  );
  parts.push(nodeIcon("inbox", 72, 539));
  parts.push(`<text class="site-arch-title" x="108" y="551">${esc(l.notify)}</text>`);
  parts.push(`<text class="site-arch-sub" x="108" y="568">${esc(l.notifySub)}</text>`);

  return `<svg class="site-arch-svg mobile" aria-hidden="true" width="340" height="594" viewBox="0 0 340 594" fill="none">${parts.join("")}</svg>`;
}

export function renderArchDiagram(labels: ArchLabels): string {
  return `<div class="site-arch-frame">${renderDesktop(labels)}${renderMobile(labels)}</div>`;
}
