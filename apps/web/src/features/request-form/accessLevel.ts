import { gitlabImportAccessLevelSchema } from "@dopusk/contract";
import type { useI18n } from "../../lib/i18n";

export function accessLevelLabel(level: string, t: ReturnType<typeof useI18n>["t"]): string {
  const known = gitlabImportAccessLevelSchema.safeParse(level.toLowerCase());
  return known.success ? t(`catalogImport.accessLevel.${known.data}`) : level;
}
