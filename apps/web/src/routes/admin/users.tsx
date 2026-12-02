import { paramUserIdSchema, userRoleSchema } from "@dopusk/contract";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { z } from "zod";
import { UsersRolesView } from "../../features/users-roles/UsersRolesView";

const usersSearchSchema = z.object({
  q: z.string().optional().catch(undefined),
  role: userRoleSchema.optional().catch(undefined),
  blocked: z
    .preprocess((value) => {
      if (value === true || value === "true") return true;
      return undefined;
    }, z.boolean().optional())
    .catch(undefined),
  sessions: paramUserIdSchema.optional().catch(undefined),
});

export const Route = createFileRoute("/admin/users")({
  validateSearch: usersSearchSchema,
  component: UsersRoute,
});

function UsersRoute() {
  const search = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });

  return (
    <UsersRolesView
      queryText={search.q ?? ""}
      roleFilter={search.role}
      blockedOnly={Boolean(search.blocked)}
      sessionsUserId={search.sessions}
      onQueryChange={(nextQ) =>
        void navigate({
          search: (prev) => ({ ...prev, q: nextQ }),
          replace: true,
        })
      }
      onFilterChange={(next) =>
        void navigate({
          search: (prev) => ({
            ...prev,
            role: next.role,
            blocked: next.blocked,
          }),
        })
      }
      onResetFilters={() =>
        void navigate({
          search: (prev) => ({
            sessions: prev.sessions,
          }),
        })
      }
      onSessionsChange={(userId) =>
        void navigate({
          search: (prev) => ({ ...prev, sessions: userId }),
        })
      }
    />
  );
}
