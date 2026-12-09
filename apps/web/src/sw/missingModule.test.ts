import { describe, expect, it, vi } from "vitest";
import { type MissingModuleEnv, reloadOnMissingModule } from "./missingModule.ts";

function env(overrides: Partial<MissingModuleEnv> = {}) {
  let listener: (() => void) | undefined;
  const stored = new Map<string, string>();
  const reload = vi.fn();
  const value: MissingModuleEnv = {
    onModuleError: (l) => {
      listener = l;
    },
    online: () => true,
    storage: () => ({
      getItem: (key) => stored.get(key) ?? null,
      setItem: (key, item) => {
        stored.set(key, item);
      },
    }),
    buildId: "2026-12-08T05:00:00.000Z",
    reload,
    ...overrides,
  };
  return { value, reload, stored, fail: () => listener?.() };
}

describe("reloadOnMissingModule", () => {
  it("recharge une seule fois pour un même build", () => {
    const first = env();
    reloadOnMissingModule(first.value);
    first.fail();
    expect(first.reload).toHaveBeenCalledOnce();

    // Après le rechargement, la session garde la marque : le même build ne recharge plus.
    const again = env({ storage: first.value.storage });
    reloadOnMissingModule(again.value);
    again.fail();
    expect(again.reload).not.toHaveBeenCalled();
  });

  it("recharge de nouveau pour un build plus récent", () => {
    const first = env();
    reloadOnMissingModule(first.value);
    first.fail();
    const next = env({ storage: first.value.storage, buildId: "2026-12-09T05:00:00.000Z" });
    reloadOnMissingModule(next.value);
    next.fail();
    expect(next.reload).toHaveBeenCalledOnce();
  });

  it("ne recharge pas hors ligne : le module n'est pas introuvable, le réseau manque", () => {
    const { value, reload, fail } = env({ online: () => false });
    reloadOnMissingModule(value);
    fail();
    expect(reload).not.toHaveBeenCalled();
  });

  it("ne recharge pas sans stockage de session : rien n'empêcherait une boucle", () => {
    const { value, reload, fail } = env({
      storage: () => {
        throw new Error("SecurityError");
      },
    });
    reloadOnMissingModule(value);
    fail();
    expect(reload).not.toHaveBeenCalled();
  });
});
