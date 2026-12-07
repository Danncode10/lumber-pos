import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import { AuthGate } from "./features/auth/AuthGate";
import "./styles/tokens.css";
import "./styles/app.css";
import { applyTheme, savedTheme } from "./lib/theme";

applyTheme(savedTheme(), false);

const root = document.getElementById("root");
if (root) {
  ReactDOM.createRoot(root).render(
    <React.StrictMode>
      <AuthGate>{(session) => <App session={session} />}</AuthGate>
    </React.StrictMode>,
  );
}
