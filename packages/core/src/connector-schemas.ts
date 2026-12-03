import { ConfigError, type ConfigIssue, redactSecrets, type SystemConfig } from "@dopusk/config";
import {
  createGitHubConnectorSchema,
  GITHUB_CONNECTOR_SCHEMA,
} from "@dopusk/connector-github/schema";
import { GITLAB_CONNECTOR_SCHEMA } from "@dopusk/connector-gitlab/schema";
import { GOOGLE_WORKSPACE_CONNECTOR_SCHEMA } from "@dopusk/connector-google-workspace/schema";
import {
  createKeycloakConnectorSchema,
  KEYCLOAK_CONNECTOR_SCHEMA,
} from "@dopusk/connector-keycloak/schema";
import type { ConnectorSchema } from "@dopusk/connector-kit";
import {
  createKubernetesConnectorSchema,
  KUBERNETES_CONNECTOR_SCHEMA,
} from "@dopusk/connector-kubernetes/schema";
import {
  createPostgresConnectorSchema,
  POSTGRES_CONNECTOR_SCHEMA,
} from "@dopusk/connector-postgres/schema";

interface SchemaRegistration {
  readonly schema: ConnectorSchema;
  readonly forConnection?: (connection: SystemConfig["connection"]) => ConnectorSchema;
}

const registrations = new Map<string, SchemaRegistration>([
  [
    KEYCLOAK_CONNECTOR_SCHEMA.type,
    { schema: KEYCLOAK_CONNECTOR_SCHEMA, forConnection: createKeycloakConnectorSchema },
  ],
  [
    GITHUB_CONNECTOR_SCHEMA.type,
    { schema: GITHUB_CONNECTOR_SCHEMA, forConnection: createGitHubConnectorSchema },
  ],
  [GITLAB_CONNECTOR_SCHEMA.type, { schema: GITLAB_CONNECTOR_SCHEMA }],
  [GOOGLE_WORKSPACE_CONNECTOR_SCHEMA.type, { schema: GOOGLE_WORKSPACE_CONNECTOR_SCHEMA }],
  [
    KUBERNETES_CONNECTOR_SCHEMA.type,
    { schema: KUBERNETES_CONNECTOR_SCHEMA, forConnection: createKubernetesConnectorSchema },
  ],
  [
    POSTGRES_CONNECTOR_SCHEMA.type,
    { schema: POSTGRES_CONNECTOR_SCHEMA, forConnection: createPostgresConnectorSchema },
  ],
]);

export function getConnectorSchema(
  type: string,
  connection?: SystemConfig["connection"],
): ConnectorSchema | undefined {
  const registration = registrations.get(type);
  if (connection !== undefined && registration?.forConnection) {
    return registration.forConnection(connection);
  }
  return registration?.schema;
}

export function findSystemConnection(
  systems: readonly SystemConfig[] | undefined,
  code: string,
  type: string,
): SystemConfig["connection"] | undefined {
  return systems?.find((system) => system.code === code && system.type === type)?.connection;
}

export function validateConfiguredConnections(
  systems: readonly SystemConfig[],
  secretValues: readonly string[],
): void {
  const issues: ConfigIssue[] = [];
  for (const [index, system] of systems.entries()) {
    const schema = getConnectorSchema(system.type)?.connectionSchema;
    if (!schema) continue;
    const parsed = schema.safeParse(system.connection);
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        issues.push({
          path: ["systems", index, "connection", ...issue.path].map(String).join("."),
          message: redactSecrets(issue.message, secretValues),
        });
      }
    }
  }
  if (issues.length > 0) {
    const summary = issues.map((issue) => `${issue.path}: ${issue.message}`).join("; ");
    throw new ConfigError(redactSecrets(`Invalid configuration: ${summary}`, secretValues), issues);
  }
}
