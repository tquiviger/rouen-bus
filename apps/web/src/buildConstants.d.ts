import type { DataMeta } from "@rouen-bus/core";

declare global {
  /** Inliné par vite.config.ts depuis public/data/meta.json. null sans données construites. */
  const __DATA_META__: DataMeta | null;
}
