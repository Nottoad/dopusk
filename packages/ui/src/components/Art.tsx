import { createElement, type ReactNode, useEffect, useMemo, useState } from "react";
import {
  type AvatarKind,
  type AvatarSize,
  avatar,
  type StateName,
  signMark,
  stateArt,
  systemMark,
} from "../art/dopusk-art";

const ALLOWED_SVG_TAGS = new Set(["svg", "rect", "circle", "path", "g", "clipPath", "text"]);

const ATTR_MAP: Record<string, string> = {
  "aria-hidden": "aria-hidden",
  "aria-label": "aria-label",
  "clip-path": "clipPath",
  "font-family": "fontFamily",
  "font-size": "fontSize",
  "font-weight": "fontWeight",
  "stroke-linecap": "strokeLinecap",
  "stroke-linejoin": "strokeLinejoin",
  "stroke-width": "strokeWidth",
  "text-anchor": "textAnchor",
  role: "role",
  viewBox: "viewBox",
  width: "width",
  height: "height",
  fill: "fill",
  stroke: "stroke",
  x: "x",
  y: "y",
  cx: "cx",
  cy: "cy",
  r: "r",
  rx: "rx",
  d: "d",
  id: "id",
  transform: "transform",
};

function parseStyle(raw: string): Record<string, string> {
  const style: Record<string, string> = {};
  for (const part of raw.split(";")) {
    const colon = part.indexOf(":");
    if (colon === -1) continue;
    const key = part.slice(0, colon).trim();
    const val = part.slice(colon + 1).trim();
    if (key && val) {
      style[key] = val;
    }
  }
  return style;
}

const ENTITIES: Record<string, string> = {
  "&amp;": "&",
  "&quot;": '"',
  "&lt;": "<",
  "&gt;": ">",
};

const decodeEntities = (value: string) =>
  value.replace(/&(?:amp|quot|lt|gt);/g, (match) => ENTITIES[match] ?? match);

export function parseSvgAttributes(rawAttrs: string): Record<string, unknown> {
  const props: Record<string, unknown> = {};
  const attrRe = /(?:^|\s)([a-zA-Z0-9_-]+)="([^"]*)"/g;
  for (const match of rawAttrs.matchAll(attrRe)) {
    const name = match[1];
    const value = match[2] === undefined ? undefined : decodeEntities(match[2]);
    if (!name || value === undefined) continue;
    if (name === "style") {
      props.style = parseStyle(value);
      continue;
    }
    const reactName = ATTR_MAP[name];
    if (reactName) {
      props[reactName] = value;
    }
  }
  return props;
}

/**
 * Converts trusted markup produced by dopusk-art into React elements
 * without raw HTML injection.
 */
function renderArtSvg(markup: string, className?: string): ReactNode {
  interface Frame {
    tag: string;
    props: Record<string, unknown>;
    children: ReactNode[];
  }

  const stack: Frame[] = [{ tag: "root", props: {}, children: [] }];
  const tokenRe = /<(\/?)([a-zA-Z][a-zA-Z0-9]*)\s*([^>]*?)(\/?)>|([^<]+)/g;
  let keyCounter = 0;

  for (const match of markup.matchAll(tokenRe)) {
    const isClose = match[1] === "/";
    const tag = match[2];
    const rawAttrs = match[3] ?? "";
    const selfClose = match[4] === "/";
    const textNode = match[5];

    if (textNode !== undefined) {
      const top = stack[stack.length - 1];
      if (top && textNode.length > 0) {
        top.children.push(textNode);
      }
      continue;
    }

    if (!tag || !ALLOWED_SVG_TAGS.has(tag)) {
      continue;
    }

    if (isClose) {
      if (stack.length > 1) {
        const frame = stack.pop();
        const parent = stack[stack.length - 1];
        if (frame && parent) {
          keyCounter += 1;
          parent.children.push(
            createElement(frame.tag, { ...frame.props, key: keyCounter }, ...frame.children),
          );
        }
      }
      continue;
    }

    const props = parseSvgAttributes(rawAttrs);
    if (tag === "svg" && className) {
      props.className = className;
      if (props.style && typeof props.style === "object") {
        const style = { ...(props.style as Record<string, string>) };
        delete style.display;
        if (Object.keys(style).length === 0) {
          delete props.style;
        } else {
          props.style = style;
        }
      }
    }

    if (selfClose) {
      const parent = stack[stack.length - 1];
      if (parent) {
        keyCounter += 1;
        parent.children.push(createElement(tag, { ...props, key: keyCounter }));
      }
    } else {
      stack.push({ tag, props, children: [] });
    }
  }

  return stack[0]?.children[0] ?? null;
}

type StateIllustrationName = Extract<
  StateName,
  "empty" | "search" | "forbidden" | "notfound" | "done" | "clear"
>;

export interface StateArtProps {
  name: StateIllustrationName;
  size?: "l" | "s";
  className?: string;
}

export function StateArt({ name, size = "l", className }: StateArtProps) {
  const markup = useMemo(() => stateArt(name, { dir: "B", theme: "vars", size }), [name, size]);
  return <>{renderArtSvg(markup, className)}</>;
}

export interface EmptyStateProps {
  title: string;
  description?: string;
  art?: StateIllustrationName;
  variant?: "block" | "inline";
  artSize?: "l" | "s";
  action?: ReactNode;
}

export function EmptyState({
  title,
  description,
  art = "empty",
  variant = "block",
  artSize = "l",
  action,
}: EmptyStateProps) {
  if (variant === "inline") {
    return (
      <div className="empa-inline">
        <div className="col" style={{ gap: 4 }}>
          <p className="b">{title}</p>
          {description ? <p className="mu">{description}</p> : null}
        </div>
        {action ? <div>{action}</div> : null}
      </div>
    );
  }

  return (
    <div className="empa">
      {artSize === "s" ? (
        <StateArt name={art} size="s" className="art-s on" />
      ) : (
        <>
          <StateArt name={art} size="l" className="art-l" />
          <StateArt name={art} size="s" className="art-s" />
        </>
      )}
      <div className="tx">
        <div className="col">
          <p className="h2">{title}</p>
          {description ? <p className="mu">{description}</p> : null}
        </div>
        {action ? <div>{action}</div> : null}
      </div>
    </div>
  );
}

export interface AvatarProps {
  seed: string;
  kind?: AvatarKind;
  size?: AvatarSize;
  initials?: string;
  label?: string;
}

const AVATAR_SIZE_CLASS: Record<AvatarSize, string> = {
  24: "av s",
  32: "av",
  40: "av l",
  56: "av xl",
};

export function Avatar({ seed, kind = "person", size = 32, initials, label }: AvatarProps) {
  const markup = useMemo(
    () => avatar(seed, { size, kind, theme: "vars", initials, label }),
    [seed, size, kind, initials, label],
  );
  return <span className={AVATAR_SIZE_CLASS[size]}>{renderArtSvg(markup)}</span>;
}

export interface SystemMarkProps {
  name: string;
  code?: string;
  mark?: number;
  iconAt?: string | null;
  iconUrl?: string;
  size?: 24 | 32 | 40 | 56;
  label?: string;
}

const SYSTEM_SIZE_CLASS: Record<24 | 32 | 40 | 56, string> = {
  24: "sys s",
  32: "sys",
  40: "sys l",
  56: "sys xl",
};

export function SystemMark({
  name,
  code,
  mark,
  iconAt,
  iconUrl,
  size = 32,
  label,
}: SystemMarkProps) {
  const resolvedUrl = iconAt
    ? (iconUrl ?? `/api/systems/${encodeURIComponent(code ?? name)}/icon`)
    : undefined;
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [resolvedUrl, iconAt]);

  const fallbackMarkup = useMemo(
    () => systemMark(name, { size, theme: "vars", glyph: mark, label }),
    [name, size, mark, label],
  );

  if (resolvedUrl && !failed) {
    return (
      <span className={`${SYSTEM_SIZE_CLASS[size]} fav`}>
        <img
          src={resolvedUrl}
          alt={label ?? ""}
          aria-hidden={label ? undefined : true}
          onError={() => setFailed(true)}
        />
      </span>
    );
  }

  return <span className={SYSTEM_SIZE_CLASS[size]}>{renderArtSvg(fallbackMarkup)}</span>;
}

export function SignMark({ size = 32 }: { size?: number }) {
  const markup = useMemo(() => signMark(size, "vars"), [size]);
  return <>{renderArtSvg(markup)}</>;
}

const WORDMARK_VIEWBOX_WIDTH = 71;
const WORDMARK_VIEWBOX_HEIGHT = 24;
const WORDMARK_SIGN_PATH =
  "M13 11.5a8.5 8.5 0 1 1 0 17a8.5 8.5 0 1 1 0-17ZM13 15.5a4.5 4.5 0 1 0 0 9a4.5 4.5 0 1 0 0-9ZM17.5 3H21.5V28H17.5Z";
const WORDMARK_TEXT_PATH =
  "M18.57 18.24L18.57 18.24Q17.45 18.24 16.56 17.86Q15.67 17.48 15.04 16.76Q14.41 16.04 14.07 15.03Q13.73 14.02 13.73 12.76L13.73 12.76Q13.73 11.50 14.07 10.50Q14.41 9.50 15.04 8.79Q15.67 8.08 16.56 7.70Q17.45 7.32 18.57 7.32L18.57 7.32Q19.69 7.32 20.59 7.70Q21.49 8.08 22.12 8.79Q22.75 9.50 23.09 10.50Q23.43 11.50 23.43 12.76L23.43 12.76Q23.43 14.02 23.09 15.03Q22.75 16.04 22.12 16.76Q21.49 17.48 20.59 17.86Q19.69 18.24 18.57 18.24ZM18.57 16.18L18.57 16.18Q19.59 16.18 20.17 15.56Q20.75 14.94 20.75 13.74L20.75 13.74L20.75 11.80Q20.75 10.62 20.17 10Q19.59 9.38 18.57 9.38L18.57 9.38Q17.57 9.38 16.99 10Q16.41 10.62 16.41 11.80L16.41 11.80L16.41 13.74Q16.41 14.94 16.99 15.56Q17.57 16.18 18.57 16.18ZM25.69 22L25.69 7.56L28.25 7.56L28.25 9.28L28.33 9.28Q28.61 8.38 29.39 7.85Q30.17 7.32 31.21 7.32L31.21 7.32Q33.21 7.32 34.26 8.73Q35.31 10.14 35.31 12.76L35.31 12.76Q35.31 15.40 34.26 16.82Q33.21 18.24 31.21 18.24L31.21 18.24Q30.17 18.24 29.40 17.70Q28.63 17.16 28.33 16.26L28.33 16.26L28.25 16.26L28.25 22L25.69 22ZM30.39 16.12L30.39 16.12Q31.39 16.12 32.01 15.46Q32.63 14.80 32.63 13.68L32.63 13.68L32.63 11.88Q32.63 10.76 32.01 10.09Q31.39 9.42 30.39 9.42L30.39 9.42Q29.47 9.42 28.86 9.88Q28.25 10.34 28.25 11.10L28.25 11.10L28.25 14.42Q28.25 15.24 28.86 15.68Q29.47 16.12 30.39 16.12ZM43.93 18L43.93 16.26L43.83 16.26Q43.69 16.66 43.46 17.01Q43.23 17.36 42.88 17.64Q42.53 17.92 42.04 18.08Q41.55 18.24 40.91 18.24L40.91 18.24Q39.29 18.24 38.43 17.18Q37.57 16.12 37.57 14.16L37.57 14.16L37.57 7.56L40.13 7.56L40.13 13.90Q40.13 14.98 40.55 15.55Q40.97 16.12 41.89 16.12L41.89 16.12Q42.27 16.12 42.64 16.02Q43.01 15.92 43.29 15.71Q43.57 15.50 43.75 15.19Q43.93 14.88 43.93 14.46L43.93 14.46L43.93 7.56L46.49 7.56L46.49 18L43.93 18ZM52.87 18.24L52.87 18.24Q51.37 18.24 50.35 17.73Q49.33 17.22 48.55 16.32L48.55 16.32L50.11 14.80Q50.69 15.46 51.38 15.84Q52.07 16.22 52.97 16.22L52.97 16.22Q53.89 16.22 54.30 15.90Q54.71 15.58 54.71 15.02L54.71 15.02Q54.71 14.56 54.42 14.29Q54.13 14.02 53.43 13.92L53.43 13.92L52.39 13.78Q50.69 13.56 49.80 12.81Q48.91 12.06 48.91 10.62L48.91 10.62Q48.91 9.86 49.19 9.25Q49.47 8.64 49.99 8.21Q50.51 7.78 51.24 7.55Q51.97 7.32 52.87 7.32L52.87 7.32Q53.63 7.32 54.22 7.43Q54.81 7.54 55.29 7.75Q55.77 7.96 56.17 8.27Q56.57 8.58 56.95 8.96L56.95 8.96L55.45 10.46Q54.99 9.98 54.35 9.66Q53.71 9.34 52.95 9.34L52.95 9.34Q52.11 9.34 51.74 9.64Q51.37 9.94 51.37 10.42L51.37 10.42Q51.37 10.94 51.68 11.21Q51.99 11.48 52.73 11.60L52.73 11.60L53.79 11.74Q57.17 12.22 57.17 14.82L57.17 14.82Q57.17 15.58 56.86 16.21Q56.55 16.84 55.99 17.29Q55.43 17.74 54.64 17.99Q53.85 18.24 52.87 18.24ZM59.43 18L59.43 3.20L61.99 3.20L61.99 12.12L62.09 12.12L63.47 10.24L65.81 7.56L68.71 7.56L65.11 11.60L69.09 18L66.05 18L63.37 13.32L61.99 14.82L61.99 18L59.43 18Z";

export interface WordmarkProps {
  height?: number;
  label?: string;
  decorative?: boolean;
  className?: string;
}

export function Wordmark({
  height = WORDMARK_VIEWBOX_HEIGHT,
  label = "dopusk",
  decorative = false,
  className,
}: WordmarkProps) {
  const width =
    Math.round(((height * WORDMARK_VIEWBOX_WIDTH) / WORDMARK_VIEWBOX_HEIGHT) * 100) / 100;
  const content = (
    <>
      <g transform="translate(-2.612 1.459) scale(0.5804)">
        <rect x="19" y="3" width="8.5" height="4" fill="var(--accent)" />
        <rect x="19" y="10" width="6.5" height="4" fill="var(--accent)" />
        <path d={WORDMARK_SIGN_PATH} fill="var(--ink)" />
      </g>
      <path d={WORDMARK_TEXT_PATH} fill="var(--ink)" />
    </>
  );

  if (decorative) {
    return (
      <svg
        width={width}
        height={height}
        viewBox={`0 0 ${WORDMARK_VIEWBOX_WIDTH} ${WORDMARK_VIEWBOX_HEIGHT}`}
        fill="none"
        className={className}
        style={{ flex: "none", display: "block" }}
        aria-hidden="true"
      >
        {content}
      </svg>
    );
  }

  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${WORDMARK_VIEWBOX_WIDTH} ${WORDMARK_VIEWBOX_HEIGHT}`}
      fill="none"
      className={className}
      style={{ flex: "none", display: "block" }}
      role="img"
      aria-label={label}
    >
      <title>{label}</title>
      {content}
    </svg>
  );
}
