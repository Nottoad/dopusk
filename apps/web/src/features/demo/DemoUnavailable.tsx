import { Panel, ThemeProvider } from "@dopusk/ui";
import { useI18n } from "../../lib/i18n";
import { DemoBanner } from "./DemoBanner";
import { demoInstallUrl } from "./demo";

function storedTheme(): "light" | "dark" {
  try {
    return window.localStorage.getItem("dopusk.theme") === "dark" ? "dark" : "light";
  } catch {
    return "light";
  }
}

export function DemoUnavailable() {
  const { t, locale } = useI18n();
  return (
    <ThemeProvider theme={storedTheme()}>
      <div className="demo-page">
        <DemoBanner />
        <div className="auth-shell">
          <div className="auth-box">
            <Panel>
              <div className="auth-body">
                <h1 className="h2">{t("demo.unavailableTitle")}</h1>
                <p className="mu">{t("demo.unavailableBody")}</p>
                <a className="btn s m" href={demoInstallUrl(locale)}>
                  {t("demo.runYourself")}
                </a>
              </div>
            </Panel>
          </div>
        </div>
      </div>
    </ThemeProvider>
  );
}
