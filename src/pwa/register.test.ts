import { describe, expect, it, vi } from "vitest";
import { keepStorage, registerServiceWorker } from "./register.ts";

describe("registerServiceWorker", () => {
  it("registers the worker", async () => {
    const register = vi.fn<ServiceWorkerContainer["register"]>();
    await registerServiceWorker({ register });
    expect(register).toHaveBeenCalledWith("/sw.js");
  });

  it("does nothing without service worker support", async () => {
    await expect(registerServiceWorker(undefined)).resolves.toBeUndefined();
  });

  it("ignores a refused registration", async () => {
    const register = () => Promise.reject(new Error("refused"));
    await expect(registerServiceWorker({ register })).resolves.toBeUndefined();
  });
});

describe("keepStorage", () => {
  it("asks for persistent storage", async () => {
    const persist = vi.fn<StorageManager["persist"]>();
    await keepStorage({ persist });
    expect(persist).toHaveBeenCalledOnce();
  });

  it("does nothing without storage support", async () => {
    await expect(keepStorage(undefined)).resolves.toBeUndefined();
  });

  it("ignores a refused request", async () => {
    const persist = () => Promise.reject(new Error("refused"));
    await expect(keepStorage({ persist })).resolves.toBeUndefined();
  });
});
