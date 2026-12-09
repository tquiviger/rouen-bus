import { describe, expect, it, vi } from "vitest";
import { type StartEnv, startOfflineCopyWhenReady } from "./startOfflineCopy.ts";

function env(overrides: Partial<StartEnv> = {}) {
  let loadListener: (() => void) | undefined;
  let onlineListener: (() => void) | undefined;
  const start = vi.fn();
  const value: StartEnv = {
    enabled: true,
    supported: true,
    loaded: () => false,
    onLoad: (listener) => {
      loadListener = listener;
    },
    online: () => true,
    onOnline: (listener) => {
      onlineListener = listener;
    },
    start,
    ...overrides,
  };
  return {
    value,
    start,
    fireLoad: () => loadListener?.(),
    fireOnline: () => onlineListener?.(),
  };
}

describe("startOfflineCopyWhenReady", () => {
  it("attend l'événement load", () => {
    const { value, start, fireLoad } = env();
    startOfflineCopyWhenReady(value);
    expect(start).not.toHaveBeenCalled();
    fireLoad();
    expect(start).toHaveBeenCalledTimes(1);
  });

  it("hors ligne, attend le retour du réseau et le revérifie à l'événement online", () => {
    let online = false;
    const { value, start, fireOnline } = env({ loaded: () => true, online: () => online });
    startOfflineCopyWhenReady(value);
    fireOnline();
    expect(start).not.toHaveBeenCalled();
    online = true;
    fireOnline();
    expect(start).toHaveBeenCalledTimes(1);
  });

  it("ne démarre pas en développement ni sans Cache Storage", () => {
    for (const overrides of [{ enabled: false }, { supported: false }]) {
      const { value, start } = env({ loaded: () => true, ...overrides });
      startOfflineCopyWhenReady(value);
      expect(start).not.toHaveBeenCalled();
    }
  });
});
