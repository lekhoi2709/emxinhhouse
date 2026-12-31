import React from "react";
import ReactDOM from "react-dom/client";
import { ErrorBoundary } from "./components/ui/ErrorBoundary";
import { LanguageProvider } from "./lib/i18n";
import App from "./App";
import "./styles/globals.css";

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <ErrorBoundary>
      <LanguageProvider>
        <App />
      </LanguageProvider>
    </ErrorBoundary>
  </React.StrictMode>
);
