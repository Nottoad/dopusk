import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { SafeMarkdown } from "../../src/lib/markdown/SafeMarkdown";

afterEach(cleanup);

it("renders raw HTML and image syntax as text", () => {
  const { container } = render(
    <SafeMarkdown text="<em>Raw HTML</em> ![Image](https://example.com/image.png)" />,
  );
  expect(container.querySelector("em, img")).toBeNull();
  expect(container.textContent).toContain("<em>Raw HTML</em>");
  expect(container.textContent).toContain("![Image]");
});

it("only links to absolute HTTP and HTTPS URLs", () => {
  render(
    <SafeMarkdown
      text={[
        "1. [Guide](https://example.com/guide)",
        "2. [Reference](http://example.com/reference)",
        "3. [Script](javascript:void(0))",
        "4. [Data](data:text/html,test)",
        "5. [Relative](//example.com/docs)",
      ].join("\n")}
    />,
  );
  expect(screen.getAllByRole("listitem")).toHaveLength(5);
  expect(screen.getAllByRole("link").map((link) => link.getAttribute("href"))).toEqual([
    "https://example.com/guide",
    "http://example.com/reference",
  ]);
  expect(screen.getByText("Script").tagName).toBe("LI");
  expect(screen.getByRole("link", { name: "Guide" }).getAttribute("rel")).toBe(
    "noopener noreferrer nofollow",
  );
});
