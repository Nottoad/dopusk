import type { SnapshotObject, SystemObjectsResponse } from "@dopusk/contract";
import { MOCK_NOW } from "@dopusk/contract/testing";
import { HttpResponse, http } from "msw";
import { getMockScenario } from "./controller";

const objects: SnapshotObject[] = [
  {
    kind: "group",
    externalId: "org:engineering",
    name: "Engineering organization",
    attrs: { webUrl: "https://github.example.com/engineering" },
    seenAt: MOCK_NOW,
  },
  {
    kind: "group",
    externalId: "team:engineering/platform",
    name: "Platform team",
    attrs: { webUrl: "https://github.example.com/orgs/engineering/teams/platform" },
    seenAt: MOCK_NOW,
  },
];

export const githubMockHandlers = [
  http.get("*/api/admin/systems/:code/objects", ({ params, request }) => {
    if (getMockScenario() !== "default" || params.code !== "github") return undefined;
    const url = new URL(request.url);
    const kind = url.searchParams.get("kind");
    const q = url.searchParams.get("q")?.trim().toLowerCase();
    return HttpResponse.json<SystemObjectsResponse>({
      items: objects.filter(
        (object) =>
          (!kind || object.kind === kind) &&
          (!q || object.name?.toLowerCase().includes(q) || object.externalId.includes(q)),
      ),
      nextCursor: null,
      snapshotAt: MOCK_NOW,
      snapshotMissing: false,
    });
  }),
];
