import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "@/App";
import { watchInstall } from "@/lib/install";
import { watchSafeArea } from "@/lib/safeArea";
import "@/index.css";

watchInstall();
watchSafeArea();

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    void navigator.serviceWorker.register("/sw.js");
  });
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
