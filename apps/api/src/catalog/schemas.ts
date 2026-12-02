import type { SystemConfig } from "@dopusk/config";
import { GITLAB_CONNECTOR_SCHEMA } from "@dopusk/connector-gitlab/schema";
import {
  createKeycloakConnectorSchema,
  KEYCLOAK_CONNECTOR_SCHEMA,
} from "@dopusk/connector-keycloak/schema";
import type { ConnectorSchemaMap } from "@dopusk/connector-kit";

// Keyed by system code so that forbiddenRoles from each system connection apply.
export function buildConnectorSchemaMap(systems: readonly SystemConfig[]): ConnectorSchemaMap {
  const schemas: Record<string, ConnectorSchemaMap[string]> = {};
  for (const system of systems) {
    if (system.type === KEYCLOAK_CONNECTOR_SCHEMA.type) {
      schemas[system.code] = createKeycloakConnectorSchema(system.connection);
    } else if (system.type === GITLAB_CONNECTOR_SCHEMA.type) {
      schemas[system.code] = GITLAB_CONNECTOR_SCHEMA;
    }
  }
  return schemas;
}
