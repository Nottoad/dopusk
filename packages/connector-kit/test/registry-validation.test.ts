import { describe, expect, it } from "bun:test";
import {
  type ConnectorRegistry,
  type ConnectorSchemaMap,
  ConnectorValidationError,
  createConnector,
  UnknownConnectorTypeError,
  validateExternalRef,
} from "../src/index";
import { FAKE_CONNECTOR_SCHEMA, FakeConnector } from "../testing/index";

const PROTOTYPE_KEYS = ["toString", "constructor", "__proto__", "valueOf"] as const;

const schemas: ConnectorSchemaMap = {
  fake: FAKE_CONNECTOR_SCHEMA,
};

const registry: ConnectorRegistry = {
  fake: () => new FakeConnector(),
};

describe("validateExternalRef", () => {
  it("accepts a valid external_ref for a registered type", () => {
    expect(validateExternalRef(schemas, "fake", { object: "/alpha" })).toEqual({
      object: "/alpha",
    });
  });

  it("rejects an invalid external_ref with the field path", () => {
    let caught: unknown;
    try {
      validateExternalRef(schemas, "fake", {});
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(ConnectorValidationError);
    expect((caught as ConnectorValidationError).issues[0]?.path).toBe("externalRef.object");
  });

  it("rejects unknown types and Object.prototype keys with path `type`", () => {
    for (const type of ["unknown-type", "", ...PROTOTYPE_KEYS]) {
      let caught: unknown;
      try {
        validateExternalRef(schemas, type, { object: "/alpha" });
      } catch (error) {
        caught = error;
      }
      expect(caught).toBeInstanceOf(ConnectorValidationError);
      expect((caught as ConnectorValidationError).issues).toEqual([
        { path: "type", message: `Unknown connector type "${type}"` },
      ]);
    }
  });
});

describe("createConnector", () => {
  it("constructs a registered connector", () => {
    const connector = createConnector(registry, "fake", { connection: {}, secrets: {} });
    expect(connector.describe().type).toBe("fake");
  });

  it("rejects unknown types and Object.prototype keys with UnknownConnectorTypeError", () => {
    const context = { connection: {}, secrets: {} };
    for (const type of ["unknown-type", "", ...PROTOTYPE_KEYS]) {
      let caught: unknown;
      try {
        createConnector(registry, type, context);
      } catch (error) {
        caught = error;
      }
      expect(caught).toBeInstanceOf(UnknownConnectorTypeError);
      expect((caught as UnknownConnectorTypeError).type).toBe(type);
    }
  });
});
