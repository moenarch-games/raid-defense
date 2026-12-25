import { LocalizationProvider } from "@moritzbrantner/i18n/react";
import React from "react";
import { createRoot } from "react-dom/client";
import "./styles.css";
import { createRaidDefenseI18n } from "./localization";
import { CrashBoundary } from "./MessageScreen";
import RootApp from "./RootApp";
import { supportedLocales } from "./translations";

const rootElement = document.getElementById("root");
if (!rootElement) {
  throw new Error("Missing #root mount point");
}

async function bootstrap(container: HTMLElement) {
  const { i18n } = await createRaidDefenseI18n();

  createRoot(container).render(
    <React.StrictMode>
      <LocalizationProvider fallbackLocale="en" i18n={i18n} supportedLocales={supportedLocales}>
        <CrashBoundary>
          <RootApp />
        </CrashBoundary>
      </LocalizationProvider>
    </React.StrictMode>,
  );
}

bootstrap(rootElement).catch((error: unknown) => {
  // React has not replaced the static loading screen yet, so the message goes there.
  console.error("Raid Defense could not start", error);
  const status = document.getElementById("boot-status");
  if (!status) return;
  status.textContent = "The game could not start. Reload this page to try again.";
  status.closest(".boot-screen")?.classList.add("boot-failed");
});
