import "@dopusk/ui";
import { RouterProvider } from "@tanstack/react-router";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { DataProvider } from "./lib/DataProvider";
import { I18nProvider } from "./lib/i18n";
import { createAppRouter } from "./router";

const productName = import.meta.env.VITE_APP_NAME || "dopusk";
const router = createAppRouter(productName);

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
