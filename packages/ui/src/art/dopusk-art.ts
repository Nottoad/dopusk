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

function svg(w: number, h: number, vb: string, body: string, label?: string): string {
  const a11y = label ? `role="img" aria-label="${label}"` : 'aria-hidden="true"';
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

export type ConnectorKind = "keycloak" | "gitlab" | "kit";

export interface ConnectorMarkOptions {
  size?: 24 | 32 | 40 | 48 | 56;
  theme?: Theme;
  label?: string;
}

function connectorGlyph(kind: ConnectorKind, c: Ink): string {
  switch (kind) {
    case "keycloak":
      return (
        path("M7.5 6.5H24.5V17.5L16 25.5L7.5 17.5Z", c.ink, 3.2) +
        ring(16, 13.5, 3, 3, c.ink) +
        rect(14.5, 16.5, 3, 4.5, c.ink)
      );
    case "gitlab":
      return (
        path("M10 13V16.5H22V13M16 16.5V19.5", c.ink, 3.2) +
        ring(10, 9.5, 3, 3, c.ink) +
        ring(22, 9.5, 3, 3, c.ink) +
        ring(16, 22.5, 3, 3, c.ink)
      );
    case "kit":
      return (
        rect(6.5, 6.5, 7.5, 7.5, c.ink) +
        rect(6.5, 18, 7.5, 7.5, c.ink) +
        rect(18, 18, 7.5, 7.5, c.ink) +
        bits(18, 6.5, c.accent, 0.9)
      );
  }
}

function cleanSvg(w: number, h: number, vb: string, body: string, label?: string): string {
  const a11y = label ? `role="img" aria-label="${label}"` : 'aria-hidden="true"';
  return `<svg ${a11y} width="${w}" height="${h}" viewBox="${vb}" fill="none">${body}</svg>`;
}

export function connectorMark(kind: ConnectorKind, o: ConnectorMarkOptions = {}): string {
  const size = o.size ?? 40;
  const c = INK[o.theme ?? "vars"];
  const k = 32 / size;
  const rx = (size === 24 ? 6 : 8) * k;
  return cleanSvg(
    size,
    size,
    "0 0 32 32",
    `<rect width="32" height="32" rx="${n(rx)}" fill="${c.disc}"></rect>${connectorGlyph(kind, c)}`,
    o.label,
  );
}

export type StepArtKind = "request" | "approve" | "grant" | "revoke";

export function stepMark(kind: StepArtKind, o: ConnectorMarkOptions = {}): string {
  const size = o.size ?? 48;
  const c = INK[o.theme ?? "vars"];
  const k = 32 / size;
  const rx = (size === 24 ? 6 : 8) * k;
  let body: string;
  switch (kind) {
    case "request":
      body =
        path("M7 6H25V26H7Z", c.ink, 2.4) +
        rect(10, 9.5, 9, 2.4, c.ink) +
        rect(10, 14.5, 4.5, 4.5, c.accent) +
        rect(16.5, 15.6, 5.5, 2.4, c.ink) +
        rect(10, 21, 4.5, 2.4, c.tint) +
        rect(16.5, 21, 5.5, 2.4, c.tint);
      break;
    case "approve":
      body =
        ring(10.5, 16, 4.8, 2.6, c.ink) +
        path("M8.2 16L9.9 17.8L13.1 14.2", c.ink, 2.4) +
        path("M15.3 16H17.8", c.ink, 2.6) +
        ring(22.2, 16, 4.4, 2.6, c.ink) +
        rect(19.8, 14.8, 4.8, 2.4, c.accent);
      break;
    case "grant":
      body =
        ring(10.5, 15.5, 4.8, 3, c.ink) +
        rect(15, 14, 11.5, 3, c.ink) +
        rect(19.5, 17, 2.6, 5.5, c.accent) +
        rect(23.5, 17, 2.6, 4, c.accent);
      break;
    case "revoke":
      body =
        path("M9.5 7H22.5", c.ink, 2.6) +
        path("M9.5 25H22.5", c.ink, 2.6) +
        path("M11.5 7V10L16 16L11.5 22V25", c.ink, 2.2) +
        path("M20.5 7V10L16 16L20.5 22V25", c.ink, 2.2) +
        shape("M13 23.8H19L16 19.5Z", c.tint) +
        rect(14.8, 17.2, 2.4, 3.6, c.accent);
      break;
  }
  return cleanSvg(
    size,
    size,
    "0 0 32 32",
    `<rect width="32" height="32" rx="${n(rx)}" fill="${c.disc}"></rect>${body}`,
    o.label,
  );
}

export type FeatureArtKind = "catalog" | "approvals" | "expiry" | "drift" | "audit" | "isolated";

export function featureMark(kind: FeatureArtKind, o: ConnectorMarkOptions = {}): string {
  const size = o.size ?? 40;
  const c = INK[o.theme ?? "vars"];
  const k = 32 / size;
  const rx = (size === 24 ? 6 : 8) * k;
  let body: string;
  switch (kind) {
    case "catalog":
      body =
        `<rect x="7" y="7" width="7" height="7" fill="none" stroke="${c.ink}" stroke-width="2.4"></rect>` +
        rect(18, 6.5, 7.5, 7.5, c.accent) +
        rect(6.5, 18, 7.5, 7.5, c.tint) +
        `<rect x="18.5" y="18.5" width="7" height="7" fill="none" stroke="${c.ink}" stroke-width="2.4"></rect>`;
      break;
    case "approvals":
      body =
        path("M7 7H25V25H7Z", c.ink, 2.4) +
        path("M10.5 16.5L14 20L21.5 12", c.ink, 2.6) +
        rect(19, 6, 7, 3.4, c.accent);
      break;
    case "expiry":
      body =
        ring(16, 16.5, 8.5, 2.6, c.ink) +
        rect(14.7, 11.2, 2.6, 6.6, c.ink) +
        rect(16, 15.2, 6, 2.6, c.accent) +
        rect(13.5, 5, 5, 2.2, c.tint);
      break;
    case "drift":
      body =
        path("M6 8.5H13V23.5H6Z", c.ink, 2.4) +
        path("M19 8.5H26V23.5H19Z", c.tint, 2.4) +
        rect(14, 13, 4, 2.5, c.accent) +
        rect(14, 17.5, 4, 2.5, c.accent);
      break;
    case "audit":
      body =
        rect(7, 7.5, 18, 3.2, c.tint) +
        rect(7, 14.2, 18, 3.2, c.ink) +
        rect(7, 21, 11.5, 3.2, c.ink) +
        rect(21, 21, 4, 3.2, c.accent);
      break;
    case "isolated":
      body =
        rect(6.5, 9.5, 7, 13, c.tint) +
        path("M16 6.5V25.5", c.ink, 2.4) +
        path("M19 9.5H25.5V22.5H19Z", c.ink, 2.4) +
        rect(20.8, 14.5, 3, 3, c.accent);
      break;
  }
  return cleanSvg(
    size,
    size,
    "0 0 32 32",
    `<rect width="32" height="32" rx="${n(rx)}" fill="${c.disc}"></rect>${body}`,
    o.label,
  );
}

export interface HeroArtOptions {
  theme?: Theme;
  label?: string;
}

export function heroArt(o: HeroArtOptions = {}): string {
  const c = INK[o.theme ?? "vars"];
  const stroke = (d: string, col = c.ink, sw = 2.5, dash = "") =>
    `<path d="${d}" fill="none" stroke="${col}" stroke-width="${n(sw)}" stroke-linecap="butt" stroke-linejoin="miter"${dash ? ` stroke-dasharray="${dash}"` : ""}></path>`;

  // Corner architectural registration marks
  const corners =
    stroke("M16 28V16H28", c.line, 1.5) +
    stroke("M544 28V16H532", c.line, 1.5) +
    stroke("M16 332V344H28", c.line, 1.5) +
    stroke("M544 332V344H532", c.line, 1.5);

  // Left: access catalog request card
  const catalogCard =
    `<rect x="34" y="108" width="136" height="144" rx="10" fill="${c.card}" stroke="${c.line}" stroke-width="2"></rect>` +
    stroke("M34 140H170", c.line, 1.5) +
    rect(50, 121, 56, 6, c.ink) +
    rect(120, 121, 34, 6, c.tint) +
    // Row 1: checked item (ink)
    rect(50, 158, 14, 14, c.ink) +
    stroke("M53.5 165L56.2 167.8L61 162", c.card, 2) +
    rect(74, 162, 74, 6, c.ink) +
    // Row 2: active requested item (terracotta)
    rect(50, 188, 14, 14, c.accent) +
    stroke("M53.5 195L56.2 197.8L61 192", c.card, 2) +
    rect(74, 192, 58, 6, c.ink2) +
    // Row 3: unselected item
    `<rect x="51" y="219" width="12" height="12" fill="none" stroke="${c.tint}" stroke-width="2"></rect>` +
    rect(74, 222, 66, 6, c.tint);

  // Request -> centerpiece conduit
  const leftConduit =
    stroke("M170 180H202", c.ink, 2.5) + stroke("M195 173L202 180L195 187", c.ink, 2.5);

  // Top-center: two-step approval gate
  const approvalGate =
    `<circle cx="252" cy="52" r="16" fill="${c.card}" stroke="${c.ink}" stroke-width="3"></circle>` +
    stroke("M245 52L250 57L260 46", c.ink, 3) +
    stroke("M268 52H292", c.ink, 3) +
    `<circle cx="308" cy="52" r="16" fill="${c.card}" stroke="${c.ink}" stroke-width="3"></circle>` +
    rect(301, 49.5, 14, 5, c.accent) +
    stroke("M280 68V98", c.ink, 2.5) +
    stroke("M273 91L280 98L287 91", c.ink, 2.5);

  // Centerpiece: iconic d-key on architectural disc
  const keyCenter =
    `<circle cx="280" cy="180" r="76" fill="none" stroke="${c.line}" stroke-width="1.5" stroke-dasharray="4 6"></circle>` +
    disc(280, 180, 64, c.disc) +
    `<g transform="translate(238 139) scale(2.65)">` +
    bits(19, 3, c.accent) +
    `<path d="M13 11.5a8.5 8.5 0 1 1 0 17a8.5 8.5 0 1 1 0-17ZM13 15.5a4.5 4.5 0 1 0 0 9a4.5 4.5 0 1 0 0-9ZM17.5 3H21.5V28H17.5Z" fill="${c.ink}"></path>` +
    `</g>`;

  // Bottom-center: timed expiry hourglass
  const expiryTimer =
    stroke("M280 256V280", c.tint, 2.5) +
    stroke("M264 286H296", c.ink, 3) +
    stroke("M264 334H296", c.ink, 3) +
    stroke("M268 286V294L280 310L268 326V334", c.ink, 2.5) +
    stroke("M292 286V294L280 310L292 326V334", c.ink, 2.5) +
    shape("M272 331H288L280 319Z", c.tint) +
    rect(278, 312.5, 4, 6, c.accent);

  // Right distribution bus -> target systems
  const bus =
    stroke("M344 180H384", c.ink, 2.5) +
    stroke("M384 96V264", c.ink, 2.5) +
    stroke("M384 96H412", c.ink, 2.5) +
    stroke("M406 90L412 96L406 102", c.ink, 2.5) +
    stroke("M384 180H412", c.ink, 2.5) +
    stroke("M406 174L412 180L406 186", c.ink, 2.5) +
    stroke("M384 264H412", c.tint, 2.5, "4 4") +
    stroke("M406 258L412 264L406 270", c.tint, 2.5) +
    // Reconciliation feedback loop from systems back to expiry/audit
    stroke("M472 292V310H314", c.line, 1.5, "4 4") +
    stroke("M320 305L314 310L320 315", c.tint, 2);

  // Right column: 3 modular connector system cards
  const systemCard = (y: number, kind: ConnectorKind, dashed: boolean) =>
    `<rect x="418" y="${y}" width="108" height="56" rx="10" fill="${c.card}" stroke="${dashed ? c.tint : c.line}" stroke-width="2"${dashed ? ' stroke-dasharray="5 4"' : ""}></rect>` +
    `<g transform="translate(430 ${y + 12})">` +
    `<rect width="32" height="32" rx="8" fill="${c.disc}"></rect>${connectorGlyph(kind, c)}` +
    `</g>` +
    rect(472, y + 18, 40, 6, dashed ? c.tint : c.ink) +
    rect(472, y + 31, 28, 5, c.tint);

  return cleanSvg(
    560,
    360,
    "0 0 560 360",
    corners +
      catalogCard +
      leftConduit +
      approvalGate +
      keyCenter +
      expiryTimer +
      bus +
      systemCard(68, "keycloak", false) +
      systemCard(152, "gitlab", false) +
      systemCard(236, "kit", true),
    o.label,
  );
}
