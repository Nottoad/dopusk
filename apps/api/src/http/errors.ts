import {
  AppError,
  ERROR_CODES,
  type ErrorCode,
  type ErrorEnvelope,
  REJECTION_REASONS,
  type ValidationIssue,
} from "@dopusk/core";
import { z } from "zod";
import { SECURITY_HEADERS } from "./security";

export const errorCodeSchema = z.enum(ERROR_CODES);
export const rejectionReasonSchema = z.enum(REJECTION_REASONS);

export const errorEnvelopeSchema = z.object({
  code: errorCodeSchema,
  message: z.string(),
  details: z.record(z.string(), z.unknown()).optional(),
});

export const ERROR_HTTP_STATUS: Record<ErrorCode, number> = {
  unauthenticated: 401,
  forbidden: 403,
  not_found: 404,
  conflict: 409,
  validation: 422,
  not_implemented: 501,
  internal: 500,
};

export interface ErrorLogger {
  warn?: (message: string, details?: unknown) => void;
  error: (message: string, details?: unknown) => void;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function extractValidationIssues(error: unknown): ValidationIssue[] {
  if (!isRecord(error) || !Array.isArray(error.all)) {
    return [];
  }
  const issues: ValidationIssue[] = [];
  for (const entry of error.all) {
    if (!isRecord(entry)) continue;
    const rawPath = entry.path;
    const path = typeof rawPath === "string" && rawPath.length > 0 ? rawPath : "root";
    const rawMsg = entry.message ?? entry.summary;
    const message = typeof rawMsg === "string" && rawMsg.length > 0 ? rawMsg : "Invalid value";
    issues.push({ path, message });
  }
  return issues;
}

export function jsonErrorResponse(status: number, body: ErrorEnvelope): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      ...SECURITY_HEADERS,
    },
  });
}

export function mapErrorToResponse(
  code: string | number,
  error: unknown,
  logger: ErrorLogger,
): Response {
  if (error instanceof AppError) {
    if (error.code === "internal") {
      logger.error("Internal application error", error);
      return jsonErrorResponse(500, {
        code: "internal",
        message: "Internal server error",
      });
    }
    const envelope: ErrorEnvelope =
      error.details !== undefined
        ? { code: error.code, message: error.message, details: error.details }
        : { code: error.code, message: error.message };
    return jsonErrorResponse(ERROR_HTTP_STATUS[error.code], envelope);
  }

  if (code === "VALIDATION") {
    const issues = extractValidationIssues(error);
    return jsonErrorResponse(ERROR_HTTP_STATUS.validation, {
      code: "validation",
      message: "Validation failed",
      ...(issues.length > 0 ? { details: { issues } } : {}),
    });
  }

  if (code === "PARSE") {
    return jsonErrorResponse(400, {
      code: "validation",
      message: "Malformed request body",
    });
  }

  if (code === "NOT_FOUND") {
    return jsonErrorResponse(ERROR_HTTP_STATUS.not_found, {
      code: "not_found",
      message: "Not found",
    });
  }

  logger.error("Unhandled API error", error);
  return jsonErrorResponse(500, {
    code: "internal",
    message: "Internal server error",
  });
}
