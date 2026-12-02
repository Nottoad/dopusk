import type { ConnectorSchema, ExternalRef } from "./connector";

export type ConnectorSchemaMap = Readonly<Record<string, ConnectorSchema>>;

export interface ConnectorValidationIssue {
  readonly path: string;
  readonly message: string;
}

export type ValidatedExternalRef = ExternalRef & Readonly<Record<string, unknown>>;

export class ConnectorValidationError extends Error {
  readonly issues: readonly ConnectorValidationIssue[];

  constructor(issues: readonly ConnectorValidationIssue[]) {
    const summary = issues.map((issue) => `${issue.path}: ${issue.message}`).join("; ");
    super(`Invalid external_ref: ${summary}`);
    this.name = "ConnectorValidationError";
    this.issues = issues;
  }
}

export function validateExternalRef(
  schemas: ConnectorSchemaMap,
  type: string,
  ref: unknown,
): ValidatedExternalRef {
  const schema = Object.hasOwn(schemas, type) ? schemas[type] : undefined;
  if (!schema) {
    throw new ConnectorValidationError([
      { path: "type", message: `Unknown connector type "${type}"` },
    ]);
  }
  const parsed = schema.externalRef.safeParse(ref);
  if (!parsed.success) {
    throw new ConnectorValidationError(
      parsed.error.issues.map((issue) => ({
        path: ["externalRef", ...issue.path.map(String)].join("."),
        message: issue.message,
      })),
    );
  }
  return parsed.data as ValidatedExternalRef;
}
