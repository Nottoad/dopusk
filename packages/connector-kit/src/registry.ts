import type { Connector } from "./connector";

export interface ConnectorContext {
  readonly connection: Readonly<Record<string, unknown>>;
  // Values of the env vars named in `systems[].secrets`; config resolves them, the kit never reads env.
  readonly secrets: Readonly<Record<string, string>>;
}

export type ConnectorFactory = (context: ConnectorContext) => Connector;

export type ConnectorRegistry = Readonly<Record<string, ConnectorFactory>>;

export class UnknownConnectorTypeError extends Error {
  readonly type: string;

  constructor(type: string) {
    super(`Unknown connector type "${type}"`);
    this.name = "UnknownConnectorTypeError";
    this.type = type;
  }
}

export function createConnector(
  registry: ConnectorRegistry,
  type: string,
  context: ConnectorContext,
): Connector {
  const factory = Object.hasOwn(registry, type) ? registry[type] : undefined;
  if (!factory) {
    throw new UnknownConnectorTypeError(type);
  }
  return factory(context);
}
