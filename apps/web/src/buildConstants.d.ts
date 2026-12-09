import type { DataMeta } from "@rouen-bus/core";

declare global {
  /** Inliné par vite.config.ts depuis public/data/meta.json. null sans données construites. */
  const __DATA_META__: DataMeta | null;
  /** Inliné par vite.config.ts : instant du build, différent à chaque build même sans données. */
  const __BUILD_ID__: string;
}
