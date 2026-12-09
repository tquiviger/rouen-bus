import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App.tsx";
import { browserStartEnv, startOfflineCopyWhenReady } from "./offline/startOfflineCopy.ts";
import { browserEnv } from "./router/browserEnv.ts";
import { createNavigator } from "./router/navigator.ts";
import { browserMissingModuleEnv, reloadOnMissingModule } from "./sw/missingModule.ts";
import { browserRegisterEnv, registerServiceWorker } from "./sw/register.ts";
import { browserSilentUpdateEnv, type SilentUpdate, startSilentUpdate } from "./sw/silentUpdate.ts";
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

// Posé avant l'enregistrement : une page peut échouer à charger un module avant l'événement load.
let silentUpdate: SilentUpdate | null = null;
reloadOnMissingModule(
  browserMissingModuleEnv(() =>
    silentUpdate ? silentUpdate.reloadNow() : window.location.reload(),
  ),
);
registerServiceWorker(
  browserRegisterEnv((registration) => {
    silentUpdate = startSilentUpdate(browserSilentUpdateEnv(registration));
  }),
);
startOfflineCopyWhenReady(browserStartEnv());
