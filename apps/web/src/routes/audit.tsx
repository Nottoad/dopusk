import {
  actorKindSchema,
  auditActionSchema,
  auditObjectTypeSchema,
  queryDateOrDatetimeSchema,
} from "@dopusk/contract";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { z } from "zod";
import { AuditView } from "../features/audit/AuditView";
import type { AuditSearch } from "../features/audit/auditFormat";

const auditSearchSchema = z.object({
  period: z.enum(["24h", "7d", "30d", "all", "custom"]).optional().catch(undefined),
  from: queryDateOrDatetimeSchema.catch(undefined),
  to: queryDateOrDatetimeSchema.catch(undefined),
  actor: z.string().optional().catch(undefined),
  actorKind: actorKindSchema.optional().catch(undefined),
  action: auditActionSchema.optional().catch(undefined),
  objectType: auditObjectTypeSchema.optional().catch(undefined),
  objectId: z.coerce.number().int().positive().optional().catch(undefined),
  correlationId: z.uuid().optional().catch(undefined),
});

export const Route = createFileRoute("/audit")({
  validateSearch: (search: Record<string, unknown>): AuditSearch => auditSearchSchema.parse(search),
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
