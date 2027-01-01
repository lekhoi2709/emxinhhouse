import React from "react";
import ReactDOM from "react-dom/client";
import "@fontsource-variable/lora";
import "@fontsource-variable/plus-jakarta-sans";
import { ErrorBoundary } from "./components/ui/ErrorBoundary";
import { ToastProvider } from "./components/ui/Toast";
import { LanguageProvider } from "./lib/i18n";
import { PreferencesProvider } from "./lib/preferences";
import App from "./App";
import "./styles/globals.css";

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <ErrorBoundary>
      <PreferencesProvider>
        <LanguageProvider>
          <ToastProvider>
            <App />
          </ToastProvider>
        </LanguageProvider>
      </PreferencesProvider>
    </ErrorBoundary>
  </React.StrictMode>
);
