import "./tailwind.css";
import React from "react";
import { createRoot } from "react-dom/client";
import "@xyflow/react/dist/style.css";
import "@fontsource/commissioner/latin-500.css";
import "@fontsource/commissioner/latin-600.css";
import "@fontsource/commissioner/latin-700.css";
import "@fontsource/instrument-sans/latin-500.css";
import "@fontsource/instrument-sans/latin-600.css";
import "@fontsource/instrument-sans/latin-700.css";
import "@fontsource/source-code-pro/latin-500.css";
import "@fontsource/source-code-pro/latin-600.css";
import "@fontsource/source-code-pro/latin-700.css";
import "./styles.css";
import { App } from "./App";
createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
