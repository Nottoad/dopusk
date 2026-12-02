import { useI18n } from "../../lib/i18n";
import { demoInstallUrl } from "./demo";

export function DemoBanner() {
  const { t, locale } = useI18n();
  return (
    <div className="demo-bar" role="note">
      <span>{t("demo.banner")}</span>
      <a href={demoInstallUrl(locale)}>{t("demo.runYourself")}</a>
    </div>
  );
}
