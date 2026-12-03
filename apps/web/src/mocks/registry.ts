import { adminDevHandlers } from "./adminHandlers";
import { approvalsDevHandlers } from "./approvals";
import { createAuditMockHandlers } from "./auditHandlers";
import { createCatalogAdminMock } from "./catalogAdmin";
import { createCatalogMockHandlers } from "./catalogHandlers";
import { getMockController } from "./controller";
import { createDemoMockHandlers } from "./demoHandlers";
import { createDriftDevHandlers } from "./driftHandlers";
import { hierarchyMockHandlers } from "./hierarchyHandlers";
import { kubernetesMockHandlers } from "./kubernetes";
import { createMetricsMockHandlers } from "./metrics";
import { createMyAccessMock } from "./myAccessHandlers";
import { devPeopleHandlers } from "./people";
import { requestsDevHandlers, saveCreatedRequest } from "./requestsHandlers";
import { createResourceCardDevHandlers } from "./resourceCardHandlers";
import { sessionDevHandlers } from "./sessionHandlers";
import { setupDevHandlers } from "./setup";
import { usersStatefulHandlers } from "./users";

const catalogAdminMock = createCatalogAdminMock();
const myAccessMock = createMyAccessMock(catalogAdminMock.getEntitlement);

// Order matters: a handler returning undefined falls through to the next section sharing its route.
export const browserMockHandlers = [
  ...approvalsDevHandlers,
  ...createDriftDevHandlers(),
  ...hierarchyMockHandlers,
  ...kubernetesMockHandlers,
  ...catalogAdminMock.handlers,
  ...adminDevHandlers,
  ...devPeopleHandlers,
  ...createCatalogMockHandlers(
    catalogAdminMock.getEntitlement,
    saveCreatedRequest,
    myAccessMock.getKubernetesGrant,
  ),
  ...requestsDevHandlers,
  ...createResourceCardDevHandlers({ getAdminEntitlement: catalogAdminMock.getEntitlement }),
  ...createAuditMockHandlers(),
  ...createMetricsMockHandlers(),
  ...myAccessMock.handlers,
  ...sessionDevHandlers,
  ...setupDevHandlers,
  ...usersStatefulHandlers,
  ...getMockController().handlers, // last: answers what the sections above left unanswered
];

export const demoMockHandlers = createDemoMockHandlers(
  browserMockHandlers.filter(
    (handler) => handler !== getMockController().handlerMap["systems.icon"],
  ),
);
