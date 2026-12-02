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

function parseSvgAttributes(rawAttrs: string): Record<string, unknown> {
  const props: Record<string, unknown> = {};
  const attrRe = /([a-zA-Z0-9_-]+)="([^"]*)"/g;
  for (const match of rawAttrs.matchAll(attrRe)) {
    const name = match[1];
    const value = match[2];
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

export type StateIllustrationName = Extract<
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
