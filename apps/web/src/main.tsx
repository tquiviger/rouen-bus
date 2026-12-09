import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App.tsx";
import { browserStartEnv, startOfflineCopyWhenReady } from "./offline/startOfflineCopy.ts";
import { browserEnv } from "./router/browserEnv.ts";
import { createNavigator } from "./router/navigator.ts";
import { browserRegisterEnv, registerServiceWorker } from "./sw/register.ts";
import "./design/global.css";

const root = document.getElementById("root");
if (!root) {
  throw new Error("Élément #root introuvable dans index.html");
}

createRoot(root).render(
  <StrictMode>
    <App navigator={createNavigator(browserEnv())} />
  </StrictMode>,
);

registerServiceWorker(browserRegisterEnv());
startOfflineCopyWhenReady(browserStartEnv());
