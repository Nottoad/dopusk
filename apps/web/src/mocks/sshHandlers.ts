import { ROUTES } from "@dopusk/contract";
import { createErrorEnvelope } from "@dopusk/contract/testing";
import { HttpResponse, http } from "msw";
import { getMockActor } from "./sessionHandlers";

function denyNonAdmin() {
  if (getMockActor().role !== "admin") {
    return HttpResponse.json(createErrorEnvelope("forbidden", {}, "admin_required"), {
      status: 403,
    });
  }
}

export const sshHistoryFilterAccess = http.get(`*${ROUTES["ssh.list"].path}`, ({ request }) => {
  const filters = new URL(request.url).searchParams;
  if (["person", "system", "serial"].some((key) => filters.get(key))) return denyNonAdmin();
});

export const sshCaAccess = http.get(`*${ROUTES["systems.sshCa"].path}`, denyNonAdmin);
