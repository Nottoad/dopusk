import {
  sealProfile,
  VPN_CONNECTOR_TYPE,
  VPN_PRIVATE_KEY_PLACEHOLDER,
} from "@dopusk/connector-vpn/schema";
import { ROUTES, sendVpnProfileBodySchema, type VpnGrantDevicesResponse } from "@dopusk/contract";
import { createErrorEnvelope, createMyGrant, MOCK_NOW } from "@dopusk/contract/testing";
import { HttpResponse, http } from "msw";
import { decodeBase64Url, deviceKeyFingerprint, encodeBase64Url } from "../lib/vpn/keys";
import { getMockActor } from "./sessionHandlers";

const FIXTURE_PUBLIC_KEY = "AQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQE=";
const demoGrant = createMyGrant({
  id: 117,
  status: "active",
  expiresAt: undefined,
  canExtend: false,
  canChangeLevel: false,
});

export const demoVpnGrant = {
  ...demoGrant,
  entitlement: {
    id: 117,
    code: "lab-tunnel",
    name: "Lab tunnel",
    approvalClass: "standard",
    term: { perpetual: true },
  },
  system: { code: "lab-vpn", name: "Lab VPN", mark: 11, connectorType: VPN_CONNECTOR_TYPE },
} satisfies typeof demoGrant;

const devices: VpnGrantDevicesResponse = {
  items: [],
  endpoint: {
    protocol: "wireguard",
    publicKey: FIXTURE_PUBLIC_KEY,
    listenPort: 51820,
    publicAddress: "vpn.example.test:51820",
    routes: ["192.0.2.0/24"],
  },
};

const profileTemplate = [
  "[Interface]",
  `PrivateKey = ${VPN_PRIVATE_KEY_PLACEHOLDER}`,
  "Address = 192.0.2.10/32",
  "",
  "[Peer]",
  `PublicKey = ${FIXTURE_PUBLIC_KEY}`,
  "AllowedIPs = 192.0.2.0/24",
  "Endpoint = vpn.example.test:51820",
  "",
].join("\n");

function vpnMockError(code: "not_found" | "validation", status: 404 | 422) {
  return HttpResponse.json(
    createErrorEnvelope(code, {
      message: code === "not_found" ? "Pickup not found" : "Invalid VPN profile order",
    }),
    { status },
  );
}

export function createVpnDownloadMockHandlers() {
  let nextId = 20_000;
  const tasks = new Map<number, { personId: number; download: boolean; polled: boolean }>();
  const pickups = new Map<number, string>();
  const url = (key: keyof typeof ROUTES) => `*${ROUTES[key].path}`;

  return [
    http.get(url("vpn.grantDevices"), ({ params }) => {
      if (Number(params.id) !== demoVpnGrant.id) return;
      return HttpResponse.json(devices);
    }),
    http.post(url("vpn.sendProfile"), async ({ params, request }) => {
      if (Number(params.id) !== demoVpnGrant.id) return;
      const body = sendVpnProfileBodySchema.safeParse(await request.json().catch(() => undefined));
      if (!body.success) return vpnMockError("validation", 422);
      const taskId = nextId++;
      const personId = getMockActor().person.id;
      const download = body.data?.delivery === "download";
      if (body.data?.delivery === "download") {
        try {
          const sealed = await sealProfile(
            profileTemplate,
            decodeBase64Url(body.data.recipientKey),
            {
              deviceId: String(taskId),
              grantId: String(demoVpnGrant.id),
              taskId: String(taskId),
              personId: String(personId),
              deviceKeyFingerprint: await deviceKeyFingerprint(
                decodeBase64Url(body.data.devicePublicKey),
              ),
            },
          );
          pickups.set(taskId, encodeBase64Url(sealed));
        } catch {
          return vpnMockError("validation", 422);
        }
      }
      tasks.set(taskId, { personId, download, polled: false });
      return HttpResponse.json({ taskId }, { status: 202 });
    }),
    http.get(url("tasks.get"), ({ params }) => {
      const id = Number(params.id);
      const task = tasks.get(id);
      if (!task) return;
      if (task.personId !== getMockActor().person.id) return vpnMockError("not_found", 404);
      const done = task.polled;
      task.polled = true;
      return HttpResponse.json({
        id,
        operation: "issue_vpn_profile",
        status: done ? "done" : "queued",
        attempts: done ? 1 : 0,
        createdAt: MOCK_NOW,
        ...(done
          ? { finishedAt: MOCK_NOW, result: task.download ? { deviceId: String(id) } : undefined }
          : {}),
      });
    }),
    http.post(url("vpn.pickupProfile"), ({ params }) => {
      const id = Number(params.id);
      const task = tasks.get(id);
      if (!task) return;
      const sealed = pickups.get(id);
      if (!sealed || !task.polled || task.personId !== getMockActor().person.id) {
        return vpnMockError("not_found", 404);
      }
      pickups.delete(id);
      return HttpResponse.json({ sealed }, { headers: { "Cache-Control": "no-store" } });
    }),
  ];
}
