/**
 * dopusk-art — dopusk graphics generator: state illustrations, avatars, system marks.
 * Deterministic: the same name or seed always produces the same SVG. Zero dependencies.
 */

export type Theme = "light" | "dark" | "vars";
export type Dir = "A" | "B";
export type StateName =
  | "empty"
  | "search"
  | "failed"
  | "forbidden"
  | "notfound"
  | "stale"
  | "expired"
  | "done"
  | "waiting"
  | "clear";
export type AvatarKind = "person" | "service" | "external";
export type AvatarSize = 24 | 32 | 40 | 56;

export const STATE_NAMES: StateName[] = [
  "empty",
  "search",
  "failed",
  "forbidden",
  "notfound",
  "stale",
  "expired",
  "done",
  "waiting",
  "clear",
];

interface Ink {
  ink: string;
  disc: string;
  tint: string;
  accent: string;
  card: string;
  line: string;
  field: string;
  ink2: string;
}

const INK: Record<Theme, Ink> = {
  light: {
    ink: "#111113",
    disc: "#ECE8DF",
    tint: "#D9D2C5",
    accent: "#AE5434",
    card: "#FBF9F4",
    line: "#E2DDD3",
    field: "#8A857C",
    ink2: "#2F2D2A",
  },
  dark: {
    ink: "#F0EDE8",
    disc: "#323130",
    tint: "#55514D",
    accent: "#EB9572",
    card: "#292827",
    line: "#45423F",
    field: "#8C8780",
    ink2: "#D8D3CC",
  },
  vars: {
    ink: "var(--ink)",
    disc: "var(--sunken)",
    tint: "var(--art-tint)",
    accent: "var(--accent)",
    card: "var(--card)",
    line: "var(--line)",
    field: "var(--field)",
    ink2: "var(--ink2)",
  },
};

export const AVATAR_PALETTE: {
  name: string;
  light: [string, string, string];
  dark: [string, string, string];
}[] = [
  {
    name: "sand",
    light: ["#E4D9C8", "#D1C2AB", "#463518"],
    dark: ["#42392B", "#5A4E39", "#ECE0CC"],
  },
  {
    name: "olive",
    light: ["#D7DECC", "#BFC9B0", "#323C1F"],
    dark: ["#373D2E", "#4B533E", "#DDE5D0"],
  },
  {
    name: "teal",
    light: ["#C8E1DE", "#ABCCC9", "#11403E"],
    dark: ["#2B3F3D", "#385654", "#CCE8E6"],
  },
  {
    name: "blue",
    light: ["#CEDDEC", "#B3C6DB", "#233A51"],
    dark: ["#303C48", "#415263", "#D3E3F5"],
  },
  {
    name: "plum",
    light: ["#E0D6E8", "#CBBED6", "#40314B"],
    dark: ["#3F3745", "#564A5F", "#E7DCF1"],
  },
  {
    name: "rose",
    light: ["#EBD4D8", "#DABBC1", "#4E2D34"],
    dark: ["#473539", "#61484D", "#F4DADE"],
  },
];

export const ART_CSS: string = (() => {
  const side = (t: "light" | "dark") =>
    `--art-tint:${INK[t].tint};` +
    AVATAR_PALETTE.map(
      (p, i) => `--av${i}-bg:${p[t][0]};--av${i}-pt:${p[t][1]};--av${i}-fg:${p[t][2]}`,
    ).join(";");
  return `.dk{${side("light")}}\n.dk.dark{${side("dark")}}`;
})();

/** FNV-1a, 32-bit. */
export function hash(seed: string, salt = ""): number {
  let h = 0x811c9dc5;
  const s = salt + seed;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
}

const n = (v: number) => String(Math.round(v * 100) / 100);
const rect = (x: number, y: number, w: number, h: number, fill: string, extra = "") =>
  `<rect x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(h)}" fill="${fill}"${extra}></rect>`;
const ring = (cx: number, cy: number, r: number, sw: number, stroke: string) =>
  `<circle cx="${n(cx)}" cy="${n(cy)}" r="${n(r)}" fill="none" stroke="${stroke}" stroke-width="${n(sw)}"></circle>`;
const disc = (cx: number, cy: number, r: number, fill: string) =>
  `<circle cx="${n(cx)}" cy="${n(cy)}" r="${n(r)}" fill="${fill}"></circle>`;
const path = (d: string, stroke: string, sw: number, fill = "none") =>
  `<path d="${d}" fill="${fill}" stroke="${stroke}" stroke-width="${n(sw)}" stroke-linecap="butt" stroke-linejoin="miter"></path>`;
const shape = (d: string, fill: string) => `<path d="${d}" fill="${fill}"></path>`;

/** Escapes a value for a double-quoted attribute. */
const escAttr = (s: string) =>
  s
    .replaceAll("&", "&amp;")
    .replaceAll('"', "&quot;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");

function svg(w: number, h: number, vb: string, body: string, label?: string): string {
  const a11y = label ? `role="img" aria-label="${escAttr(label)}"` : 'aria-hidden="true"';
  return `<svg ${a11y} width="${w}" height="${h}" viewBox="${vb}" fill="none" style="flex: none; display: block">${body}</svg>`;
}

function bits(x: number, y: number, c: string, k = 1, vertical = false): string {
  return vertical
    ? rect(x, y, 4 * k, 8.5 * k, c) + rect(x + 7 * k, y, 4 * k, 6.5 * k, c)
    : rect(x, y, 8.5 * k, 4 * k, c) + rect(x, y + 7 * k, 6.5 * k, 4 * k, c);
}

function artA(name: StateName, c: Ink, sw: number): string {
  const L = (d: string) => path(d, c.ink, sw);
  const under = (cx: number, cy: number) => disc(cx, cy, 40, c.disc);
  switch (name) {
    case "empty":
      return (
        under(92, 50) +
        ring(91, 53, 7, 4, c.tint) +
        rect(89, 60, 4, 24, c.tint) +
        bits(93, 70, c.accent, 0.8) +
        L("M52 18H124V30H52Z") +
        L("M66 30V42H72V38") +
        L("M88 30V42H94V38") +
        L("M110 30V42H116V38")
      );
    case "search":
      return (
        under(84, 46) +
        rect(46, 32, 70, 6, c.tint) +
        rect(46, 50, 52, 6, c.tint) +
        ring(84, 44, 18, sw, c.ink) +
        path("M97.4 57.4L113 73", c.ink, 5) +
        rect(80, 42, 8.5, 4, c.accent)
      );
    case "failed":
      return (
        under(90, 48) +
        ring(58, 48, 13, sw, c.ink) +
        ring(58, 48, 5, sw, c.ink) +
        L("M70.4 44H98L93 48L98 52H70.4") +
        L("M110 50L105 54L110 58H134V50Z") +
        bits(116, 59, c.accent, 1, true)
      );
    case "forbidden":
      return (
        under(88, 50) +
        L("M76 46V35A12 12 0 0 1 100 35V46") +
        path("M66 46H110V78H66Z", c.ink, sw, c.disc) +
        rect(83.75, 55, 8.5, 4, c.accent) +
        rect(83.75, 62, 6.5, 4, c.accent)
      );
    case "notfound":
      return (
        under(90, 46) +
        shape("M66 18L92 26V88L66 80Z", c.tint) +
        L("M52 80H126") +
        L("M66 80V18H112V80") +
        rect(84, 50, 4, 8.5, c.accent)
      );
    case "stale":
      return (
        under(86, 48) +
        rect(64, 30, 28, 4, c.tint) +
        rect(64, 40, 28, 4, c.tint) +
        rect(64, 50, 16, 4, c.tint) +
        L("M54 18H102V74H54Z") +
        `<circle cx="106" cy="66" r="15" fill="${c.disc}" stroke="${c.ink}" stroke-width="${n(sw)}"></circle>` +
        L("M106 56V67") +
        rect(106, 64, 8.5, 4, c.accent)
      );
    case "expired":
      return (
        under(88, 48) +
        shape("M78 74H98L88 60Z", c.tint) +
        L("M70 18H106") +
        L("M70 78H106") +
        L("M76 18V28L88 48L76 68V78") +
        L("M100 18V28L88 48L100 68V78") +
        rect(86, 54, 4, 6.5, c.accent)
      );
    case "done":
      return (
        under(86, 48) +
        ring(64, 48, 15, sw, c.ink) +
        L("M56.5 48L62 53.5L72 42.5") +
        L("M78.5 44H126V52H78.5") +
        bits(106, 53, c.accent, 1, true)
      );
    case "waiting":
      return (
        under(94, 48) +
        ring(60, 48, 14, sw, c.ink) +
        L("M53 48L58.5 53.5L68 43") +
        L("M74 48H98") +
        ring(112, 48, 14, sw, c.ink) +
        rect(107.75, 46, 8.5, 4, c.accent)
      );
    case "clear":
      return (
        under(88, 48) +
        rect(52, 34, 20, 4, c.tint) +
        rect(52, 44, 20, 4, c.tint) +
        rect(52, 54, 12, 4, c.tint) +
        rect(104, 34, 20, 4, c.tint) +
        rect(104, 44, 20, 4, c.tint) +
        rect(104, 54, 12, 4, c.tint) +
        L("M44 22H80V74H44Z") +
        L("M96 22H132V74H96Z") +
        rect(83.75, 42.5, 8.5, 4, c.accent) +
        rect(83.75, 49.5, 8.5, 4, c.accent)
      );
  }
}

function artB(name: StateName, c: Ink): string {
  const R = (cx: number, cy: number, r: number, col = c.ink) => ring(cx, cy, r, 4, col);
  const sign = (dx: number, dy: number, body: string, bit: string) =>
    R(13 + dx, 20 + dy, 6.5, body) +
    rect(17.5 + dx, 3 + dy, 4, 25, body) +
    bits(19 + dx, 3 + dy, bit);
  switch (name) {
    case "empty":
      return sign(28, 8, c.tint, c.accent);
    case "search":
      return (
        R(38, 21, 10.5) +
        `<g transform="rotate(45 38 21)">${rect(50.5, 19, 13.5, 4, c.ink)}</g>` +
        rect(34.75, 19, 6.5, 4, c.accent)
      );
    case "failed":
      return (
        R(39, 30, 6.5) +
        rect(43.5, 23, 4, 15.5, c.ink) +
        rect(47.5, 6, 4, 13, c.ink) +
        bits(49, 6, c.accent)
      );
    case "forbidden":
      return (
        path("M36 23V20A8 8 0 0 1 52 20V23", c.ink, 4) +
        rect(31, 23, 26, 18, c.ink) +
        rect(40.75, 30, 6.5, 4, c.accent)
      );
    case "notfound": {
      const four = (x: number) =>
        rect(x + 10, 14, 4, 20, c.ink) + rect(x, 14, 4, 12, c.ink) + rect(x, 22, 14, 4, c.ink);
      return four(16) + R(44, 24, 8) + four(58) + rect(40.75, 22, 6.5, 4, c.accent);
    }
    case "stale":
      return R(44, 24, 10.5) + rect(42, 16.5, 4, 9.5, c.ink) + rect(46, 22, 5, 4, c.accent);
    case "expired":
      return (
        rect(31.5, 7.5, 25, 4, c.ink) +
        rect(31.5, 36.5, 25, 4, c.ink) +
        path("M35.5 11.5V13.5A8.5 8.5 0 0 0 52.5 13.5V11.5", c.ink, 4) +
        path("M35.5 36.5V34.5A8.5 8.5 0 0 1 52.5 34.5V36.5", c.ink, 4) +
        rect(40.75, 31, 6.5, 4, c.accent)
      );
    case "done":
      return path("M19 25L26 32L38 20", c.ink, 4) + sign(38, 8, c.ink, c.accent);
    case "waiting":
      return (
        disc(29, 24, 12.5, c.ink) + R(59, 24, 10.5, c.tint) + rect(55.75, 22, 6.5, 4, c.accent)
      );
    case "clear":
      return (
        R(25.5, 24, 10.5) +
        R(62.5, 24, 10.5) +
        rect(39.75, 18.5, 8.5, 4, c.accent) +
        rect(39.75, 25.5, 8.5, 4, c.accent)
      );
  }
}

export interface StateArtOptions {
  dir?: Dir;
  theme?: Theme;
  size?: "l" | "s";
  label?: string;
}

export function stateArt(name: StateName, o: StateArtOptions = {}): string {
  const dir = o.dir ?? "A";
  const small = o.size === "s";
  const c = INK[o.theme ?? "vars"];
  const h = small ? 48 : 96;
  if (dir === "B") return svg(small ? 64 : 128, h, "12 0 64 48", artB(name, c), o.label);
  return svg(h, h, "40 0 96 96", artA(name, c, small ? 3 : 2), o.label);
}

export function initialsOf(seed: string, kind: AvatarKind = "person"): string {
  if (kind === "service") {
    const core = seed
      .toLowerCase()
      .replace(/^(svc|sa|bot|srv|service)[-_.]/, "")
      .replace(/[^a-zа-яё0-9]/g, "");
    return core.slice(0, 2) || "sa";
  }
  const parts = seed.split(/[\s._\-@]+/).filter(Boolean);
  const first = parts[0];
  const second = parts[1];
  const a = first?.[0] ?? "?";
  const b = second ? (second[0] ?? "") : (first?.[1] ?? "");
  return (a + b).toUpperCase();
}

function motif(i: number, col: string): string {
  switch (i) {
    case 0:
      return ring(27, 27, 11, 5, col);
    case 1:
      return rect(18, 20, 14, 4, col) + rect(21.5, 26.5, 10.5, 4, col);
    case 2:
      return rect(23, 0, 4, 32, col) + rect(27, 4, 5, 4, col) + rect(27, 11, 5, 4, col);
    default:
      return ring(16, 35, 11, 5, col);
  }
}

export interface AvatarOptions {
  size?: AvatarSize;
  theme?: Theme;
  kind?: AvatarKind;
  initials?: string;
  label?: string;
}

const AVATAR_FONT_SIZE: Record<AvatarSize, number> = {
  24: 11,
  32: 12,
  40: 15,
  56: 18,
};

export function avatar(seed: string, o: AvatarOptions = {}): string {
  const size = o.size ?? 32;
  const theme = o.theme ?? "vars";
  const kind = o.kind ?? "person";
  const c = INK[theme];
  const h = hash(seed, "av");
  const pi = h % AVATAR_PALETTE.length;
  const mi = (h >>> 8) % 4;
  const rot = ((h >>> 16) % 4) * 90;
  const p = AVATAR_PALETTE[pi] ?? AVATAR_PALETTE[0];
  let bg: string;
  let pt: string;
  let fg: string;
  if (kind === "person") {
    if (theme === "vars") {
      bg = `var(--av${pi}-bg)`;
      pt = `var(--av${pi}-pt)`;
      fg = `var(--av${pi}-fg)`;
    } else {
      const palette = p ? p[theme] : ["#E4D9C8", "#D1C2AB", "#463518"];
      bg = palette[0] ?? "#E4D9C8";
      pt = palette[1] ?? "#D1C2AB";
      fg = palette[2] ?? "#463518";
    }
  } else if (kind === "service") {
    bg = c.disc;
    pt = c.line;
    fg = c.ink2;
  } else {
    bg = c.card;
    pt = c.line;
    fg = c.ink2;
  }
  const k = 32 / size;
  const rx = (size === 24 ? 6 : 8) * k;
  const fs = AVATAR_FONT_SIZE[size] * k;
  const id = `av${h.toString(36)}${size}${kind[0] ?? "p"}${theme[0] ?? "v"}`;
  const text = o.initials ?? initialsOf(seed, kind);
  const font =
    kind === "service"
      ? "'IBM Plex Mono',ui-monospace,Menlo,monospace"
      : "'IBM Plex Sans',system-ui,sans-serif";
  const body =
    `<clipPath id="${id}"><rect width="32" height="32" rx="${n(rx)}"></rect></clipPath>` +
    `<g clip-path="url(#${id})">${rect(0, 0, 32, 32, bg)}<g transform="rotate(${rot} 16 16)">${motif(mi, pt)}</g></g>` +
    (kind === "external"
      ? `<rect x="${n(k / 2)}" y="${n(k / 2)}" width="${n(32 - k)}" height="${n(32 - k)}" rx="${n(rx - k / 2)}" fill="none" stroke="${c.field}" stroke-width="${n(k)}"></rect>`
      : "") +
    `<text x="16" y="${n(16 + fs * 0.35)}" text-anchor="middle" font-family="${font}" font-size="${n(fs)}" font-weight="${kind === "service" ? 500 : 600}" fill="${fg}">${text.replace(/[<&]/g, "")}</text>`;
  return svg(size, size, "0 0 32 32", body, o.label);
}

const SYS_SALT = "sys";
export interface SystemMarkOptions {
  size?: 24 | 32 | 40 | 56;
  theme?: Theme;
  label?: string;
  glyph?: number;
}

export const SYSTEM_GLYPHS = 12;

export function systemMark(name: string, o: SystemMarkOptions = {}): string {
  const size = o.size ?? 32;
  const c = INK[o.theme ?? "vars"];
  const g = (o.glyph ?? hash(name.toLowerCase(), SYS_SALT)) % SYSTEM_GLYPHS;
  const k = 32 / size;
  const rx = (size === 24 ? 6 : 8) * k;
  const I = c.ink;
  const R = (cx: number, cy: number, r = 4.5) => ring(cx, cy, r, 4, I);
  const B = (x: number, y: number, w: number, h: number) => rect(x, y, w, h, I);
  let body: string;
  if (g < 4) {
    const right = g === 0 || g === 2;
    const up = g < 2;
    const cx = right ? 13.5 : 18.5;
    const cy = up ? 19.5 : 12.5;
    body = R(cx, cy) + B(right ? cx + 2.5 : cx - 6.5, 6, 4, 20);
  } else {
    switch (g) {
      case 4:
        body = R(10.5, 16) + R(21.5, 16);
        break;
      case 5:
        body = R(16, 10.5) + R(16, 21.5);
        break;
      case 6:
        body = R(16, 13, 6.5) + B(7.5, 23, 17, 4);
        break;
      case 7:
        body = R(16, 16, 8) + B(14, 14, 4, 4);
        break;
      case 8:
        body = path("M8 26V16A8 8 0 0 1 24 16V26", I, 4);
        break;
      case 9:
        body = R(12, 16, 6.5) + B(22, 10, 4.5, 4) + B(22, 18, 4.5, 4);
        break;
      case 10:
        body = B(7, 6, 4, 20) + B(11, 6, 14, 4) + B(11, 14, 10, 4) + B(11, 22, 6, 4);
        break;
      default:
        body = B(7, 6, 4, 20) + path("M11 8H15A8 8 0 0 1 15 24H11", I, 4);
    }
  }
  return svg(
    size,
    size,
    "0 0 32 32",
    `<rect width="32" height="32" rx="${n(rx)}" fill="${c.disc}"></rect>${body}`,
    o.label,
  );
}

export function pickSystemGlyph(name: string, taken: number[] = []): number {
  let g = hash(name.toLowerCase(), SYS_SALT) % SYSTEM_GLYPHS;
  for (let i = 0; i < SYSTEM_GLYPHS && taken.includes(g); i++) {
    g = (g + 1) % SYSTEM_GLYPHS;
  }
  return g;
}

export function signMark(size = 32, theme: Theme = "vars"): string {
  const c = INK[theme];
  return svg(
    size,
    size,
    "0 0 32 32",
    bits(19, 3, c.accent) +
      `<path d="M13 11.5a8.5 8.5 0 1 1 0 17a8.5 8.5 0 1 1 0-17ZM13 15.5a4.5 4.5 0 1 0 0 9a4.5 4.5 0 1 0 0-9ZM17.5 3H21.5V28H17.5Z" fill="${c.ink}"></path>`,
  );
}

/** The one stroke weight of every landing mark on the 32-unit tile. */
const S = 2.5;

const markLine = (d: string, stroke: string, extra = "") =>
  `<path d="${d}" stroke="${stroke}" stroke-width="${S}"${extra}></path>`;
const markSolid = (d: string, color: string) => `<path d="${d}" fill="${color}"></path>`;
/** The part that moves on hover (site.css). */
const markMoving = (body: string) => `<g class="site-mark-m">${body}</g>`;

/** Point on a circle around the tile center, degrees clockwise from 12 o'clock. */
const markAt = (r: number, deg: number): [number, number] => {
  const a = (deg * Math.PI) / 180;
  return [16 + r * Math.sin(a), 16 - r * Math.cos(a)];
};
const markArc = (r: number, from: number, to: number) => {
  const [x0, y0] = markAt(r, from);
  const [x1, y1] = markAt(r, to);
  return `M${n(x0)} ${n(y0)}A${n(r)} ${n(r)} 0 ${to - from > 180 ? 1 : 0} 1 ${n(x1)} ${n(y1)}`;
};
/** Open arrowhead at the end of a clockwise arc. */
const markArcHead = (r: number, deg: number, len = 3.6) => {
  const [x, y] = markAt(r, deg);
  const a = (deg * Math.PI) / 180;
  const [tx, ty] = [Math.cos(a), Math.sin(a)];
  const [ox, oy] = [Math.sin(a), -Math.cos(a)];
  return `M${n(x - len * (tx - ox))} ${n(y - len * (ty - oy))}L${n(x)} ${n(y)}L${n(x - len * (tx + ox))} ${n(y - len * (ty + oy))}`;
};

export type StepArtKind = "request" | "approve" | "grant" | "revoke";
export type FeatureArtKind = "catalog" | "approvals" | "expiry" | "drift" | "audit" | "isolated";
export type ConnectorKind = "keycloak" | "gitlab" | "kit";

export interface ConnectorMarkOptions {
  size?: 24 | 32 | 40 | 48 | 56;
  theme?: Theme;
  label?: string;
}

/** The stations of the hero dial. */
const STEP: Record<StepArtKind, (c: Ink) => string> = {
  request: (c) => markMoving(markLine("M16 8.5V23.5M8.5 16H23.5", c.ink)),
  approve: (c) =>
    markLine("M8.5 16.5L13.5 21.5L23.5 11", c.ink, ' class="site-mark-m" pathLength="100"'),
  // The teeth are the access itself, the only terracotta of the key.
  grant: (c) =>
    ring(11.75, 16, 4.25, S, c.ink) +
    markLine("M16 16H25.75", c.ink) +
    markMoving(rect(19.75, 17.25, 2.5, 4, c.accent) + rect(23.25, 17.25, 2.5, 3, c.accent)),
  // The spent sand is the term.
  revoke: (c) =>
    markMoving(
      markLine("M9.5 7.5H22.5M9.5 24.5H22.5", c.ink) +
        `<path d="M11.5 7.5V10.5L16 16L11.5 21.5V24.5M20.5 7.5V10.5L16 16L20.5 21.5V24.5" stroke="${c.ink}" stroke-width="2"></path>` +
        markSolid("M13.4 23.25H18.6L16 19.4Z", c.accent),
    ),
};

/** Term of the expiry dial at rest and at the end of the hover sweep, in degrees. */
const TERM = 135;
const TERM_END = 195;

const FEATURE: Record<FeatureArtKind, (c: Ink) => string> = {
  // One framed catalog; the filled cell is an access entry.
  catalog: (c) =>
    markLine("M7.5 7.5H24.5V24.5H7.5ZM16 7.5V24.5M7.5 16H24.5", c.ink) +
    markMoving(rect(17.25, 8.75, 6, 6, c.accent)),
  // A second decision on top of the first.
  approvals: (c) =>
    markLine("M6.75 16.5L10.75 20.5L18.75 12", c.ink) +
    markLine("M15 18.75L16.75 20.5L25.25 11.5", c.ink, ' class="site-mark-m" pathLength="100"'),
  // The hero dial in small: the term fills in terracotta up to the hand.
  expiry: (c) =>
    ring(16, 16, 9, S, c.tint) +
    markLine(
      markArc(9, 0, TERM_END),
      c.accent,
      ` class="site-mark-arc" pathLength="100" stroke-dasharray="100 100" stroke-dashoffset="${n(100 * (1 - TERM / TERM_END))}"`,
    ) +
    // The rest angle sits on an outer group so the hover rotation in CSS does not replace it.
    `<g transform="rotate(${TERM} 16 16)">${markMoving(markLine("M16 18.5V9", c.ink))}</g>`,
  // Reconciliation loop around access that drifted.
  drift: (c) =>
    markMoving(
      markLine(
        markArc(9, 20, 150) + markArcHead(9, 150) + markArc(9, 200, 330) + markArcHead(9, 330),
        c.ink,
      ),
    ) + bits(12.8, 11.9, c.accent, 0.75),
  // A log that only grows: the newest entry is appended at the bottom.
  audit: (c) =>
    rect(6.25, 6.75, 5.5, 5.5, c.ink) +
    markLine("M15 9.5H25.5", c.ink) +
    rect(6.25, 13.25, 5.5, 5.5, c.ink) +
    markLine("M15 16H22.5", c.ink) +
    markMoving(rect(6.25, 19.75, 5.5, 5.5, c.accent) + markLine("M15 22.5H25.5", c.ink)),
  // Sign-in goes straight past; connector secrets stay locked away from it.
  isolated: (c) =>
    markMoving(markLine("M5.5 8.5H25M21.5 5L25 8.5L21.5 12", c.ink)) +
    markLine("M12.75 19V17.25A3.25 3.25 0 0 1 19.25 17.25V19", c.ink) +
    markLine("M10 19H22V26.5H10Z", c.ink) +
    rect(14.75, 21.25, 2.5, 3, c.accent),
};

/** Abstract system kinds, no third-party logos. */
const CONNECTOR: Record<ConnectorKind, (c: Ink) => string> = {
  // Identity provider: an identity card with who (ring) and which groups (teeth).
  keycloak: (c) =>
    markLine("M5.5 8.5H26.5V23.5H5.5Z", c.ink) +
    ring(11.75, 16, 3, S, c.ink) +
    markMoving(bits(17.5, 11.3, c.accent, 0.85)),
  // Repositories and groups: a main line and a branch that joins it.
  gitlab: (c) =>
    ring(11, 9.5, 2.5, S, c.ink) +
    ring(11, 22.5, 2.5, S, c.ink) +
    markLine("M11 12V20M21 14V17.5H11", c.ink) +
    markMoving(ring(21, 11.5, 2.5, S, c.accent)),
  // Other systems, coming: an empty slot for the next connector.
  kit: (c) =>
    `<path class="site-mark-m" d="M7.5 7.5H24.5V24.5H7.5Z" stroke="${c.tint}" stroke-width="2" pathLength="72" stroke-dasharray="4 2" stroke-dashoffset="2"></path>` +
    markLine("M16 11.5V20.5M11.5 16H20.5", c.ink),
};

function mark(kind: string, size: number, c: Ink, body: string, label?: string): string {
  const rx = ((size === 24 ? 6 : 8) * 32) / size;
  const a11y = label ? `role="img" aria-label="${escAttr(label)}"` : 'aria-hidden="true"';
  return `<svg class="site-mark site-mark-${kind}" ${a11y} width="${size}" height="${size}" viewBox="0 0 32 32" fill="none" stroke-linecap="butt" stroke-linejoin="miter"><rect width="32" height="32" rx="${n(rx)}" fill="${c.disc}"></rect>${body}</svg>`;
}

/** A step is a passed station of the dial: an ink frame, 2 px at any size. */
export function stepMark(kind: StepArtKind, o: ConnectorMarkOptions = {}): string {
  const size = o.size ?? 48;
  const c = INK[o.theme ?? "vars"];
  const k = 32 / size;
  const rx = (size === 24 ? 6 : 8) * k;
  const frame = `<rect x="${n(k)}" y="${n(k)}" width="${n(32 - 2 * k)}" height="${n(32 - 2 * k)}" rx="${n(rx - k)}" stroke="${c.ink}" stroke-width="${n(2 * k)}"></rect>`;
  return mark(kind, size, c, frame + STEP[kind](c), o.label);
}

export function featureMark(kind: FeatureArtKind, o: ConnectorMarkOptions = {}): string {
  const c = INK[o.theme ?? "vars"];
  return mark(kind, o.size ?? 40, c, FEATURE[kind](c), o.label);
}

export function connectorMark(kind: ConnectorKind, o: ConnectorMarkOptions = {}): string {
  const c = INK[o.theme ?? "vars"];
  return mark(kind, o.size ?? 48, c, CONNECTOR[kind](c), o.label);
}

export interface HeroArtOptions {
  theme?: Theme;
  label?: string;
  stations?: readonly [string, string, string, string, string];
}

const HERO_CX = 240;
const HERO_CY = 194;
const HERO_R = 124;
/** Hand angle of the static frame: halfway through the term. */
const HERO_STILL = 150;
/** Station angles, clockwise from 12 o'clock. */
const HERO_STATIONS = [330, 30, 90, 210, 270] as const;
/** Label offset (dx, dy, text-anchor) relative to each station center. */
const HERO_LABEL_POS: readonly [number, number, "middle" | "start" | "end"][] = [
  [0, -28, "middle"],
  [0, -28, "middle"],
  [4, -26, "start"],
  [0, 36, "middle"],
  [-24, 5, "end"],
];

function escText(s: string): string {
  return s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

export function heroArt(o: HeroArtOptions = {}): string {
  const c = INK[o.theme ?? "vars"];
  const a11y = o.label ? `role="img" aria-label="${escAttr(o.label)}"` : 'aria-hidden="true"';

  const at = (deg: number, r = HERO_R): [number, number] => {
    const a = (deg * Math.PI) / 180;
    return [HERO_CX + r * Math.sin(a), HERO_CY - r * Math.cos(a)];
  };
  const strokePath = (d: string, stroke: string, sw: number, extra = "") =>
    `<path d="${d}" stroke="${stroke}" stroke-width="${n(sw)}"${extra}></path>`;
  const grp = (cls: string, body: string, extra = "") => `<g class="${cls}"${extra}>${body}</g>`;

  const stationGlyphs: ((col: string) => string)[] = [
    // request
    (col) => strokePath("M16 9V23M9 16H23", col, 3),
    // approve
    (col) => strokePath("M9.5 16.5L14 21L22.5 11.5", col, 3),
    // grant
    (col) =>
      ring(11.5, 16, 4.5, 2.8, col) + strokePath("M16 16H25M21.6 16V20.8M25 16V19.8", col, 2.8),
    // term ends
    (col) =>
      strokePath(
        "M10 8.5H22M10 23.5H22M11.8 8.5V11L16 16L11.8 21V23.5M20.2 8.5V11L16 16L20.2 21V23.5",
        col,
        2.4,
      ),
    // reconcile
    (col) =>
      strokePath("M8 12.5H22M18.6 9L22 12.5L18.6 16M24 19.5H10M13.4 16L10 19.5L13.4 23", col, 2.6),
  ];

  const station = (i: number): string => {
    const [x, y] = at(HERO_STATIONS[i] ?? 0);
    const glyph = stationGlyphs[i] ?? stationGlyphs[0];
    if (!glyph) return "";
    // In the static frame request, approval and grant are done; the term has not ended yet.
    const done = i < 3;
    const tile = (fill: string, stroke: string, sw: number) =>
      `<rect width="32" height="32" rx="8" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"></rect>`;
    const name = o.stations?.[i];
    const [dx, dy, anchor] = HERO_LABEL_POS[i] ?? [0, -28, "middle"];
    const caption = name
      ? `<text class="hero-station-label" x="${n(x + dx)}" y="${n(y + dy)}" text-anchor="${anchor}" fill="${c.ink2}">${escText(name)}</text>`
      : "";
    return (
      `<g transform="translate(${n(x - 16)} ${n(y - 16)})">` +
      tile(c.card, c.line, 2) +
      glyph(c.tint) +
      grp(
        `hero-lit hero-lit-${i + 1}`,
        tile(c.disc, c.ink, 2.5) + glyph(c.ink),
        done ? "" : ' opacity="0"',
      ) +
      `</g>${caption}`
    );
  };

  /** Generic system glyphs, matching systemMark() glyphs 4, 7 and 6. */
  const systemGlyphs: string[] = [
    ring(10.5, 16, 4.5, 4, c.ink) + ring(21.5, 16, 4.5, 4, c.ink),
    ring(16, 16, 8, 4, c.ink) + rect(14, 14, 4, 4, c.ink),
    ring(16, 13, 6.5, 4, c.ink) + rect(7.5, 23, 17, 4, c.ink),
  ];

  const cardX = HERO_CX + HERO_R + 16 + 72;
  const busX = HERO_CX + HERO_R + 16 + 48;
  const cardY = (i: number) => 78 + 88 * i;

  const card = (i: number, live: boolean): string => {
    const y = cardY(i);
    const x = cardX;
    const lit = rect(x + 56, y + 17, 48, 6, c.ink) + bits(x + 132, y + 18, c.accent, 1.6);
    return (
      `<rect x="${x}" y="${y}" width="168" height="56" rx="10" fill="${c.card}" stroke="${c.line}" stroke-width="2"></rect>` +
      `<g transform="translate(${x + 12} ${y + 12})"><rect width="32" height="32" rx="8" fill="${c.disc}"></rect>${systemGlyphs[i] ?? ""}</g>` +
      rect(x + 56, y + 17, 48, 6, c.tint) +
      rect(x + 56, y + 31, 32, 5, c.tint) +
      bits(x + 132, y + 18, c.tint, 1.6) +
      (live ? grp(`hero-live hero-live-${i + 1}`, lit) : "") +
      (i === 2
        ? grp(
            "hero-drift",
            `<rect x="${x}" y="${y}" width="168" height="56" rx="10" stroke="${c.card}" stroke-width="2.5"></rect>` +
              `<rect x="${x}" y="${y}" width="168" height="56" rx="10" stroke="${c.accent}" stroke-width="2" stroke-dasharray="6 5"></rect>` +
              bits(x + 132, y + 18, c.accent, 1.6),
            ' opacity="0"',
          )
        : "")
    );
  };

  /** Wire from the grant station to card `i`, normalized to length 100 for dash animation. */
  const wire = (i: number, cls: string, stroke: string): string => {
    const yc = cardY(i) + 28;
    const d =
      yc === HERO_CY
        ? `M${HERO_CX + HERO_R + 16} ${HERO_CY}H${cardX}`
        : `M${HERO_CX + HERO_R + 16} ${HERO_CY}H${busX}V${yc}H${cardX}`;
    return strokePath(
      d,
      stroke,
      2.5,
      ` class="${cls}" pathLength="100" stroke-dasharray="100 200" stroke-dashoffset="100"`,
    );
  };

  const corners = strokePath(
    "M16 28V16H28M632 28V16H620M16 360V372H28M632 360V372H620",
    c.line,
    1.5,
  );

  const ticks = [0, 60, 120, 150, 180, 240, 300]
    .map((deg) => {
      const [x1, y1] = at(deg, 110);
      const [x2, y2] = at(deg, 116);
      return `M${n(x1)} ${n(y1)}L${n(x2)} ${n(y2)}`;
    })
    .join("");

  const [tx, ty] = at(210);
  const term = `M${HERO_CX + HERO_R} ${HERO_CY}A${HERO_R} ${HERO_R} 0 0 1 ${n(tx)} ${n(ty)}`;
  const dial =
    ring(HERO_CX, HERO_CY, HERO_R, 2, c.line) +
    strokePath(ticks, c.line, 2) +
    strokePath(term, c.tint, 6, ' class="hero-term"') +
    strokePath(
      term,
      c.accent,
      6,
      ` class="hero-term-live" pathLength="120" stroke-dasharray="120 240" stroke-dashoffset="${120 - (HERO_STILL - 90)}"`,
    );

  const sign =
    disc(HERO_CX, HERO_CY, 60, c.disc) +
    `<g transform="translate(${n(HERO_CX - 16 * 2.4)} ${n(HERO_CY - 15.75 * 2.4)}) scale(2.4)">` +
    bits(19, 3, c.accent) +
    `<path d="M13 11.5a8.5 8.5 0 1 1 0 17a8.5 8.5 0 1 1 0-17ZM13 15.5a4.5 4.5 0 1 0 0 9a4.5 4.5 0 1 0 0-9ZM17.5 3H21.5V28H17.5Z" fill="${c.ink}"></path>` +
    `</g>`;

  // The invisible ring makes the group's box centered on the dial, so CSS can rotate it about its center.
  const hand = grp(
    "hero-hand",
    `<circle cx="${HERO_CX}" cy="${HERO_CY}" r="${HERO_R}"></circle>` +
      rect(HERO_CX - 2, HERO_CY - 100, 4, 36, c.ink) +
      bits(HERO_CX + 2, HERO_CY - 100, c.accent, 1.25),
    ` transform="rotate(${HERO_STILL} ${HERO_CX} ${HERO_CY})"`,
  );

  const bus = strokePath(
    `M${HERO_CX + HERO_R + 16} ${HERO_CY}H${cardX}M${busX} ${cardY(0) + 28}V${cardY(2) + 28}M${busX} ${cardY(0) + 28}H${cardX}M${busX} ${cardY(2) + 28}H${cardX}`,
    c.line,
    2,
  );
  const wires =
    wire(0, "hero-signal", c.accent) +
    wire(1, "hero-signal", c.accent) +
    wire(0, "hero-scan", c.ink) +
    wire(1, "hero-scan", c.ink) +
    wire(2, "hero-scan", c.ink);

  const body =
    corners +
    dial +
    sign +
    hand +
    bus +
    wires +
    card(0, true) +
    card(1, true) +
    card(2, false) +
    HERO_STATIONS.map((_, i) => station(i)).join("");

  return `<svg class="hero-art" ${a11y} width="648" height="388" viewBox="0 0 648 388" fill="none" stroke-linecap="butt" stroke-linejoin="miter">${body}</svg>`;
}
