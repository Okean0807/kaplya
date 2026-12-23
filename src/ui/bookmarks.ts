import { formatSimTime } from "./events.ts";
import type { MomentKind } from "./moments.ts";

export type Bookmark = {
  id: number;
  label: string;
  auto: boolean;
  time: number;
  day: number;
  alive: number;
  volumeUl: number;
  profileId: string | null;
  /** Exact save: JSON of World.capture(). */
  raw: string;
};

export const MAX_MANUAL_BOOKMARKS = 6;
export const MAX_AUTO_BOOKMARKS = 4;
/** Model seconds between two automatic bookmarks. */
export const AUTO_BOOKMARK_GAP = 30;
/** Moments worth a bookmark of their own. Divisions happen all the time. */
export const BOOKMARK_MOMENTS: readonly MomentKind[] = ["lysis", "bloom", "drying"];

/** Newest first. The oldest of the same sort (manual or automatic) makes room; the other sort is never touched. */
export function addBookmark(list: readonly Bookmark[], next: Omit<Bookmark, "id" | "day">): Bookmark[] {
  const id = list.reduce((m, b) => Math.max(m, b.id), 0) + 1;
  const all = [{ ...next, id, day: formatSimTime(next.time).day }, ...list];
  let manual = 0;
  let auto = 0;
  return all.filter((b) => (b.auto ? ++auto <= MAX_AUTO_BOOKMARKS : ++manual <= MAX_MANUAL_BOOKMARKS));
}

/** Automatic bookmarks stay apart in model time; after a return to the past the clock starts again. */
export function autoBookmarkDue(list: readonly Bookmark[], time: number): boolean {
  return list.every((b) => !b.auto || Math.abs(b.time - time) >= AUTO_BOOKMARK_GAP);
}

function isBookmark(x: unknown): x is Bookmark {
  if (!x || typeof x !== "object") return false;
  const b = x as Record<string, unknown>;
  return (
    typeof b.id === "number" &&
    typeof b.label === "string" &&
    typeof b.auto === "boolean" &&
    typeof b.time === "number" &&
    typeof b.raw === "string"
  );
}

const DB = "kaplya-bookmarks";
const STORE = "lists";
const KEY = "v1";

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

/** Bookmarks of this browser. Without IndexedDB they live until the page closes. */
export async function loadBookmarks(): Promise<Bookmark[]> {
  const db = await open();
  if (!db) return [];
  return new Promise((resolve) => {
    const req = db.transaction(STORE, "readonly").objectStore(STORE).get(KEY);
    req.onsuccess = () => {
      const list: unknown = req.result;
      resolve(Array.isArray(list) ? list.filter(isBookmark) : []);
      db.close();
    };
    req.onerror = () => {
      resolve([]);
      db.close();
    };
  });
}

export async function saveBookmarks(list: readonly Bookmark[]): Promise<boolean> {
  const db = await open();
  if (!db) return false;
  return new Promise((resolve) => {
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).put([...list], KEY);
    const end = (ok: boolean) => () => {
      resolve(ok);
      db.close();
    };
    tx.oncomplete = end(true);
    tx.onerror = end(false);
    tx.onabort = end(false);
  });
}
