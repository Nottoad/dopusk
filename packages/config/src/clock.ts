import { readFileSync } from "node:fs";

export interface ClockLike {
  now(): Date;
}

export type RuntimeEnvMode = "production" | "stand" | "test";

const MAX_CLOCK_CACHE_MS = 1000;

const DURATION_UNITS_MS: Record<string, number> = {
  ms: 1,
  s: 1000,
  m: 60_000,
  h: 3_600_000,
  d: 86_400_000,
};

export const systemClock: ClockLike = {
  now: () => new Date(),
};

export function parseClockOffsetMs(raw: string): number {
  const trimmed = raw.trim();
  if (trimmed === "") {
    return 0;
  }

  if (/^[+-]?\d+$/.test(trimmed)) {
    const parsed = Number(trimmed);
    if (!Number.isSafeInteger(parsed)) {
      throw new Error("Invalid clock offset integer in clock file");
    }
    return parsed;
  }

  const match = /^([+-]?)(\d+(?:\.\d+)?)(ms|s|m|h|d)$/i.exec(trimmed);
  if (!match) {
    throw new Error("Invalid clock offset format in clock file");
  }

  const sign = match[1] === "-" ? -1 : 1;
  const amount = Number(match[2]);
  const unit = (match[3] ?? "").toLowerCase();
  const multiplier = DURATION_UNITS_MS[unit];
  if (!Number.isFinite(amount) || multiplier === undefined) {
    throw new Error("Invalid clock offset unit in clock file");
  }
  return Math.round(sign * amount * multiplier);
}

export interface OffsetFileClockOptions {
  cacheTtlMs?: number;
  baseNow?: () => number;
}

export function createOffsetFileClock(
  filePath: string,
  options: OffsetFileClockOptions = {},
): ClockLike {
  const requestedTtl = options.cacheTtlMs ?? MAX_CLOCK_CACHE_MS;
  const cacheTtlMs = Math.min(Math.max(0, requestedTtl), MAX_CLOCK_CACHE_MS);
  const baseNow = options.baseNow ?? (() => Date.now());

  let cachedOffsetMs = 0;
  let cachedAtMs: number | null = null;

  const readOffsetMs = (): number => {
    try {
      const content = readFileSync(filePath, "utf8");
      return parseClockOffsetMs(content);
    } catch (error) {
      if (error instanceof Error && "code" in error && error.code === "ENOENT") {
        return 0;
      }
      throw error;
    }
  };

  return {
    now: () => {
      const realNow = baseNow();
      if (cachedAtMs === null || realNow - cachedAtMs >= cacheTtlMs) {
        cachedOffsetMs = readOffsetMs();
        cachedAtMs = realNow;
      }
      return new Date(realNow + cachedOffsetMs);
    },
  };
}

export function createClock(config: { env: RuntimeEnvMode; clockFile?: string }): ClockLike {
  if (config.clockFile) {
    if (config.env === "production") {
      throw new Error("Clock offset file is forbidden in production environment");
    }
    return createOffsetFileClock(config.clockFile);
  }
  return systemClock;
}
