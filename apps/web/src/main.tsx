import "@dopusk/ui";
import { RouterProvider } from "@tanstack/react-router";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { DataProvider } from "./lib/DataProvider";
import { I18nProvider } from "./lib/i18n";
import { createAppRouter } from "./router";

const productName = import.meta.env.VITE_APP_NAME || "dopusk";
const router = createAppRouter(productName);

try {
  const preference = window.localStorage.getItem("dopusk.themePreference");
  if (preference === "system") {
    window.localStorage.setItem(
      "dopusk.theme",
      window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light",
    );
  } else if (preference === "light" || preference === "dark") {
    window.localStorage.setItem("dopusk.theme", preference);
  }
} catch {
  // Storage is optional.
}

async function bootstrap() {
  if (import.meta.env.DEV && import.meta.env.VITE_USE_MOCKS !== "false") {
    const { startBrowserMocks } = await import("./mocks/browser");
    await startBrowserMocks();
  }

  const rootEl = document.getElementById("root");
  if (rootEl) {
    createRoot(rootEl).render(
      <StrictMode>
        <DataProvider>
          <I18nProvider>
            <RouterProvider router={router} />
          </I18nProvider>
        </DataProvider>
      </StrictMode>,
    );
  }
}

void bootstrap();
