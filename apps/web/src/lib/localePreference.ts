import type { Locale } from "@dopusk/i18n";

export interface LocalePreferenceEffects {
  apply: (locale: Locale) => void;
  remember: (userId: number, locale: Locale) => void;
  /**
   * Saves the choice to the profile of `userId` only. `isCurrent` turns false once the session
   * that started the save has ended.
   */
  save: (userId: number, locale: Locale, isCurrent: () => boolean) => Promise<unknown>;
  /** Whether the latest choice of the current session failed to save. */
  setFailed: (failed: boolean) => void;
}

export interface LocalePreference {
  /** A profile arrived; the first one of a session sets the locale unless the user already chose one. */
  profileLoaded: (userId: number, locale: Locale) => void;
  /** The user chose a locale: it shows at once and is saved in the background, last choice wins. */
  choose: (locale: Locale) => void;
  /** Saves the latest choice again after a failure. */
  retry: () => void;
  /** Sign-out or the shell is gone: queued saves are dropped and responses of running ones are ignored. */
  end: () => void;
}

interface Session {
  userId?: number;
  chosen?: Locale;
  queued?: Locale;
  saving: boolean;
}

export function createLocalePreference(effects: LocalePreferenceEffects): LocalePreference {
  let session: Session | undefined = { saving: false };

  const flush = async (owner: Session): Promise<void> => {
    while (
      owner === session &&
      owner.userId !== undefined &&
      !owner.saving &&
      owner.queued !== undefined
    ) {
      const userId = owner.userId;
      const locale = owner.queued;
      owner.queued = undefined;
      owner.saving = true;
      let failed = false;
      try {
        await effects.save(userId, locale, () => owner === session);
      } catch {
        failed = true;
      }
      owner.saving = false;
      if (owner === session && owner.queued === undefined) effects.setFailed(failed);
    }
  };

  return {
    profileLoaded(userId, locale) {
      if (!session) return;
      if (session.userId === userId) {
        if (session.chosen !== undefined && session.chosen !== locale) {
          effects.remember(userId, session.chosen);
        }
        return;
      }
      if (session.userId !== undefined) {
        session = { saving: false };
        effects.setFailed(false);
      }
      session.userId = userId;
      if (session.chosen === undefined) {
        effects.apply(locale);
        return;
      }
      if (session.chosen !== locale) effects.remember(userId, session.chosen);
      void flush(session);
    },
    choose(locale) {
      if (!session) return;
      session.chosen = locale;
      session.queued = locale;
      effects.apply(locale);
      if (session.userId !== undefined) effects.remember(session.userId, locale);
      void flush(session);
    },
    retry() {
      if (!session || session.chosen === undefined) return;
      session.queued = session.chosen;
      void flush(session);
    },
    end() {
      session = undefined;
      effects.setFailed(false);
    },
  };
}
