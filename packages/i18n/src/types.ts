export type Locale = "ru" | "en";

export type TranslationParams = Record<string, string | number>;

export type ReasonGroup =
  | "cancel"
  | "retire"
  | "revoke"
  | "connector"
  | "drift"
  | "auth"
  | "checkPermission"
  | "checkWarning";
