import type { Locale } from "@dopusk/i18n";

export interface ProfilePreferenceEffects<T extends string = Locale> {
  apply: (value: T) => void;
  remember: (userId: number, value: T) => void;
  /**
   * Saves the choice to the profile of `userId` only. `isCurrent` turns false once the session
   * that started the save has ended.
   */
  save: (userId: number, value: T, isCurrent: () => boolean) => Promise<unknown>;
  /** Whether the latest choice of the current session failed to save. */
  setFailed: (failed: boolean) => void;
}

export interface ProfilePreference<T extends string = Locale> {
  /** A profile arrived; the first one of a session sets the preference unless the user already chose one. */
  profileLoaded: (userId: number, value: T) => void;
  /** The user chose a preference: it shows at once and is saved in the background, last choice wins. */
  choose: (value: T) => void;
  /** Saves the latest choice again after a failure. */
  retry: () => void;
  /** Sign-out or the shell is gone: queued saves are dropped and responses of running ones are ignored. */
  end: () => void;
}

interface Session<T extends string> {
  userId?: number;
  chosen?: T;
  queued?: T;
  saving: boolean;
}

export function createProfilePreference<T extends string = Locale>(
  effects: ProfilePreferenceEffects<T>,
): ProfilePreference<T> {
  let session: Session<T> | undefined = { saving: false };

  const flush = async (owner: Session<T>): Promise<void> => {
    while (
      owner === session &&
      owner.userId !== undefined &&
      !owner.saving &&
      owner.queued !== undefined
    ) {
      const userId = owner.userId;
      const value = owner.queued;
      owner.queued = undefined;
      owner.saving = true;
      let failed = false;
      try {
        await effects.save(userId, value, () => owner === session);
      } catch {
        failed = true;
      }
      owner.saving = false;
      if (owner === session && owner.queued === undefined) effects.setFailed(failed);
    }
  };

  return {
    profileLoaded(userId, value) {
      if (!session) return;
      if (session.userId === userId) {
        if (session.chosen !== undefined && session.chosen !== value) {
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
        effects.apply(value);
        return;
      }
      if (session.chosen !== value) effects.remember(userId, session.chosen);
      void flush(session);
    },
    choose(value) {
      if (!session) return;
      session.chosen = value;
      session.queued = value;
      effects.apply(value);
      if (session.userId !== undefined) effects.remember(session.userId, value);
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
