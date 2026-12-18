import React from "react";
import ReactDOM from "react-dom/client";
import "../styles/tokens.css";
import "../styles/app.css";
import "./tablet.css";

// The tablet is used in a bright shop: always the light look.
document.documentElement.dataset.theme = "light";
import { TabletApp } from "./TabletApp";

const root = document.getElementById("root");
if (root) {
  ReactDOM.createRoot(root).render(
    <React.StrictMode>
      <TabletApp />
    </React.StrictMode>,
  );
}
