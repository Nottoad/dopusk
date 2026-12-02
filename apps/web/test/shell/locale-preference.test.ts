import type { Locale } from "@dopusk/i18n";
import { describe, expect, it } from "vitest";
import { createProfilePreference } from "../../src/lib/profilePreference";

interface PendingSave {
  locale: Locale;
  isCurrent: () => boolean;
  resolve: () => void;
  reject: (error: unknown) => void;
}

function setup() {
  const applied: Locale[] = [];
  const remembered: Array<[number, Locale]> = [];
  const failedStates: boolean[] = [];
  const saves: PendingSave[] = [];
  let inFlight = 0;
  let maxInFlight = 0;
  const preference = createProfilePreference({
    apply: (locale) => applied.push(locale),
    remember: (userId, locale) => remembered.push([userId, locale]),
    save: (_userId, locale, isCurrent) => {
      inFlight += 1;
      maxInFlight = Math.max(maxInFlight, inFlight);
      return new Promise<void>((resolve, reject) => {
        saves.push({
          locale,
          isCurrent,
          resolve: () => {
            inFlight -= 1;
            resolve();
          },
          reject: (error) => {
            inFlight -= 1;
            reject(error);
          },
        });
      });
    },
    setFailed: (failed) => failedStates.push(failed),
  });
  return {
    preference,
    applied,
    remembered,
    failedStates,
    saves,
    maxInFlight: () => maxInFlight,
  };
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("locale preference model (#56)", () => {
  it("applies only the first profile of a session when the user has not chosen", () => {
    const { preference, applied, saves } = setup();
    preference.profileLoaded(1, "en");
    preference.profileLoaded(1, "ru");
    expect(applied).toEqual(["en"]);
    expect(saves).toHaveLength(0);
  });

  it("applies a choice at once and saves it in the background", () => {
    const { preference, applied, remembered, saves } = setup();
    preference.profileLoaded(1, "en");
    preference.choose("ru");
    expect(applied).toEqual(["en", "ru"]);
    expect(remembered).toEqual([[1, "ru"]]);
    expect(saves.map((save) => save.locale)).toEqual(["ru"]);
  });

  it("keeps the chosen locale when a later profile of the same user brings another one", () => {
    const { preference, applied, remembered } = setup();
    preference.profileLoaded(1, "en");
    preference.choose("ru");
    preference.profileLoaded(1, "en");
    expect(applied).toEqual(["en", "ru"]);
    expect(remembered).toEqual([
      [1, "ru"],
      [1, "ru"],
    ]);
  });

  it("queues a choice made before the profile and sends it once the profile arrives", () => {
    const { preference, applied, remembered, saves } = setup();
    preference.choose("ru");
    expect(applied).toEqual(["ru"]);
    expect(saves).toHaveLength(0);
    preference.profileLoaded(1, "en");
    expect(applied).toEqual(["ru"]);
    expect(remembered).toEqual([[1, "ru"]]);
    expect(saves.map((save) => save.locale)).toEqual(["ru"]);
  });

  it("runs one save at a time and collapses queued choices into the last one", async () => {
    const { preference, failedStates, saves, maxInFlight } = setup();
    preference.profileLoaded(1, "en");
    preference.choose("ru");
    preference.choose("en");
    preference.choose("ru");
    preference.choose("en");
    expect(saves.map((save) => save.locale)).toEqual(["ru"]);
    saves[0]?.resolve();
    await settle();
    expect(saves.map((save) => save.locale)).toEqual(["ru", "en"]);
    expect(failedStates).toEqual([]);
    saves[1]?.resolve();
    await settle();
    expect(saves).toHaveLength(2);
    expect(failedStates).toEqual([false]);
    expect(maxInFlight()).toBe(1);
  });

  it("reports a failed save without rolling the choice back until a later save succeeds", async () => {
    const { preference, applied, failedStates, saves } = setup();
    preference.profileLoaded(1, "en");
    preference.choose("ru");
    saves[0]?.reject(new Error("save failed"));
    await settle();
    expect(failedStates).toEqual([true]);
    expect(applied).toEqual(["en", "ru"]);
    preference.choose("en");
    expect(saves.map((save) => save.locale)).toEqual(["ru", "en"]);
    saves[1]?.resolve();
    await settle();
    expect(failedStates).toEqual([true, false]);
  });

  it("retries the latest choice after a failure", async () => {
    const { preference, applied, failedStates, saves } = setup();
    preference.profileLoaded(1, "en");
    preference.choose("ru");
    preference.choose("en");
    saves[0]?.reject(new Error("save failed"));
    await settle();
    expect(failedStates).toEqual([]);
    saves[1]?.reject(new Error("save failed"));
    await settle();
    expect(failedStates).toEqual([true]);
    preference.retry();
    expect(saves.map((save) => save.locale)).toEqual(["ru", "en", "en"]);
    saves[2]?.resolve();
    await settle();
    expect(failedStates).toEqual([true, false]);
    expect(applied).toEqual(["en", "ru", "en"]);
  });

  it("drops queued saves and ignores running ones after sign-out", async () => {
    const { preference, applied, remembered, failedStates, saves } = setup();
    preference.profileLoaded(1, "en");
    preference.choose("ru");
    preference.choose("en");
    preference.end();
    expect(saves[0]?.isCurrent()).toBe(false);
    saves[0]?.reject(new Error("expired"));
    await settle();
    preference.profileLoaded(1, "ru");
    preference.choose("ru");
    preference.retry();
    expect(saves).toHaveLength(1);
    expect(failedStates).toEqual([false]);
    expect(applied).toEqual(["en", "ru", "en"]);
    expect(remembered).toEqual([
      [1, "ru"],
      [1, "en"],
    ]);
  });

  it("does not report the failure of a save that outlived its session", async () => {
    const { preference, failedStates, saves } = setup();
    preference.profileLoaded(1, "en");
    preference.choose("ru");
    preference.profileLoaded(2, "en");
    saves[0]?.reject(new Error("expired"));
    await settle();
    expect(failedStates).toEqual([false]);
  });

  it("starts a new session when another user's profile arrives", async () => {
    const { preference, applied, failedStates, saves } = setup();
    preference.profileLoaded(1, "en");
    preference.choose("ru");
    preference.choose("en");
    preference.profileLoaded(2, "en");
    expect(applied).toEqual(["en", "ru", "en", "en"]);
    expect(saves[0]?.isCurrent()).toBe(false);
    preference.choose("ru");
    expect(saves.map((save) => save.locale)).toEqual(["ru", "ru"]);
    expect(saves[1]?.isCurrent()).toBe(true);
    saves[0]?.reject(new Error("expired"));
    await settle();
    expect(failedStates).toEqual([false]);
    expect(saves).toHaveLength(2);
  });
});
