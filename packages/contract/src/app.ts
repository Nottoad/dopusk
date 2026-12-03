import { toOpenAPISchema } from "@elysiajs/openapi";
import { Elysia } from "elysia";
import { z } from "zod";
import {
  errorEnvelopeSchema,
  NOT_IMPLEMENTED_ENVELOPE,
  type TaskAccepted,
  taskAcceptedSchema,
} from "./common";
import {
  type AuditListQuery,
  type AuditListResponse,
  auditListQuerySchema,
  auditListResponseSchema,
  type MetricsReportQuery,
  type MetricsReportResponse,
  metricsReportQuerySchema,
  metricsReportResponseSchema,
} from "./schemas/audit";
import {
  type AuthProviderResponse,
  authProviderResponseSchema,
  type MeResponse,
  meResponseSchema,
  type TaskResponse,
  taskParamsSchema,
  taskResponseSchema,
  type UpdateMeBody,
  updateMeBodySchema,
} from "./schemas/auth";
import {
  type AdminCatalogListQuery,
  type AdminCatalogListResponse,
  type AdminCatalogTagsQuery,
  type AdminEntitlementDetail,
  adminCatalogListQuerySchema,
  adminCatalogListResponseSchema,
  adminCatalogTagsQuerySchema,
  adminEntitlementDetailSchema,
  adminEntitlementParamsSchema,
  type CatalogDetail,
  type CatalogListQuery,
  type CatalogListResponse,
  type CatalogTagsQuery,
  type CatalogTagsResponse,
  type CreateEntitlementBody,
  catalogDetailSchema,
  catalogGetParamsSchema,
  catalogListQuerySchema,
  catalogListResponseSchema,
  catalogTagsQuerySchema,
  catalogTagsResponseSchema,
  createEntitlementBodySchema,
  type DeleteEntitlementResponse,
  deleteEntitlementResponseSchema,
  type EntitlementHoldersResponse,
  type EntitlementOwnersResponse,
  entitlementHoldersParamsSchema,
  entitlementHoldersQuerySchema,
  entitlementHoldersResponseSchema,
  entitlementOwnersResponseSchema,
  type RetireEntitlementResponse,
  type RevisionBody,
  retireEntitlementResponseSchema,
  revisionBodySchema,
  type SetOwnersBody,
  type SystemOwnersResponse,
  type SystemsListResponse,
  setOwnersBodySchema,
  systemCodeParamsSchema,
  systemOwnersResponseSchema,
  systemsListResponseSchema,
  type UpdateEntitlementBody,
  updateEntitlementBodySchema,
} from "./schemas/catalog";
import {
  type DriftAcceptResponse,
  type DriftListQuery,
  type DriftListResponse,
  driftAcceptResponseSchema,
  driftIdParamsSchema,
  driftListQuerySchema,
  driftListResponseSchema,
  externalAccountIdParamsSchema,
  type LinkExternalAccountBody,
  linkExternalAccountBodySchema,
  type ReconcileRunsQuery,
  type ReconcileRunsResponse,
  type ReconcileSummaryResponse,
  reconcileRunsQuerySchema,
  reconcileRunsResponseSchema,
  reconcileSummaryResponseSchema,
} from "./schemas/drift";
import {
  type ExtendGrantBody,
  extendGrantBodySchema,
  type GrantsMineQuery,
  type GrantsMineResponse,
  grantIdParamsSchema,
  grantsMineQuerySchema,
  grantsMineResponseSchema,
  type RevokeGrantBody,
  type RevokeGrantResponse,
  revokeGrantBodySchema,
  revokeGrantResponseSchema,
} from "./schemas/grants";
import {
  type ImportGroupsApplyBody,
  type ImportGroupsApplyResponse,
  type ImportGroupsPreviewQuery,
  type ImportGroupsPreviewResponse,
  type ImportMembersApplyBody,
  type ImportMembersApplyResponse,
  type ImportMembersPreviewQuery,
  type ImportMembersPreviewResponse,
  importGroupsApplyBodySchema,
  importGroupsApplyResponseSchema,
  importGroupsPreviewQuerySchema,
  importGroupsPreviewResponseSchema,
  importMembersApplyBodySchema,
  importMembersApplyQuerySchema,
  importMembersApplyResponseSchema,
  importMembersPreviewQuerySchema,
  importMembersPreviewResponseSchema,
} from "./schemas/import";
import {
  type ExternalAccount,
  externalAccountSchema,
  type OffboardBody,
  type OffboardRetryResponse,
  type OnboardingCheckQuery,
  type OnboardingCheckResponse,
  type OnboardingCreateBody,
  offboardBodySchema,
  offboardRetryResponseSchema,
  onboardingCheckQuerySchema,
  onboardingCheckResponseSchema,
  onboardingCreateBodySchema,
  onboardingRetryParamsSchema,
  type PeopleListQuery,
  type PeopleListResponse,
  type PersonCard,
  type PersonDirectoryItem,
  peopleListQuerySchema,
  peopleListResponseSchema,
  personCardSchema,
  personDirectoryItemSchema,
  personIdParamsSchema,
  type ReactivatePersonResponse,
  reactivatePersonResponseSchema,
  type UpdatePersonBody,
  updatePersonBodySchema,
} from "./schemas/people";
import {
  type ApprovalsDecidedResponse,
  type ApprovalsListResponse,
  approvalsDecidedResponseSchema,
  approvalsListQuerySchema,
  approvalsListResponseSchema,
  type CancelCommentBody,
  type CreateRequestBody,
  cancelCommentBodySchema,
  createRequestBodySchema,
  type ItemDecisionBody,
  type ItemDecisionResponse,
  itemDecisionBodySchema,
  itemDecisionResponseSchema,
  type RequestDetail,
  type RequestItemDetail,
  type RequestsListQuery,
  type RequestsListResponse,
  requestDetailSchema,
  requestIdParamsSchema,
  requestItemDetailSchema,
  requestItemIdParamsSchema,
  requestsListQuerySchema,
  requestsListResponseSchema,
} from "./schemas/requests";
import {
  type AdminSettingsResponse,
  adminSettingsResponseSchema,
  type EffectiveSettingsResponse,
  effectiveSettingsResponseSchema,
  type UpdateAdminSettingsBody,
  type UpdateAdminSettingsResponse,
  updateAdminSettingsBodySchema,
  updateAdminSettingsResponseSchema,
} from "./schemas/settings";
import {
  type CompleteSetupResponse,
  completeSetupResponseSchema,
  type SetupStateResponse,
  setupStateResponseSchema,
} from "./schemas/setup";
import {
  type AdminSystemsListResponse,
  adminSystemsListResponseSchema,
  type SystemObjectsQuery,
  type SystemObjectsResponse,
  systemObjectsQuerySchema,
  systemObjectsResponseSchema,
} from "./schemas/systems";
import {
  type AdminUser,
  type AdminUsersListQuery,
  type AdminUsersListResponse,
  adminUserIdParamsSchema,
  adminUserSchema,
  adminUsersListQuerySchema,
  adminUsersListResponseSchema,
  type BanUserBody,
  banUserBodySchema,
  type MySessionsResponse,
  mySessionsResponseSchema,
  type RevokeSessionsResponse,
  revokeSessionsResponseSchema,
  type UnbanUserBody,
  type UserSessionsResponse,
  unbanUserBodySchema,
  userSessionsResponseSchema,
} from "./schemas/users";

interface HandlerBaseContext {
  request: Request;
  headers: Record<string, string | undefined>;
}

type RouteHandler<TCtx extends HandlerBaseContext, TRes> = (ctx: TCtx) => TRes | Promise<TRes>;

// Elysia validates the DTO against the response schema and passes a raw `Response` as is.
type RouteHandlerWithRawResponse<TCtx extends HandlerBaseContext, TRes> = (
  ctx: TCtx,
) => TRes | Promise<TRes> | Response | Promise<Response>;

export interface ContractHandlers {
  "auth.provider"?: RouteHandler<HandlerBaseContext, AuthProviderResponse>;
  "auth.handler"?: RouteHandler<HandlerBaseContext, Response>;
  "me.get"?: RouteHandler<HandlerBaseContext, MeResponse>;
  "me.update"?: RouteHandler<HandlerBaseContext & { body: UpdateMeBody }, MeResponse>;
  "me.sessions"?: RouteHandler<HandlerBaseContext, MySessionsResponse>;
  "me.revokeSession"?: RouteHandler<
    HandlerBaseContext & { params: { id: string } },
    RevokeSessionsResponse
  >;
  "me.revokeOtherSessions"?: RouteHandler<HandlerBaseContext, RevokeSessionsResponse>;
  "tasks.get"?: RouteHandler<HandlerBaseContext & { params: { id: number } }, TaskResponse>;

  "catalog.list"?: RouteHandler<
    HandlerBaseContext & { query: CatalogListQuery },
    CatalogListResponse
  >;
  "catalog.tags"?: RouteHandler<
    HandlerBaseContext & { query: CatalogTagsQuery },
    CatalogTagsResponse
  >;
  "catalog.get"?: RouteHandler<HandlerBaseContext & { params: { id: number } }, CatalogDetail>;
  "entitlements.holders"?: RouteHandler<
    HandlerBaseContext & {
      params: { id: number };
      query: z.infer<typeof entitlementHoldersQuerySchema>;
    },
    EntitlementHoldersResponse
  >;
  "adminCatalog.list"?: RouteHandler<
    HandlerBaseContext & { query: AdminCatalogListQuery },
    AdminCatalogListResponse
  >;
  "adminCatalog.tags"?: RouteHandler<
    HandlerBaseContext & { query: AdminCatalogTagsQuery },
    CatalogTagsResponse
  >;
  "adminEntitlements.get"?: RouteHandler<
    HandlerBaseContext & { params: { id: number } },
    AdminEntitlementDetail
  >;
  "adminEntitlements.create"?: RouteHandler<
    HandlerBaseContext & { body: CreateEntitlementBody },
    AdminEntitlementDetail
  >;
  "adminEntitlements.update"?: RouteHandler<
    HandlerBaseContext & { params: { id: number }; body: UpdateEntitlementBody },
    AdminEntitlementDetail
  >;
  "adminEntitlements.retire"?: RouteHandler<
    HandlerBaseContext & { params: { id: number }; body: RevisionBody },
    RetireEntitlementResponse
  >;
  "adminEntitlements.restore"?: RouteHandler<
    HandlerBaseContext & { params: { id: number }; body: RevisionBody },
    AdminEntitlementDetail
  >;
  "adminEntitlements.delete"?: RouteHandler<
    HandlerBaseContext & { params: { id: number } },
    DeleteEntitlementResponse
  >;
  "adminEntitlements.apply"?: RouteHandler<
    HandlerBaseContext & { params: { id: number } },
    TaskAccepted
  >;
  "adminEntitlements.setOwners"?: RouteHandler<
    HandlerBaseContext & { params: { id: number }; body: SetOwnersBody },
    EntitlementOwnersResponse
  >;
  "adminSystems.setOwners"?: RouteHandler<
    HandlerBaseContext & { params: { code: string }; body: SetOwnersBody },
    SystemOwnersResponse
  >;
  "systems.list"?: RouteHandler<HandlerBaseContext, SystemsListResponse>;
  "systems.icon"?: RouteHandler<HandlerBaseContext & { params: { code: string } }, Response>;

  "requests.create"?: RouteHandler<HandlerBaseContext & { body: CreateRequestBody }, RequestDetail>;
  "requests.list"?: RouteHandler<
    HandlerBaseContext & { query: RequestsListQuery },
    RequestsListResponse
  >;
  "requests.get"?: RouteHandler<HandlerBaseContext & { params: { id: number } }, RequestDetail>;
  "requests.cancel"?: RouteHandler<
    HandlerBaseContext & { params: { id: number }; body: CancelCommentBody },
    RequestDetail
  >;
  "requestItems.cancel"?: RouteHandler<
    HandlerBaseContext & { params: { id: number }; body: CancelCommentBody },
    RequestItemDetail
  >;
  "approvals.list"?: RouteHandler<
    HandlerBaseContext & { query: z.infer<typeof approvalsListQuerySchema> },
    ApprovalsListResponse
  >;
  "approvals.decided"?: RouteHandler<
    HandlerBaseContext & { query: z.infer<typeof approvalsListQuerySchema> },
    ApprovalsDecidedResponse
  >;
  "requestItems.decision"?: RouteHandler<
    HandlerBaseContext & { params: { id: number }; body: ItemDecisionBody },
    ItemDecisionResponse
  >;

  "grants.mine"?: RouteHandler<HandlerBaseContext & { query: GrantsMineQuery }, GrantsMineResponse>;
  "grants.revoke"?: RouteHandler<
    HandlerBaseContext & { params: { id: number }; body: RevokeGrantBody },
    RevokeGrantResponse
  >;
  "grants.extend"?: RouteHandler<
    HandlerBaseContext & { params: { id: number }; body: ExtendGrantBody },
    RequestDetail
  >;
  "grants.retry"?: RouteHandler<HandlerBaseContext & { params: { id: number } }, TaskAccepted>;
  "grants.close"?: RouteHandler<HandlerBaseContext & { params: { id: number } }, TaskAccepted>;

  "people.list"?: RouteHandler<HandlerBaseContext & { query: PeopleListQuery }, PeopleListResponse>;
  "adminPeople.update"?: RouteHandler<
    HandlerBaseContext & { params: { id: number }; body: UpdatePersonBody },
    PersonDirectoryItem
  >;
  "people.get"?: RouteHandler<HandlerBaseContext & { params: { id: number } }, PersonCard>;
  "people.reactivate"?: RouteHandler<
    HandlerBaseContext & { params: { id: number } },
    ReactivatePersonResponse
  >;
  "onboarding.create"?: RouteHandler<
    HandlerBaseContext & { body: OnboardingCreateBody },
    RequestDetail
  >;
  "onboarding.check"?: RouteHandler<
    HandlerBaseContext & { query: OnboardingCheckQuery },
    OnboardingCheckResponse
  >;
  "onboarding.retryAccount"?: RouteHandler<
    HandlerBaseContext & { params: { requestId: number } },
    TaskAccepted
  >;
  "people.resendInvite"?: RouteHandler<
    HandlerBaseContext & { params: { id: number } },
    TaskAccepted
  >;
  "people.offboard"?: RouteHandler<
    HandlerBaseContext & { params: { id: number }; body: OffboardBody },
    RequestDetail
  >;
  "people.offboardRetry"?: RouteHandler<
    HandlerBaseContext & { params: { id: number } },
    OffboardRetryResponse
  >;

  "adminUsers.list"?: RouteHandler<
    HandlerBaseContext & { query: AdminUsersListQuery },
    AdminUsersListResponse
  >;
  "adminUsers.sessions"?: RouteHandler<
    HandlerBaseContext & { params: { id: string } },
    UserSessionsResponse
  >;
  "adminUsers.grantAdmin"?: RouteHandler<
    HandlerBaseContext & { params: { id: string } },
    AdminUser
  >;
  "adminUsers.revokeAdmin"?: RouteHandler<
    HandlerBaseContext & { params: { id: string } },
    AdminUser
  >;
  "adminUsers.ban"?: RouteHandler<
    HandlerBaseContext & { params: { id: string }; body: BanUserBody },
    AdminUser
  >;
  "adminUsers.unban"?: RouteHandler<
    HandlerBaseContext & { params: { id: string }; body: UnbanUserBody },
    AdminUser
  >;
  "adminUsers.revokeSessions"?: RouteHandler<
    HandlerBaseContext & { params: { id: string } },
    RevokeSessionsResponse
  >;

  "adminSystems.list"?: RouteHandler<HandlerBaseContext, AdminSystemsListResponse>;
  "adminSystems.refresh"?: RouteHandler<
    HandlerBaseContext & { params: { code: string } },
    TaskAccepted
  >;
  "adminSystems.check"?: RouteHandler<
    HandlerBaseContext & { params: { code: string } },
    TaskAccepted
  >;
  "adminSystems.objects"?: RouteHandler<
    HandlerBaseContext & { params: { code: string }; query: SystemObjectsQuery },
    SystemObjectsResponse
  >;

  "import.groupsPreview"?: RouteHandler<
    HandlerBaseContext & { query: ImportGroupsPreviewQuery },
    ImportGroupsPreviewResponse
  >;
  "import.groupsApply"?: RouteHandler<
    HandlerBaseContext & { body: ImportGroupsApplyBody },
    ImportGroupsApplyResponse
  >;
  "import.membersPreview"?: RouteHandler<
    HandlerBaseContext & { query: ImportMembersPreviewQuery },
    ImportMembersPreviewResponse
  >;
  "import.membersApply"?: RouteHandlerWithRawResponse<
    HandlerBaseContext & {
      query: z.infer<typeof importMembersApplyQuerySchema>;
      body: ImportMembersApplyBody;
    },
    ImportMembersApplyResponse
  >;

  "drift.list"?: RouteHandler<HandlerBaseContext & { query: DriftListQuery }, DriftListResponse>;
  "reconcile.runs"?: RouteHandler<
    HandlerBaseContext & { query: ReconcileRunsQuery },
    ReconcileRunsResponse
  >;
  "reconcile.summary"?: RouteHandler<HandlerBaseContext, ReconcileSummaryResponse>;
  "drift.accept"?: RouteHandler<
    HandlerBaseContext & { params: { id: number } },
    DriftAcceptResponse
  >;
  "drift.enforce"?: RouteHandler<HandlerBaseContext & { params: { id: number } }, TaskAccepted>;
  "externalAccounts.link"?: RouteHandler<
    HandlerBaseContext & { params: { id: number }; body: LinkExternalAccountBody },
    ExternalAccount
  >;

  "settings.effective"?: RouteHandler<HandlerBaseContext, EffectiveSettingsResponse>;
  "adminSettings.get"?: RouteHandler<HandlerBaseContext, AdminSettingsResponse>;
  "adminSettings.update"?: RouteHandler<
    HandlerBaseContext & { body: UpdateAdminSettingsBody },
    UpdateAdminSettingsResponse
  >;

  "setup.get"?: RouteHandler<HandlerBaseContext, SetupStateResponse>;
  "setup.complete"?: RouteHandler<HandlerBaseContext, CompleteSetupResponse>;

  "audit.list"?: RouteHandler<HandlerBaseContext & { query: AuditListQuery }, AuditListResponse>;
  "metrics.report"?: RouteHandler<
    HandlerBaseContext & { query: MetricsReportQuery },
    MetricsReportResponse | Response
  >;
}

const errorOnlyResponses = {
  400: "ErrorEnvelope" as const,
  401: "ErrorEnvelope" as const,
  403: "ErrorEnvelope" as const,
  404: "ErrorEnvelope" as const,
  409: "ErrorEnvelope" as const,
  422: "ErrorEnvelope" as const,
  500: "ErrorEnvelope" as const,
  501: "ErrorEnvelope" as const,
};

function withErrors<const S extends 200 | 201 | 202, T extends z.ZodType>(
  code: S,
  schema: T,
): Record<S, T> & typeof errorOnlyResponses {
  return {
    ...errorOnlyResponses,
    [code]: schema,
  } as Record<S, T> & typeof errorOnlyResponses;
}

export function createApp(handlers?: ContractHandlers) {
  return new Elysia({ prefix: "/api" })
    .model("ErrorEnvelope", errorEnvelopeSchema)
    .get(
      "/auth/provider",
      ({ request, headers, status }) => {
        const handler = handlers?.["auth.provider"];
        if (handler) {
          return handler({ request, headers });
        }
        return status(501, NOT_IMPLEMENTED_ENVELOPE);
      },
      {
        response: withErrors(200, authProviderResponseSchema),
      },
    )
    .all(
      "/auth/*",
      async ({ request, headers, status }) => {
        const handler = handlers?.["auth.handler"];
        if (handler) {
          return await handler({ request, headers });
        }
        return status(501, NOT_IMPLEMENTED_ENVELOPE);
      },
      {
        response: {
          501: "ErrorEnvelope",
        },
      },
    )
    .get(
      "/me",
      ({ request, headers, status }) => {
        const handler = handlers?.["me.get"];
        if (handler) {
          return handler({ request, headers });
        }
        return status(501, NOT_IMPLEMENTED_ENVELOPE);
      },
      {
        response: withErrors(200, meResponseSchema),
      },
    )
    .patch(
      "/me",
      ({ request, headers, body, status }) => {
        const handler = handlers?.["me.update"];
        if (handler) {
          return handler({ request, headers, body });
        }
        return status(501, NOT_IMPLEMENTED_ENVELOPE);
      },
      {
        body: updateMeBodySchema,
        response: withErrors(200, meResponseSchema),
      },
    )
    .get(
      "/me/sessions",
      async ({ request, headers, status }) => {
        const handler = handlers?.["me.sessions"];
        return handler
          ? await handler({ request, headers })
          : status(501, NOT_IMPLEMENTED_ENVELOPE);
      },
      { response: withErrors(200, mySessionsResponseSchema) },
    )
    .post(
      "/me/sessions/revoke-others",
      async ({ request, headers, status }) => {
        const handler = handlers?.["me.revokeOtherSessions"];
        return handler
          ? await handler({ request, headers })
          : status(501, NOT_IMPLEMENTED_ENVELOPE);
      },
      { response: withErrors(200, revokeSessionsResponseSchema) },
    )
    .post(
      "/me/sessions/:id/revoke",
      async ({ request, headers, params, status }) => {
        const handler = handlers?.["me.revokeSession"];
        return handler
          ? await handler({ request, headers, params })
          : status(501, NOT_IMPLEMENTED_ENVELOPE);
      },
      { params: adminUserIdParamsSchema, response: withErrors(200, revokeSessionsResponseSchema) },
    )
    .get(
      "/tasks/:id",
      ({ request, headers, params, status }) => {
        const handler = handlers?.["tasks.get"];
        if (handler) {
          return handler({ request, headers, params });
        }
        return status(501, NOT_IMPLEMENTED_ENVELOPE);
      },
      {
        params: taskParamsSchema,
        response: withErrors(200, taskResponseSchema),
      },
    )
    .get(
      "/catalog",
      ({ request, headers, query, status }) => {
        const handler = handlers?.["catalog.list"];
        if (handler) {
          return handler({ request, headers, query });
        }
        return status(501, NOT_IMPLEMENTED_ENVELOPE);
      },
      {
        query: catalogListQuerySchema,
        response: withErrors(200, catalogListResponseSchema),
      },
    )
    .get(
      "/catalog/tags",
      async ({ request, headers, query, status }) => {
        const handler = handlers?.["catalog.tags"];
        return handler
          ? await handler({ request, headers, query })
          : status(501, NOT_IMPLEMENTED_ENVELOPE);
      },
      { query: catalogTagsQuerySchema, response: withErrors(200, catalogTagsResponseSchema) },
    )
    .get(
      "/catalog/:id",
      ({ request, headers, params, status }) => {
        const handler = handlers?.["catalog.get"];
        if (handler) {
          return handler({ request, headers, params });
        }
        return status(501, NOT_IMPLEMENTED_ENVELOPE);
      },
      {
        params: catalogGetParamsSchema,
        response: withErrors(200, catalogDetailSchema),
      },
    )
    .get(
      "/entitlements/:id/holders",
      ({ request, headers, params, query, status }) => {
        const handler = handlers?.["entitlements.holders"];
        if (handler) {
          return handler({ request, headers, params, query });
        }
        return status(501, NOT_IMPLEMENTED_ENVELOPE);
      },
      {
        params: entitlementHoldersParamsSchema,
        query: entitlementHoldersQuerySchema,
        response: withErrors(200, entitlementHoldersResponseSchema),
      },
    )
    .get(
      "/admin/catalog",
      ({ request, headers, query, status }) => {
        const handler = handlers?.["adminCatalog.list"];
        if (handler) {
          return handler({ request, headers, query });
        }
        return status(501, NOT_IMPLEMENTED_ENVELOPE);
      },
      {
        query: adminCatalogListQuerySchema,
        response: withErrors(200, adminCatalogListResponseSchema),
      },
    )
    .get(
      "/admin/catalog/tags",
      async ({ request, headers, query, status }) => {
        const handler = handlers?.["adminCatalog.tags"];
        return handler
          ? await handler({ request, headers, query })
          : status(501, NOT_IMPLEMENTED_ENVELOPE);
      },
      { query: adminCatalogTagsQuerySchema, response: withErrors(200, catalogTagsResponseSchema) },
    )
    .get(
      "/admin/entitlements/:id",
      ({ request, headers, params, status }) => {
        const handler = handlers?.["adminEntitlements.get"];
        if (handler) {
          return handler({ request, headers, params });
        }
        return status(501, NOT_IMPLEMENTED_ENVELOPE);
      },
      {
        params: adminEntitlementParamsSchema,
        response: withErrors(200, adminEntitlementDetailSchema),
      },
    )
    .post(
      "/admin/entitlements",
      async ({ request, headers, body, status }) => {
        const handler = handlers?.["adminEntitlements.create"];
        if (handler) {
          return status(201, await handler({ request, headers, body }));
        }
        return status(501, NOT_IMPLEMENTED_ENVELOPE);
      },
      {
        body: createEntitlementBodySchema,
        response: withErrors(201, adminEntitlementDetailSchema),
      },
    )
    .patch(
      "/admin/entitlements/:id",
      ({ request, headers, params, body, status }) => {
        const handler = handlers?.["adminEntitlements.update"];
        if (handler) {
          return handler({ request, headers, params, body });
        }
        return status(501, NOT_IMPLEMENTED_ENVELOPE);
      },
      {
        params: adminEntitlementParamsSchema,
        body: updateEntitlementBodySchema,
        response: withErrors(200, adminEntitlementDetailSchema),
      },
    )
    .post(
      "/admin/entitlements/:id/retire",
      ({ request, headers, params, body, status }) => {
        const handler = handlers?.["adminEntitlements.retire"];
        if (handler) {
          return handler({ request, headers, params, body });
        }
        return status(501, NOT_IMPLEMENTED_ENVELOPE);
      },
      {
        params: adminEntitlementParamsSchema,
        body: revisionBodySchema,
        response: withErrors(200, retireEntitlementResponseSchema),
      },
    )
    .post(
      "/admin/entitlements/:id/restore",
      ({ request, headers, params, body, status }) => {
        const handler = handlers?.["adminEntitlements.restore"];
        if (handler) {
          return handler({ request, headers, params, body });
        }
        return status(501, NOT_IMPLEMENTED_ENVELOPE);
      },
      {
        params: adminEntitlementParamsSchema,
        body: revisionBodySchema,
        response: withErrors(200, adminEntitlementDetailSchema),
      },
    )
    .delete(
      "/admin/entitlements/:id",
      ({ request, headers, params, status }) => {
        const handler = handlers?.["adminEntitlements.delete"];
        if (handler) {
          return handler({ request, headers, params });
        }
        return status(501, NOT_IMPLEMENTED_ENVELOPE);
      },
      {
        params: adminEntitlementParamsSchema,
        response: withErrors(200, deleteEntitlementResponseSchema),
      },
    )
    .post(
      "/admin/entitlements/:id/apply",
      async ({ request, headers, params, status }) => {
        const handler = handlers?.["adminEntitlements.apply"];
        if (handler) {
          return status(202, await handler({ request, headers, params }));
        }
        return status(501, NOT_IMPLEMENTED_ENVELOPE);
      },
      {
        params: adminEntitlementParamsSchema,
        response: withErrors(202, taskAcceptedSchema),
      },
    )
    .put(
      "/admin/entitlements/:id/owners",
      ({ request, headers, params, body, status }) => {
        const handler = handlers?.["adminEntitlements.setOwners"];
        if (handler) {
          return handler({ request, headers, params, body });
        }
        return status(501, NOT_IMPLEMENTED_ENVELOPE);
      },
      {
        params: adminEntitlementParamsSchema,
        body: setOwnersBodySchema,
        response: withErrors(200, entitlementOwnersResponseSchema),
      },
    )
    .put(
      "/admin/systems/:code/owners",
      ({ request, headers, params, body, status }) => {
        const handler = handlers?.["adminSystems.setOwners"];
        if (handler) {
          return handler({ request, headers, params, body });
        }
        return status(501, NOT_IMPLEMENTED_ENVELOPE);
      },
      {
        params: systemCodeParamsSchema,
        body: setOwnersBodySchema,
        response: withErrors(200, systemOwnersResponseSchema),
      },
    )
    .get(
      "/systems",
      ({ request, headers, status }) => {
        const handler = handlers?.["systems.list"];
        if (handler) {
          return handler({ request, headers });
        }
        return status(501, NOT_IMPLEMENTED_ENVELOPE);
      },
      {
        response: withErrors(200, systemsListResponseSchema),
      },
    )
    .get(
      "/systems/:code/icon",
      async ({ request, headers, params, status }) => {
        const handler = handlers?.["systems.icon"];
        if (handler) {
          return await handler({ request, headers, params });
        }
        return status(501, NOT_IMPLEMENTED_ENVELOPE);
      },
      {
        params: systemCodeParamsSchema,
        response: errorOnlyResponses,
      },
    )
    .post(
      "/requests",
      async ({ request, headers, body, status }) => {
        const handler = handlers?.["requests.create"];
        if (handler) {
          return status(201, await handler({ request, headers, body }));
        }
        return status(501, NOT_IMPLEMENTED_ENVELOPE);
      },
      {
        body: createRequestBodySchema,
        response: withErrors(201, requestDetailSchema),
      },
    )
    .get(
      "/requests",
      ({ request, headers, query, status }) => {
        const handler = handlers?.["requests.list"];
        if (handler) {
          return handler({ request, headers, query });
        }
        return status(501, NOT_IMPLEMENTED_ENVELOPE);
      },
      {
        query: requestsListQuerySchema,
        response: withErrors(200, requestsListResponseSchema),
      },
    )
    .get(
      "/requests/:id",
      ({ request, headers, params, status }) => {
        const handler = handlers?.["requests.get"];
        if (handler) {
          return handler({ request, headers, params });
        }
        return status(501, NOT_IMPLEMENTED_ENVELOPE);
      },
      {
        params: requestIdParamsSchema,
        response: withErrors(200, requestDetailSchema),
      },
    )
    .post(
      "/requests/:id/cancel",
      ({ request, headers, params, body, status }) => {
        const handler = handlers?.["requests.cancel"];
        if (handler) {
          return handler({ request, headers, params, body });
        }
        return status(501, NOT_IMPLEMENTED_ENVELOPE);
      },
      {
        params: requestIdParamsSchema,
        body: cancelCommentBodySchema,
        response: withErrors(200, requestDetailSchema),
      },
    )
    .post(
      "/request-items/:id/cancel",
      ({ request, headers, params, body, status }) => {
        const handler = handlers?.["requestItems.cancel"];
        if (handler) {
          return handler({ request, headers, params, body });
        }
        return status(501, NOT_IMPLEMENTED_ENVELOPE);
      },
      {
        params: requestItemIdParamsSchema,
        body: cancelCommentBodySchema,
        response: withErrors(200, requestItemDetailSchema),
      },
    )
    .get(
      "/approvals",
      ({ request, headers, query, status }) => {
        const handler = handlers?.["approvals.list"];
        if (handler) {
          return handler({ request, headers, query });
        }
        return status(501, NOT_IMPLEMENTED_ENVELOPE);
      },
      {
        query: approvalsListQuerySchema,
        response: withErrors(200, approvalsListResponseSchema),
      },
    )
    .get(
      "/approvals/decided",
      ({ request, headers, query, status }) => {
        const handler = handlers?.["approvals.decided"];
        if (handler) {
          return handler({ request, headers, query });
        }
        return status(501, NOT_IMPLEMENTED_ENVELOPE);
      },
      {
        query: approvalsListQuerySchema,
        response: withErrors(200, approvalsDecidedResponseSchema),
      },
    )
    .post(
      "/request-items/:id/decision",
      ({ request, headers, params, body, status }) => {
        const handler = handlers?.["requestItems.decision"];
        if (handler) {
          return handler({ request, headers, params, body });
        }
        return status(501, NOT_IMPLEMENTED_ENVELOPE);
      },
      {
        params: requestItemIdParamsSchema,
        body: itemDecisionBodySchema,
        response: withErrors(200, itemDecisionResponseSchema),
      },
    )
    .get(
      "/grants/mine",
      ({ request, headers, query, status }) => {
        const handler = handlers?.["grants.mine"];
        if (handler) {
          return handler({ request, headers, query });
        }
        return status(501, NOT_IMPLEMENTED_ENVELOPE);
      },
      {
        query: grantsMineQuerySchema,
        response: withErrors(200, grantsMineResponseSchema),
      },
    )
    .post(
      "/grants/:id/revoke",
      ({ request, headers, params, body, status }) => {
        const handler = handlers?.["grants.revoke"];
        if (handler) {
          return handler({ request, headers, params, body });
        }
        return status(501, NOT_IMPLEMENTED_ENVELOPE);
      },
      {
        params: grantIdParamsSchema,
        body: revokeGrantBodySchema,
        response: withErrors(200, revokeGrantResponseSchema),
      },
    )
    .post(
      "/grants/:id/extend",
      async ({ request, headers, params, body, status }) => {
        const handler = handlers?.["grants.extend"];
        if (handler) {
          return status(201, await handler({ request, headers, params, body }));
        }
        return status(501, NOT_IMPLEMENTED_ENVELOPE);
      },
      {
        params: grantIdParamsSchema,
        body: extendGrantBodySchema,
        response: withErrors(201, requestDetailSchema),
      },
    )
    .post(
      "/grants/:id/retry",
      async ({ request, headers, params, status }) => {
        const handler = handlers?.["grants.retry"];
        if (handler) {
          return status(202, await handler({ request, headers, params }));
        }
        return status(501, NOT_IMPLEMENTED_ENVELOPE);
      },
      {
        params: grantIdParamsSchema,
        response: withErrors(202, taskAcceptedSchema),
      },
    )
    .post(
      "/grants/:id/close",
      async ({ request, headers, params, status }) => {
        const handler = handlers?.["grants.close"];
        if (handler) {
          return status(202, await handler({ request, headers, params }));
        }
        return status(501, NOT_IMPLEMENTED_ENVELOPE);
      },
      {
        params: grantIdParamsSchema,
        response: withErrors(202, taskAcceptedSchema),
      },
    )
    .get(
      "/people",
      ({ request, headers, query, status }) => {
        const handler = handlers?.["people.list"];
        if (handler) {
          return handler({ request, headers, query });
        }
        return status(501, NOT_IMPLEMENTED_ENVELOPE);
      },
      {
        query: peopleListQuerySchema,
        response: withErrors(200, peopleListResponseSchema),
      },
    )
    .patch(
      "/admin/people/:id",
      ({ request, headers, params, body, status }) => {
        const handler = handlers?.["adminPeople.update"];
        if (handler) {
          return handler({ request, headers, params, body });
        }
        return status(501, NOT_IMPLEMENTED_ENVELOPE);
      },
      {
        params: personIdParamsSchema,
        body: updatePersonBodySchema,
        response: withErrors(200, personDirectoryItemSchema),
      },
    )
    .get(
      "/people/:id",
      ({ request, headers, params, status }) => {
        const handler = handlers?.["people.get"];
        if (handler) {
          return handler({ request, headers, params });
        }
        return status(501, NOT_IMPLEMENTED_ENVELOPE);
      },
      {
        params: personIdParamsSchema,
        response: withErrors(200, personCardSchema),
      },
    )
    .post(
      "/onboarding",
      async ({ request, headers, body, status }) => {
        const handler = handlers?.["onboarding.create"];
        if (handler) {
          return status(201, await handler({ request, headers, body }));
        }
        return status(501, NOT_IMPLEMENTED_ENVELOPE);
      },
      {
        body: onboardingCreateBodySchema,
        response: withErrors(201, requestDetailSchema),
      },
    )
    .get(
      "/onboarding/check",
      ({ request, headers, query, status }) => {
        const handler = handlers?.["onboarding.check"];
        if (handler) {
          return handler({ request, headers, query });
        }
        return status(501, NOT_IMPLEMENTED_ENVELOPE);
      },
      {
        query: onboardingCheckQuerySchema,
        response: withErrors(200, onboardingCheckResponseSchema),
      },
    )
    .post(
      "/onboarding/:requestId/retry-account",
      async ({ request, headers, params, status }) => {
        const handler = handlers?.["onboarding.retryAccount"];
        if (handler) {
          return status(202, await handler({ request, headers, params }));
        }
        return status(501, NOT_IMPLEMENTED_ENVELOPE);
      },
      {
        params: onboardingRetryParamsSchema,
        response: withErrors(202, taskAcceptedSchema),
      },
    )
    .post(
      "/people/:id/reactivate",
      async ({ request, headers, params, status }) => {
        const handler = handlers?.["people.reactivate"];
        return handler
          ? await handler({ request, headers, params })
          : status(501, NOT_IMPLEMENTED_ENVELOPE);
      },
      { params: personIdParamsSchema, response: withErrors(200, reactivatePersonResponseSchema) },
    )
    .post(
      "/people/:id/resend-invite",
      async ({ request, headers, params, status }) => {
        const handler = handlers?.["people.resendInvite"];
        if (handler) {
          return status(202, await handler({ request, headers, params }));
        }
        return status(501, NOT_IMPLEMENTED_ENVELOPE);
      },
      {
        params: personIdParamsSchema,
        response: withErrors(202, taskAcceptedSchema),
      },
    )
    .post(
      "/people/:id/offboard",
      async ({ request, headers, params, body, status }) => {
        const handler = handlers?.["people.offboard"];
        if (handler) {
          return status(201, await handler({ request, headers, params, body }));
        }
        return status(501, NOT_IMPLEMENTED_ENVELOPE);
      },
      {
        params: personIdParamsSchema,
        body: offboardBodySchema,
        response: withErrors(201, requestDetailSchema),
      },
    )
    .post(
      "/people/:id/offboard/retry",
      async ({ request, headers, params, status }) => {
        const handler = handlers?.["people.offboardRetry"];
        if (handler) {
          return status(202, await handler({ request, headers, params }));
        }
        return status(501, NOT_IMPLEMENTED_ENVELOPE);
      },
      {
        params: personIdParamsSchema,
        response: withErrors(202, offboardRetryResponseSchema),
      },
    )
    .get(
      "/admin/users",
      ({ request, headers, query, status }) => {
        const handler = handlers?.["adminUsers.list"];
        if (handler) {
          return handler({ request, headers, query });
        }
        return status(501, NOT_IMPLEMENTED_ENVELOPE);
      },
      {
        query: adminUsersListQuerySchema,
        response: withErrors(200, adminUsersListResponseSchema),
      },
    )
    .get(
      "/admin/users/:id/sessions",
      ({ request, headers, params, status }) => {
        const handler = handlers?.["adminUsers.sessions"];
        if (handler) {
          return handler({ request, headers, params });
        }
        return status(501, NOT_IMPLEMENTED_ENVELOPE);
      },
      {
        params: adminUserIdParamsSchema,
        response: withErrors(200, userSessionsResponseSchema),
      },
    )
    .post(
      "/admin/users/:id/grant-admin",
      ({ request, headers, params, status }) => {
        const handler = handlers?.["adminUsers.grantAdmin"];
        if (handler) {
          return handler({ request, headers, params });
        }
        return status(501, NOT_IMPLEMENTED_ENVELOPE);
      },
      {
        params: adminUserIdParamsSchema,
        response: withErrors(200, adminUserSchema),
      },
    )
    .post(
      "/admin/users/:id/revoke-admin",
      ({ request, headers, params, status }) => {
        const handler = handlers?.["adminUsers.revokeAdmin"];
        if (handler) {
          return handler({ request, headers, params });
        }
        return status(501, NOT_IMPLEMENTED_ENVELOPE);
      },
      {
        params: adminUserIdParamsSchema,
        response: withErrors(200, adminUserSchema),
      },
    )
    .post(
      "/admin/users/:id/ban",
      ({ request, headers, params, body, status }) => {
        const handler = handlers?.["adminUsers.ban"];
        if (handler) {
          return handler({ request, headers, params, body });
        }
        return status(501, NOT_IMPLEMENTED_ENVELOPE);
      },
      {
        params: adminUserIdParamsSchema,
        body: banUserBodySchema,
        response: withErrors(200, adminUserSchema),
      },
    )
    .post(
      "/admin/users/:id/unban",
      ({ request, headers, params, body, status }) => {
        const handler = handlers?.["adminUsers.unban"];
        if (handler) {
          return handler({ request, headers, params, body });
        }
        return status(501, NOT_IMPLEMENTED_ENVELOPE);
      },
      {
        params: adminUserIdParamsSchema,
        body: unbanUserBodySchema,
        response: withErrors(200, adminUserSchema),
      },
    )
    .post(
      "/admin/users/:id/sessions/revoke",
      ({ request, headers, params, status }) => {
        const handler = handlers?.["adminUsers.revokeSessions"];
        if (handler) {
          return handler({ request, headers, params });
        }
        return status(501, NOT_IMPLEMENTED_ENVELOPE);
      },
      {
        params: adminUserIdParamsSchema,
        response: withErrors(200, revokeSessionsResponseSchema),
      },
    )
    .get(
      "/admin/systems",
      ({ request, headers, status }) => {
        const handler = handlers?.["adminSystems.list"];
        if (handler) {
          return handler({ request, headers });
        }
        return status(501, NOT_IMPLEMENTED_ENVELOPE);
      },
      {
        response: withErrors(200, adminSystemsListResponseSchema),
      },
    )
    .post(
      "/admin/systems/:code/refresh",
      async ({ request, headers, params, status }) => {
        const handler = handlers?.["adminSystems.refresh"];
        if (handler) {
          return status(202, await handler({ request, headers, params }));
        }
        return status(501, NOT_IMPLEMENTED_ENVELOPE);
      },
      {
        params: systemCodeParamsSchema,
        response: withErrors(202, taskAcceptedSchema),
      },
    )
    .post(
      "/admin/systems/:code/check",
      async ({ request, headers, params, status }) => {
        const handler = handlers?.["adminSystems.check"];
        if (handler) {
          return status(202, await handler({ request, headers, params }));
        }
        return status(501, NOT_IMPLEMENTED_ENVELOPE);
      },
      {
        params: systemCodeParamsSchema,
        response: withErrors(202, taskAcceptedSchema),
      },
    )
    .get(
      "/admin/systems/:code/objects",
      ({ request, headers, params, query, status }) => {
        const handler = handlers?.["adminSystems.objects"];
        if (handler) {
          return handler({ request, headers, params, query });
        }
        return status(501, NOT_IMPLEMENTED_ENVELOPE);
      },
      {
        params: systemCodeParamsSchema,
        query: systemObjectsQuerySchema,
        response: withErrors(200, systemObjectsResponseSchema),
      },
    )
    .get(
      "/admin/catalog/import/preview",
      ({ request, headers, query, status }) => {
        const handler = handlers?.["import.groupsPreview"];
        if (handler) {
          return handler({ request, headers, query });
        }
        return status(501, NOT_IMPLEMENTED_ENVELOPE);
      },
      {
        query: importGroupsPreviewQuerySchema,
        response: withErrors(200, importGroupsPreviewResponseSchema),
      },
    )
    .post(
      "/admin/catalog/import/apply",
      ({ request, headers, body, status }) => {
        const handler = handlers?.["import.groupsApply"];
        if (handler) {
          return handler({ request, headers, body });
        }
        return status(501, NOT_IMPLEMENTED_ENVELOPE);
      },
      {
        body: importGroupsApplyBodySchema,
        response: withErrors(200, importGroupsApplyResponseSchema),
      },
    )
    .get(
      "/admin/catalog/import/members/preview",
      ({ request, headers, query, status }) => {
        const handler = handlers?.["import.membersPreview"];
        if (handler) {
          return handler({ request, headers, query });
        }
        return status(501, NOT_IMPLEMENTED_ENVELOPE);
      },
      {
        query: importMembersPreviewQuerySchema,
        response: withErrors(200, importMembersPreviewResponseSchema),
      },
    )
    .post(
      "/admin/catalog/import/members/apply",
      ({ request, headers, query, body, status }) => {
        const handler = handlers?.["import.membersApply"];
        if (handler) {
          return handler({ request, headers, query, body });
        }
        return status(501, NOT_IMPLEMENTED_ENVELOPE);
      },
      {
        query: importMembersApplyQuerySchema,
        body: importMembersApplyBodySchema,
        response: withErrors(200, importMembersApplyResponseSchema),
      },
    )
    .get(
      "/drift",
      ({ request, headers, query, status }) => {
        const handler = handlers?.["drift.list"];
        if (handler) {
          return handler({ request, headers, query });
        }
        return status(501, NOT_IMPLEMENTED_ENVELOPE);
      },
      {
        query: driftListQuerySchema,
        response: withErrors(200, driftListResponseSchema),
      },
    )
    .get(
      "/reconcile/runs",
      ({ request, headers, query, status }) => {
        const handler = handlers?.["reconcile.runs"];
        if (handler) {
          return handler({ request, headers, query });
        }
        return status(501, NOT_IMPLEMENTED_ENVELOPE);
      },
      {
        query: reconcileRunsQuerySchema,
        response: withErrors(200, reconcileRunsResponseSchema),
      },
    )
    .get(
      "/reconcile/summary",
      ({ request, headers, status }) => {
        const handler = handlers?.["reconcile.summary"];
        if (handler) {
          return handler({ request, headers });
        }
        return status(501, NOT_IMPLEMENTED_ENVELOPE);
      },
      {
        response: withErrors(200, reconcileSummaryResponseSchema),
      },
    )
    .post(
      "/drift/:id/accept",
      ({ request, headers, params, status }) => {
        const handler = handlers?.["drift.accept"];
        if (handler) {
          return handler({ request, headers, params });
        }
        return status(501, NOT_IMPLEMENTED_ENVELOPE);
      },
      {
        params: driftIdParamsSchema,
        response: withErrors(200, driftAcceptResponseSchema),
      },
    )
    .post(
      "/drift/:id/enforce",
      async ({ request, headers, params, status }) => {
        const handler = handlers?.["drift.enforce"];
        if (handler) {
          return status(202, await handler({ request, headers, params }));
        }
        return status(501, NOT_IMPLEMENTED_ENVELOPE);
      },
      {
        params: driftIdParamsSchema,
        response: withErrors(202, taskAcceptedSchema),
      },
    )
    .post(
      "/external-accounts/:id/link",
      ({ request, headers, params, body, status }) => {
        const handler = handlers?.["externalAccounts.link"];
        if (handler) {
          return handler({ request, headers, params, body });
        }
        return status(501, NOT_IMPLEMENTED_ENVELOPE);
      },
      {
        params: externalAccountIdParamsSchema,
        body: linkExternalAccountBodySchema,
        response: withErrors(200, externalAccountSchema),
      },
    )
    .get(
      "/settings/effective",
      ({ request, headers, status }) => {
        const handler = handlers?.["settings.effective"];
        if (handler) {
          return handler({ request, headers });
        }
        return status(501, NOT_IMPLEMENTED_ENVELOPE);
      },
      {
        response: withErrors(200, effectiveSettingsResponseSchema),
      },
    )
    .get(
      "/admin/settings",
      ({ request, headers, status }) => {
        const handler = handlers?.["adminSettings.get"];
        if (handler) {
          return handler({ request, headers });
        }
        return status(501, NOT_IMPLEMENTED_ENVELOPE);
      },
      {
        response: withErrors(200, adminSettingsResponseSchema),
      },
    )
    .put(
      "/admin/settings",
      ({ request, headers, body, status }) => {
        const handler = handlers?.["adminSettings.update"];
        if (handler) {
          return handler({ request, headers, body });
        }
        return status(501, NOT_IMPLEMENTED_ENVELOPE);
      },
      {
        body: updateAdminSettingsBodySchema,
        response: withErrors(200, updateAdminSettingsResponseSchema),
      },
    )
    .get(
      "/admin/setup",
      ({ request, headers, status }) => {
        const handler = handlers?.["setup.get"];
        if (handler) {
          return handler({ request, headers });
        }
        return status(501, NOT_IMPLEMENTED_ENVELOPE);
      },
      {
        response: withErrors(200, setupStateResponseSchema),
      },
    )
    .post(
      "/admin/setup/complete",
      ({ request, headers, status }) => {
        const handler = handlers?.["setup.complete"];
        if (handler) {
          return handler({ request, headers });
        }
        return status(501, NOT_IMPLEMENTED_ENVELOPE);
      },
      {
        response: withErrors(200, completeSetupResponseSchema),
      },
    )
    .get(
      "/audit",
      ({ request, headers, query, status }) => {
        const handler = handlers?.["audit.list"];
        if (handler) {
          return handler({ request, headers, query });
        }
        return status(501, NOT_IMPLEMENTED_ENVELOPE);
      },
      {
        query: auditListQuerySchema,
        response: withErrors(200, auditListResponseSchema),
      },
    )
    .get(
      "/metrics/report",
      async ({ request, headers, query, status }) => {
        const handler = handlers?.["metrics.report"];
        if (handler) {
          const result = await handler({ request, headers, query });
          if (result instanceof Response) {
            // Elysia passes Response through at runtime while schema keeps JSON typing for OpenAPI and Eden.
            return result as never;
          }
          return result;
        }
        return status(501, NOT_IMPLEMENTED_ENVELOPE);
      },
      {
        query: metricsReportQuerySchema,
        response: withErrors(200, metricsReportResponseSchema),
      },
    );
}

export type App = ReturnType<typeof createApp>;

export interface OpenApiDocument {
  openapi: string;
  info: {
    title: string;
    version: string;
  };
  paths: Record<string, unknown>;
  components: {
    schemas: Record<string, unknown>;
  };
}

export function generateOpenApiDocument(): OpenApiDocument {
  const app = createApp();
  const generated = toOpenAPISchema(app, undefined, undefined, {
    zod: (schema: z.ZodType) => z.toJSONSchema(schema, { unrepresentable: "any" }),
  });

  return {
    openapi: "3.1.0",
    info: {
      title: "dopusk API",
      version: "0.0.0",
    },
    paths: generated.paths,
    components: {
      schemas: generated.components.schemas as Record<string, unknown>,
    },
  };
}
