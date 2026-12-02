import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { z } from "zod";
import {
  PeopleDirectoryView,
  type PeopleKindFilter,
  type PeopleStatusFilter,
} from "../../features/people/PeopleDirectoryView";

export interface PeopleSearch {
  q?: string;
  status?: "all" | "active" | "pending" | "disabled";
  kind?: "all" | "employee" | "guest" | "legacy" | "service";
  showOffboarded?: boolean;
  cursor?: string;
}

const peopleSearchSchema = z.object({
  q: z.string().optional().catch(undefined),
  status: z.enum(["all", "active", "pending", "disabled"]).optional().catch(undefined),
  kind: z.enum(["all", "employee", "guest", "legacy", "service"]).optional().catch(undefined),
  showOffboarded: z
    .union([z.boolean(), z.enum(["true", "false"]).transform((v) => v === "true")])
    .optional()
    .catch(undefined),
  cursor: z.string().optional().catch(undefined),
});

export const Route = createFileRoute("/people/")({
  validateSearch: (search: Record<string, unknown>): PeopleSearch =>
    peopleSearchSchema.parse(search),
  component: PeopleDirectoryRoute,
});

function PeopleDirectoryRoute() {
  const search = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });

  const statusFilter: PeopleStatusFilter = search.status ?? "all";
  const kindFilter: PeopleKindFilter = search.kind ?? "all";
  const showOffboarded = Boolean(search.showOffboarded);

  return (
    <PeopleDirectoryView
      queryText={search.q ?? ""}
      statusFilter={statusFilter}
      kindFilter={kindFilter}
      showOffboarded={showOffboarded}
      cursor={search.cursor}
      onQueryChange={(nextQ) =>
        void navigate({
          search: (prev) => ({
            ...prev,
            q: nextQ,
            cursor: undefined,
          }),
          replace: true,
        })
      }
      onStatusChange={(nextStatus) =>
        void navigate({
          search: (prev) => ({
            ...prev,
            status: nextStatus === "all" ? undefined : nextStatus,
            cursor: undefined,
          }),
        })
      }
      onKindChange={(nextKind) =>
        void navigate({
          search: (prev) => ({
            ...prev,
            kind: nextKind === "all" ? undefined : nextKind,
            cursor: undefined,
          }),
        })
      }
      onShowOffboardedChange={(nextShow) =>
        void navigate({
          search: (prev) => ({
            ...prev,
            showOffboarded: nextShow ? true : undefined,
            cursor: undefined,
          }),
        })
      }
      onCursorChange={(nextCursor) =>
        void navigate({
          search: (prev) => ({
            ...prev,
            cursor: nextCursor,
          }),
        })
      }
      onResetFilters={() =>
        void navigate({
          search: () => ({}),
        })
      }
    />
  );
}
