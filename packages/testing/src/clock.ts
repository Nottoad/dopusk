import type { Clock } from "@dopusk/core";

export class ManualClock implements Clock {
  private currentMs: number;

  constructor(initial: Date | number | string = new Date("2026-01-01T00:00:00.000Z")) {
    this.currentMs =
      initial instanceof Date
        ? initial.getTime()
        : typeof initial === "string"
          ? new Date(initial).getTime()
          : initial;
    if (!Number.isFinite(this.currentMs)) {
      throw new Error("ManualClock: invalid initial timestamp");
    }
  }

  now(): Date {
    return new Date(this.currentMs);
  }

  advanceBy(ms: number): Date {
    if (!Number.isFinite(ms)) {
      throw new Error("ManualClock.advanceBy: ms must be finite");
    }
    this.currentMs += ms;
    return this.now();
  }

  set(time: Date | number | string): Date {
    const nextMs =
      time instanceof Date
        ? time.getTime()
        : typeof time === "string"
          ? new Date(time).getTime()
          : time;
    if (!Number.isFinite(nextMs)) {
      throw new Error("ManualClock.set: invalid timestamp");
    }
    this.currentMs = nextMs;
    return this.now();
  }
}
