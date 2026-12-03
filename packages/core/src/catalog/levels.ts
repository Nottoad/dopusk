import { externalRefSchema } from "@dopusk/contract";
import { getConnectorSchema } from "../connector-schemas";

export function catalogAccessLevels(connectorType: string, externalRef: unknown) {
  const schema = getConnectorSchema(connectorType);
  if (!schema?.levels) return undefined;
  const ref = externalRefSchema.safeParse(externalRef);
  if (!ref.success || ref.data.level === undefined) return undefined;

  const { object, level: defaultLevel, maxLevel } = ref.data;
  const ladder = schema.levels(object);
  const defaultIndex = ladder?.indexOf(defaultLevel) ?? -1;
  const maxIndex = maxLevel === undefined ? defaultIndex : (ladder?.indexOf(maxLevel) ?? -1);
  if (!ladder || defaultIndex < 0 || maxIndex < defaultIndex) return undefined;

  return {
    defaultLevel,
    levels: maxLevel === undefined ? [defaultLevel] : ladder.slice(0, maxIndex + 1),
  };
}

export function resolveRequestedLevel(
  entitlement: { connector_type: string; external_ref: unknown },
  requested: string | undefined,
): string | null | undefined {
  const policy = catalogAccessLevels(entitlement.connector_type, entitlement.external_ref);
  if (requested === undefined) return policy?.defaultLevel ?? null;
  return policy?.levels.includes(requested) ? requested : undefined;
}
