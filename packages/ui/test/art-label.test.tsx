import { expect, it } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import {
  avatar,
  connectorMark,
  featureMark,
  heroArt,
  stateArt,
  stepMark,
  systemMark,
} from "../src/art/dopusk-art";
import { Avatar } from "../src/components/Art";

const NAME = 'Ann"><text>ADMIN</text><rect fill="red"';

const decode = (s: string) =>
  s
    .replaceAll("&quot;", '"')
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&amp;", "&");
const ariaLabel = (markup: string) => markup.match(/ aria-label="([^"]*)"/)?.[1] ?? "";
const withoutLabel = (markup: string) => markup.replace(/ aria-label="[^"]*"/, "");

it("renders an avatar whose label contains markup or entities as text only", () => {
  const benign = withoutLabel(renderToStaticMarkup(<Avatar seed="person" label="Ann" />));
  for (const label of [NAME, "Ann & Bob", "Ann &amp; Bob"]) {
    const html = renderToStaticMarkup(<Avatar seed="person" label={label} />);
    expect(decode(ariaLabel(html))).toBe(label);
    expect(withoutLabel(html)).toBe(benign);
  }
});

it("escapes the label of every mark that takes one", () => {
  const marks = {
    avatar: (label: string) => avatar("person", { label }),
    systemMark: (label: string) => systemMark("Grafana", { label }),
    stateArt: (label: string) => stateArt("empty", { label }),
    stepMark: (label: string) => stepMark("request", { label }),
    featureMark: (label: string) => featureMark("audit", { label }),
    connectorMark: (label: string) => connectorMark("keycloak", { label }),
    heroArt: (label: string) => heroArt({ label }),
  };
  for (const render of Object.values(marks)) {
    const markup = render(NAME);
    expect(decode(ariaLabel(markup))).toBe(NAME);
    expect(withoutLabel(markup)).toBe(withoutLabel(render("Ann")));
  }
});
