export async function registerServiceWorker(
  container: Pick<ServiceWorkerContainer, "register"> | undefined,
): Promise<void> {
  try {
    await container?.register("/sw.js");
  } catch {
    // Refused, as in some private windows; the game still works online.
  }
}

// Asks the browser not to evict the stored game and saves.
export async function keepStorage(
  storage: Pick<StorageManager, "persist"> | undefined,
): Promise<void> {
  try {
    await storage?.persist();
  } catch {
    // Nothing depends on the answer.
  }
}
