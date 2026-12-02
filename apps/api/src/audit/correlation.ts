import { AsyncLocalStorage } from "node:async_hooks";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const auditCorrelationStorage = new AsyncLocalStorage<string>();

export function resolveAuditCorrelationUuid(raw?: string | null): string {
  if (raw) {
    const trimmed = raw.trim();
    if (UUID_RE.test(trimmed)) {
      return trimmed.toLowerCase();
    }
  }
  return crypto.randomUUID();
}

export function runWithAuditCorrelation<T>(correlationId: string, fn: () => T): T {
  return auditCorrelationStorage.run(correlationId, fn);
}

export function getAuditCorrelationId(): string | undefined {
  return auditCorrelationStorage.getStore();
}
