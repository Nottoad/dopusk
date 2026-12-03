import { auditListQuerySchema } from "@dopusk/contract";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { z } from "zod";
import { AuditView } from "../features/audit/AuditView";

const auditQuery = auditListQuerySchema.shape;

const auditSearchSchema = z.object({
  period: z.enum(["24h", "7d", "30d", "all", "custom"]).optional().catch(undefined),
  from: auditQuery.from.catch(undefined),
  to: auditQuery.to.catch(undefined),
  actor: z.string().optional().catch(undefined),
  actorKind: auditQuery.actorKind.catch(undefined),
  action: auditQuery.action.catch(undefined),
  objectType: auditQuery.objectType.catch(undefined),
  objectId: auditQuery.objectId.catch(undefined),
  correlationId: auditQuery.correlationId.catch(undefined),
});

export const Route = createFileRoute("/audit")({
  validateSearch: auditSearchSchema,
  component: AuditRoute,
});

function AuditRoute() {
  const search = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });

  return (
    <AuditView
      search={search}
      onSearchChange={(next, options) =>
        void navigate({
          search: () => next,
          replace: options?.replace ?? false,
        })
      }
      onReset={() =>
        void navigate({
          search: () => ({}),
        })
      }
    />
  );
}
