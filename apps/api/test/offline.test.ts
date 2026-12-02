import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { blockOutboundNetwork, isLoopbackUrl } from "./offline";

const blocked = blockOutboundNetwork();
const takeBlocked = (): string[] => blocked.splice(0);

let okHits = 0;
let hub: ReturnType<typeof Bun.serve>;

const hubUrl = (path: string, host = "127.0.0.1"): string => `http://${host}:${hub.port}${path}`;
const redirectTo = (target: string, status = 302): string =>
  hubUrl(`/to?status=${status}&url=${encodeURIComponent(target)}`);

beforeAll(() => {
  hub = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    async fetch(req) {
      const url = new URL(req.url);
      switch (url.pathname) {
        case "/to":
          return Response.redirect(
            url.searchParams.get("url") ?? "",
            Number(url.searchParams.get("status")),
          );
        case "/loop":
          return Response.redirect(url.href, 302);
        case "/echo":
          return new Response(`${req.method}:${await req.text()}`);
        default:
          okHits += 1;
          return new Response("reached");
      }
    },
  });
});

afterAll(async () => {
  await hub.stop(true);
});

describe("isLoopbackUrl", () => {
  it.each([
    "http://127.0.0.1:3000",
    "http://127.255.255.254",
    "http://127.1",
    "http://2130706433",
    "http://[::1]:8080",
    "http://localhost",
  ])("treats %s as loopback", (address) => {
    expect(isLoopbackUrl(new URL(address))).toBe(true);
  });

  it.each([
    "http://0.0.0.0",
    "http://192.0.2.1",
    "http://198.51.100.7",
    "http://[::2]",
    "http://localhost.example.com",
    "http://127.0.0.1.example.com",
  ])("does not treat %s as loopback", (address) => {
    expect(isLoopbackUrl(new URL(address))).toBe(false);
  });
});

describe("offline guard", () => {
  it("refuses a direct request to an external host", async () => {
    await expect(fetch("https://external.invalid/")).rejects.toThrow(
      "Outbound network is blocked in api tests: https://external.invalid",
    );
    expect(takeBlocked()).toEqual(["https://external.invalid"]);
  });

  it("refuses a redirect hop to an external host", async () => {
    await expect(fetch(redirectTo("https://external.invalid/"))).rejects.toThrow(
      "Outbound network is blocked in api tests: https://external.invalid",
    );
    expect(takeBlocked()).toEqual(["https://external.invalid"]);
  });

  it("refuses a redirect hop to a local address outside loopback before connecting", async () => {
    const before = okHits;
    const target = `http://0.0.0.0:${hub.port}/`;
    await expect(fetch(redirectTo(target))).rejects.toThrow(
      `Outbound network is blocked in api tests: http://0.0.0.0:${hub.port}`,
    );
    expect(okHits).toBe(before);
    expect(takeBlocked()).toEqual([`http://0.0.0.0:${hub.port}`]);
  });

  it("refuses a redirect hop to the IdP without counting it as a violation", async () => {
    await expect(fetch(redirectTo("https://idp.example.com/realms/main"))).rejects.toThrow(
      "Outbound network is blocked in api tests: https://idp.example.com",
    );
    expect(takeBlocked()).toEqual([]);
  });

  it("follows redirect hops that stay on loopback", async () => {
    const response = await fetch(redirectTo(hubUrl("/", "127.1")));
    expect(await response.text()).toBe("reached");
    expect(response.redirected).toBe(true);
    expect(response.url).toBe(hubUrl("/"));
  });

  it("applies the fetch redirect rules to method and body", async () => {
    const init = { method: "POST", body: "payload" };
    const kept = await fetch(redirectTo(hubUrl("/echo"), 307), init);
    expect(await kept.text()).toBe("POST:payload");
    const dropped = await fetch(redirectTo(hubUrl("/echo"), 303), init);
    expect(await dropped.text()).toBe("GET:");
  });

  it("hands a redirect to the caller untouched when it asked for manual handling", async () => {
    const target = "https://external.invalid/";
    const response = await fetch(redirectTo(target), { redirect: "manual" });
    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toBe(target);
    expect(takeBlocked()).toEqual([]);
  });

  it("gives up on a redirect loop", async () => {
    await expect(fetch(hubUrl("/loop"))).rejects.toThrow("Too many redirects");
  });
});
