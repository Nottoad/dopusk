import { existsSync, readFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { blockAt, readmeDials } from "../social/readme-dial.ts";

const repoRoot = resolve(import.meta.dir, "../../..");

/** GitHub serves the picture from the repository: it stays small and loads nothing beside itself. */
const MAX_BYTES = 50 * 1024;
const SVG_NS = "http://www.w3.org/2000/svg";
/** Elements that load, link or run content. */
const ACTIVE = new Set([
  "script",
  "foreignObject",
  "iframe",
  "object",
  "embed",
  "image",
  "use",
  "a",
]);
/** Anything that reaches outside the file: a URL, a stylesheet import. */
const EXTERNAL = /\/\/|url\((?!\s*#)|@import/i;

interface Element {
  name: string;
  attrs: Map<string, string>;
}

interface TextNode {
  parent: string;
  value: string;
}

/** One tag of the generated markup: elements only, double-quoted attributes without `<` inside. */
const TAG = /<(\/?)([A-Za-z][\w.:-]*)((?:\s+[A-Za-z_.:-]+="[^"<]*")*)\s*(\/?)>/y;
const ATTR = /([A-Za-z_.:-]+)="([^"<]*)"/g;
/** An `&` that does not start an entity. */
const BAD_ENTITY = /&(?!(?:[A-Za-z]+|#\d+|#x[0-9A-Fa-f]+);)/;
const MOTION = /animation|@keyframes/;
const MOTION_BLOCK = /@media\s*\(prefers-reduced-motion:\s*no-preference\)\s*\{/;

/** Elements and text of a well-formed document; `errors` names the places where it is not. */
function parseXml(xml: string): { elements: Element[]; text: TextNode[]; errors: string[] } {
  const elements: Element[] = [];
  const text: TextNode[] = [];
  const errors: string[] = [];
  const stack: string[] = [];
  let at = 0;
  while (at < xml.length) {
    const lt = xml.indexOf("<", at);
    const chunk = xml.slice(at, lt < 0 ? xml.length : lt);
    if (BAD_ENTITY.test(chunk)) errors.push(`unescaped & at offset ${at}`);
    if (chunk.trim()) text.push({ parent: stack.at(-1) ?? "", value: chunk });
    if (lt < 0) break;
    TAG.lastIndex = lt;
    const tag = TAG.exec(xml);
    if (!tag) {
      errors.push(`malformed tag at offset ${lt}`);
      break;
    }
    const [, closing, name = "", attrText = "", selfClosing] = tag;
    at = TAG.lastIndex;
    if (closing) {
      const open = stack.pop();
      if (open !== name) errors.push(`</${name}> at offset ${lt} closes <${open ?? "nothing"}>`);
      continue;
    }
    const attrs = new Map<string, string>();
    for (const [, key = "", value = ""] of attrText.matchAll(ATTR)) {
      attrs.set(key, value);
      if (BAD_ENTITY.test(value)) errors.push(`unescaped & in ${name}@${key}`);
    }
    elements.push({ name, attrs });
    if (!selfClosing) stack.push(name);
  }
  for (const open of stack) errors.push(`<${open}> is not closed`);
  return { elements, text, errors };
}

/** The stylesheet without its reduced-motion block, or `null` when that block is missing or unbalanced. */
function withoutMotionBlock(style: string): string | null {
  const at = style.search(MOTION_BLOCK);
  if (at < 0) return null;
  try {
    return style.slice(0, at) + style.slice(at + blockAt(style, at).length);
  } catch {
    return null;
  }
}

function checkSvg(file: string, svg: string): string[] {
  const errors: string[] = [];
  const fail = (what: string) => errors.push(`${file}: ${what}`);
  const bytes = Buffer.byteLength(svg);
  if (bytes > MAX_BYTES) fail(`is ${bytes} B, more than ${MAX_BYTES} B`);

  const { elements, text, errors: xml } = parseXml(svg);
  for (const error of xml) fail(error);
  const root = elements[0];
  if (root?.name !== "svg" || root.attrs.get("xmlns") !== SVG_NS) {
    fail("the root is not <svg> in the SVG namespace");
  }
  for (const { name, attrs } of elements) {
    if (ACTIVE.has(name)) fail(`<${name}> is not allowed`);
    for (const [key, value] of attrs) {
      if (/^on/i.test(key)) fail(`${name}@${key} is an event handler`);
      if (EXTERNAL.test(value) && !(name === "svg" && key === "xmlns")) {
        fail(`${name}@${key} reaches outside the file`);
      }
    }
  }

  const style = text
    .filter((t) => t.parent === "style")
    .map((t) => t.value)
    .join("\n");
  if (EXTERNAL.test(style)) fail("the stylesheet reaches outside the file");
  // The dial moves only when the user allows it: nothing animated outside the reduced-motion block.
  const still = withoutMotionBlock(style);
  if (still === null)
    fail("the prefers-reduced-motion: no-preference block is missing or unbalanced");
  else if (MOTION.test(still))
    fail("animation outside the prefers-reduced-motion: no-preference block");
  return errors;
}

/** The committed pictures: valid, self-contained, and the ones the site sources build. */
export function checkReadmeDials(dir: string = resolve(repoRoot, "docs/screens/readme")): string[] {
  const errors: string[] = [];
  const dials = readmeDials();
  for (const { file, svg } of dials) {
    const path = join(dir, file);
    const name = `docs/screens/readme/${file}`;
    if (!existsSync(path)) {
      errors.push(`${name} is missing: run \`bun run --cwd apps/site readme-dial\``);
      continue;
    }
    const committed = readFileSync(path, "utf8");
    errors.push(...checkSvg(name, committed));
    if (committed !== svg) {
      errors.push(
        `${name} differs from the site sources: run \`bun run --cwd apps/site readme-dial\``,
      );
    }
  }
  if (errors.length === 0) {
    console.log(`readme-dial: ${dials.length} pictures, ${relative(repoRoot, dir)}`);
  }
  return errors;
}

if (import.meta.main) {
  const errors = checkReadmeDials();
  for (const error of errors) console.error(error);
  if (errors.length > 0) process.exit(1);
}
