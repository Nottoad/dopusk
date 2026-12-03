import { adminDevHandlers } from "./adminHandlers";
import { approvalsDevHandlers } from "./approvals";
import { createAuditMockHandlers } from "./auditHandlers";
import { createCatalogAdminMock } from "./catalogAdmin";
import { createCatalogMockHandlers } from "./catalogHandlers";
import { getMockController } from "./controller";
import { createDemoMockHandlers } from "./demoHandlers";
import { createDriftDevHandlers } from "./driftHandlers";
import { createMetricsMockHandlers } from "./metrics";
import { createMyAccessMockHandlers } from "./myAccessHandlers";
import { devPeopleHandlers } from "./people";
import { requestsDevHandlers, saveCreatedRequest } from "./requestsHandlers";
import { createResourceCardDevHandlers } from "./resourceCardHandlers";
import { sessionDevHandlers } from "./sessionHandlers";
import { setupDevHandlers } from "./setup";
import { sshCaAccess, sshHistoryFilterAccess } from "./sshHandlers";
import { usersStatefulHandlers } from "./users";

const catalogAdminMock = createCatalogAdminMock();
const { "ssh.create": sshRequestMock, ...fallbackMocks } = getMockController().handlerMap;

// Order matters: a handler returning undefined falls through to the next section sharing its route.
export const browserMockHandlers = [
  ...approvalsDevHandlers,
  ...createDriftDevHandlers(),
  ...catalogAdminMock.handlers,
  ...adminDevHandlers,
  ...devPeopleHandlers,
  ...createCatalogMockHandlers(catalogAdminMock.getEntitlement, saveCreatedRequest),
  ...requestsDevHandlers,
  ...createResourceCardDevHandlers({ getAdminEntitlement: catalogAdminMock.getEntitlement }),
  ...createAuditMockHandlers(),
  ...createMetricsMockHandlers(),
  ...createMyAccessMockHandlers(catalogAdminMock.getEntitlement),
  ...sessionDevHandlers,
  ...setupDevHandlers,
  sshRequestMock,
  sshHistoryFilterAccess,
  sshCaAccess,
  ...usersStatefulHandlers,
  ...Object.values(fallbackMocks), // last: answers what the sections above left unanswered
];

export const demoMockHandlers = createDemoMockHandlers(
  browserMockHandlers.filter(
    (handler) => handler !== getMockController().handlerMap["systems.icon"],
  ),
);
