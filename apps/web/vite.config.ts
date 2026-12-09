import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [react()],
  test: {
    // Vitest ne traite aucun CSS par défaut : sans cette option, `tokens.css?raw` arrive vide
    // dans tokens.test.ts (vérifié avec Vitest 5.1).
    css: { include: [/tokens\.css/] },
  },
});
