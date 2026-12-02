import { AsyncLocalStorage } from "node:async_hooks";
import { PRODUCT_NAME } from "@dopusk/config";
import {
  configure,
  dispose,
  getLogger,
  type LogLevel,
  type LogRecord,
  type Logger as LogTapeLogger,
  type Sink,
  withContext,
} from "@logtape/logtape";
import { context, isSpanContextValid, trace } from "@opentelemetry/api";
import { isSensitiveLogKey, sanitizeLogValue, scrubString } from "./redact";

export type { LogLevel };

export interface LogContextFields {
  request_id?: string;
  correlation_id?: string;
  actor?: unknown;
  component?: string;
}

export interface AppLogger {
  debug: (message: string, details?: unknown) => void;
  info: (message: string, details?: unknown) => void;
  warn: (message: string, details?: unknown) => void;
  error: (message: string, details?: unknown) => void;
  fatal: (message: string, details?: unknown) => void;
}

export interface ConfigureLoggingOptions {
  component: string;
  level?: LogLevel;
  secretValues?: readonly string[];
  writeLine?: (line: string) => void;
}

const logContextStorage = new AsyncLocalStorage<Record<string, unknown>>();
const RAW_MESSAGE_PROP = "__dopusk_message";

const RESERVED_FIELDS = new Set([
  RAW_MESSAGE_PROP,
  "timestamp",
  "level",
  "category",
  "component",
  "message",
  "trace_id",
  "span_id",
  "request_id",
  "correlation_id",
  "actor",
]);

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value) &&
    !(value instanceof Error) &&
    !(value instanceof Date) &&
    !(value instanceof Headers)
  );
}

function renderMessage(record: LogRecord, secretValues: readonly string[]): string {
  const rawProp = record.properties?.[RAW_MESSAGE_PROP];
  if (typeof rawProp === "string") {
    return scrubString(rawProp, secretValues);
  }
  let out = "";
  for (let i = 0; i < record.message.length; i += 1) {
    const part = record.message[i];
    if (i % 2 === 0) {
      out += typeof part === "string" ? part : String(part ?? "");
    } else {
      const sanitized = sanitizeLogValue(part, secretValues);
      out += typeof sanitized === "string" ? sanitized : JSON.stringify(sanitized);
    }
  }
  return scrubString(out, secretValues);
}

function formatJsonLogLine(
  record: LogRecord,
  defaultComponent: string,
  secretValues: readonly string[],
): string {
  const props = record.properties ?? {};
  const activeSpan = trace.getSpan(context.active());
  const spanCtx = activeSpan?.spanContext();
  const activeTraceId = spanCtx && isSpanContextValid(spanCtx) ? spanCtx.traceId : undefined;
  const activeSpanId = spanCtx && isSpanContextValid(spanCtx) ? spanCtx.spanId : undefined;

  const traceId =
    typeof props.trace_id === "string" && props.trace_id.length > 0
      ? props.trace_id
      : activeTraceId;
  const component =
    typeof props.component === "string" && props.component.length > 0
      ? props.component
      : defaultComponent;

  const payload: Record<string, unknown> = {
    timestamp: new Date(record.timestamp).toISOString(),
    level: record.level,
    category: record.category.join("."),
    component: scrubString(component, secretValues),
    message: renderMessage(record, secretValues),
  };

  if (traceId !== undefined) {
    payload.trace_id = scrubString(traceId, secretValues);
  }
  if (activeSpanId !== undefined) {
    payload.span_id = activeSpanId;
  }
  if (props.request_id !== undefined) {
    payload.request_id = sanitizeLogValue(props.request_id, secretValues);
  }
  if (props.correlation_id !== undefined) {
    payload.correlation_id = sanitizeLogValue(props.correlation_id, secretValues);
  }
  if (props.actor !== undefined) {
    payload.actor = sanitizeLogValue(props.actor, secretValues);
  }

  for (const [key, val] of Object.entries(props)) {
    if (RESERVED_FIELDS.has(key) || val === undefined) continue;
    payload[key] = isSensitiveLogKey(key) ? "***" : sanitizeLogValue(val, secretValues);
  }

  return `${scrubString(JSON.stringify(payload), secretValues)}\n`;
}

function createStructuredLogger(logger: LogTapeLogger): AppLogger {
  const emit = (
    method: "debug" | "info" | "warn" | "error" | "fatal",
    message: string,
    details?: unknown,
  ): void => {
    if (details === undefined) {
      logger[method](`{${RAW_MESSAGE_PROP}}`, { [RAW_MESSAGE_PROP]: message });
      return;
    }
    if (isPlainRecord(details)) {
      logger[method](`{${RAW_MESSAGE_PROP}}`, { ...details, [RAW_MESSAGE_PROP]: message });
      return;
    }
    if (details instanceof Error) {
      logger[method](`{${RAW_MESSAGE_PROP}}`, { error: details, [RAW_MESSAGE_PROP]: message });
      return;
    }
    logger[method](`{${RAW_MESSAGE_PROP}}`, { details, [RAW_MESSAGE_PROP]: message });
  };

  return {
    debug: (message, details) => emit("debug", message, details),
    info: (message, details) => emit("info", message, details),
    warn: (message, details) => emit("warn", message, details),
    error: (message, details) => emit("error", message, details),
    fatal: (message, details) => emit("fatal", message, details),
  };
}

export function runWithLogContext<T>(
  fields: LogContextFields & Record<string, unknown>,
  fn: () => T,
): T {
  const existing = logContextStorage.getStore() ?? {};
  return withContext({ ...existing, ...fields }, fn);
}

export function getAppLogger(component: string): AppLogger {
  return createStructuredLogger(getLogger([PRODUCT_NAME, component]));
}

export async function configureLogging(
  options: ConfigureLoggingOptions,
): Promise<() => Promise<void>> {
  const secretValues = [...(options.secretValues ?? [])]
    .filter((val) => val.trim() !== "")
    .sort((a, b) => b.length - a.length);
  const writeLine = options.writeLine ?? ((line: string) => process.stdout.write(line));

  const stdoutSink: Sink = (record) => {
    writeLine(formatJsonLogLine(record, options.component, secretValues));
  };

  await configure({
    reset: true,
    contextLocalStorage: logContextStorage,
    sinks: {
      stdout: stdoutSink,
    },
    loggers: [
      {
        category: [PRODUCT_NAME],
        lowestLevel: options.level ?? "info",
        sinks: ["stdout"],
      },
      {
        category: ["logtape", "meta"],
        lowestLevel: "warning",
        sinks: ["stdout"],
      },
    ],
  });

  return async () => {
    await dispose();
  };
}
