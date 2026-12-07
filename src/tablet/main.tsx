import React from "react";
import ReactDOM from "react-dom/client";
import "../styles/tokens.css";
import "../styles/app.css";
import "./tablet.css";
import { TabletApp } from "./TabletApp";

const root = document.getElementById("root");
if (root) {
  ReactDOM.createRoot(root).render(
    <React.StrictMode>
      <TabletApp />
    </React.StrictMode>,
  );
}
