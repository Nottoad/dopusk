import type { Locale } from "@dopusk/i18n";

export interface LocalePreferenceEffects {
  apply: (locale: Locale) => void;
  remember: (userId: number, locale: Locale) => void;
  /** `isCurrent` turns false once the session that started the save has ended. */
  save: (locale: Locale, isCurrent: () => boolean) => Promise<unknown>;
  /** Called only for saves of the current session. */
  fail: (error: unknown) => void;
}

export interface LocalePreference {
  /** A profile arrived; the first one of a session sets the locale unless the user already chose one. */
  profileLoaded: (userId: number, locale: Locale) => void;
  /** The user chose a locale: it shows at once and is saved in the background, last choice wins. */
  choose: (locale: Locale) => void;
  /** Sign-out: queued saves are dropped and responses of running ones are ignored. */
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
      const locale = owner.queued;
      owner.queued = undefined;
      owner.saving = true;
      try {
        await effects.save(locale, () => owner === session);
      } catch (error) {
        if (owner === session) effects.fail(error);
      } finally {
        owner.saving = false;
      }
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
      if (session.userId !== undefined) session = { saving: false };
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
    end() {
      session = undefined;
    },
  };
}
