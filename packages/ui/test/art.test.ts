import { describe, expect, it } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  ART_CSS,
  AVATAR_PALETTE,
  avatar,
  pickSystemGlyph,
  STATE_NAMES,
  SYSTEM_GLYPHS,
  stateArt,
  systemMark,
} from "../src/art/dopusk-art";

function extractNormalizedMotif(svg: string, ptColor: string): string {
  const match = svg.match(/<g transform="rotate\(\d+ 16 16\)">.*?<\/g>/);
  expect(match?.[0]).toBeDefined();
  return (match?.[0] ?? "").replaceAll(ptColor, "PT");
}

describe("dopusk-art", () => {
  it("produces identical deterministic avatar colors and pattern for the same login across sizes and themes", () => {
    const sizes = [24, 32, 40, 56] as const;
    const baseline = avatar("elena.sokolova", { size: 32, theme: "vars" });
    expect(baseline).toContain("var(--av");
    expect(baseline).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);

    const paletteMatch = baseline.match(/var\(--av(\d+)-bg\)/);
    expect(paletteMatch?.[1]).toBeDefined();
    const paletteIdx = paletteMatch?.[1];
    const expectedPalette = AVATAR_PALETTE[Number(paletteIdx)];
    expect(expectedPalette).toBeDefined();
    if (!expectedPalette) return;

    const motifMatch = baseline.match(/rotate\((\d+) 16 16\)/);
    expect(motifMatch?.[1]).toBeDefined();
    const baselineMotif = extractNormalizedMotif(baseline, `var(--av${paletteIdx}-pt)`);

    for (const size of sizes) {
      const varsSvg = avatar("elena.sokolova", { size, theme: "vars" });
      expect(varsSvg).toContain(`width="${size}"`);
      expect(varsSvg).toContain(`var(--av${paletteIdx}-bg)`);
      expect(varsSvg).toContain(`var(--av${paletteIdx}-pt)`);
      expect(varsSvg).toContain(`var(--av${paletteIdx}-fg)`);
      expect(varsSvg).toContain(`rotate(${motifMatch?.[1]} 16 16)`);
      expect(extractNormalizedMotif(varsSvg, `var(--av${paletteIdx}-pt)`)).toBe(baselineMotif);

      const lightSvg = avatar("elena.sokolova", { size, theme: "light" });
      const darkSvg = avatar("elena.sokolova", { size, theme: "dark" });
      expect(lightSvg).toContain(expectedPalette.light[0]);
      expect(lightSvg).toContain(expectedPalette.light[1]);
      expect(lightSvg).toContain(expectedPalette.light[2]);
      expect(lightSvg).toContain(`rotate(${motifMatch?.[1]} 16 16)`);
      expect(extractNormalizedMotif(lightSvg, expectedPalette.light[1])).toBe(baselineMotif);

      expect(darkSvg).toContain(expectedPalette.dark[0]);
      expect(darkSvg).toContain(expectedPalette.dark[1]);
      expect(darkSvg).toContain(expectedPalette.dark[2]);
      expect(darkSvg).toContain(`rotate(${motifMatch?.[1]} 16 16)`);
      expect(extractNormalizedMotif(darkSvg, expectedPalette.dark[1])).toBe(baselineMotif);
    }

    expect(avatar("elena.sokolova", { size: 32, theme: "vars" })).toBe(baseline);
  });

  it("renders direction B state illustrations using CSS tokens only", () => {
    for (const name of STATE_NAMES) {
      const svgLarge = stateArt(name, { dir: "B", theme: "vars", size: "l" });
      const svgSmall = stateArt(name, { dir: "B", theme: "vars", size: "s" });
      expect(svgLarge).toContain('width="128" height="96"');
      expect(svgSmall).toContain('width="64" height="48"');
      expect(svgLarge).toContain('aria-hidden="true"');
      expect(svgLarge).not.toContain("#");
    }
    const emptyArt = stateArt("empty", { dir: "B", theme: "vars", size: "l" });
    expect(emptyArt).toContain("var(--art-tint)");
    expect(emptyArt).toContain("var(--accent)");
  });

  it("renders 12 system marks with tokens only and resolves unique glyphs", () => {
    const marks = new Set<string>();
    for (let g = 0; g < SYSTEM_GLYPHS; g += 1) {
      const svg = systemMark("Grafana", { glyph: g, theme: "vars" });
      expect(svg).toContain("var(--sunken)");
      expect(svg).toContain("var(--ink)");
      expect(svg).not.toContain("#");
      marks.add(svg);
    }
    expect(marks.size).toBe(SYSTEM_GLYPHS);

    const first = pickSystemGlyph("Grafana", []);
    const second = pickSystemGlyph("Grafana", [first]);
    expect(second).toBe((first + 1) % SYSTEM_GLYPHS);
    expect(ART_CSS).toContain("--art-tint");
  });

  it("has zero external package dependencies in dopusk-art.ts", () => {
    const src = readFileSync(join(import.meta.dir, "../src/art/dopusk-art.ts"), "utf8");
    expect(src).not.toMatch(/^\s*import\s+/m);
  });
});
