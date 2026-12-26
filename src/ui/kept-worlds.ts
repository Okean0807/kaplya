import type { WorldKind } from "./easy.ts";

/** The drop that was left when the person switched to the other world: an exact save, so that nothing is lost by one click. */
export type KeptWorld = { raw: string; profileId: string | null };

const DB = "kaplya-worlds";
const STORE = "kept";

function open(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    if (typeof indexedDB === "undefined") return resolve(null);
    try {
      const req = indexedDB.open(DB, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

/** Without IndexedDB the other world lives in memory until the page closes. */
export async function loadKept(kind: WorldKind): Promise<KeptWorld | null> {
  const db = await open();
  if (!db) return null;
  return new Promise((resolve) => {
    const req = db.transaction(STORE, "readonly").objectStore(STORE).get(kind);
    req.onsuccess = () => {
      const v = req.result as Partial<KeptWorld> | undefined;
      resolve(v && typeof v.raw === "string" ? { raw: v.raw, profileId: typeof v.profileId === "string" ? v.profileId : null } : null);
      db.close();
    };
    req.onerror = () => {
      resolve(null);
      db.close();
    };
  });
}

export async function saveKept(kind: WorldKind, kept: KeptWorld): Promise<void> {
  const db = await open();
  if (!db) return;
  await new Promise<void>((resolve) => {
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).put(kept, kind);
    const end = () => {
      resolve();
      db.close();
    };
    tx.oncomplete = end;
    tx.onerror = end;
    tx.onabort = end;
  });
}
