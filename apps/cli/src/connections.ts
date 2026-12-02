import {
  type AppConfig,
  ConfigError,
  type ConfigIssue,
  getConfigSecretValues,
  redactSecrets,
} from "@dopusk/config";
import { GITLAB_CONNECTOR_TYPE, gitlabConnectionSchema } from "@dopusk/connector-gitlab/schema";
import {
  KEYCLOAK_CONNECTOR_TYPE,
  keycloakConnectionSchema,
} from "@dopusk/connector-keycloak/schema";

export function validateConfiguredConnections(
  config: AppConfig,
  secretValues: readonly string[] = getConfigSecretValues(config),
): void {
  const issues: ConfigIssue[] = [];
  for (let idx = 0; idx < config.systems.length; idx += 1) {
    const system = config.systems[idx];
    if (!system) continue;
    const schema =
      system.type === KEYCLOAK_CONNECTOR_TYPE
        ? keycloakConnectionSchema
        : system.type === GITLAB_CONNECTOR_TYPE
          ? gitlabConnectionSchema
          : undefined;
    if (!schema) continue;
    const parsed = schema.safeParse(system.connection);
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        issues.push({
          path: ["systems", idx, "connection", ...issue.path].map(String).join("."),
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
