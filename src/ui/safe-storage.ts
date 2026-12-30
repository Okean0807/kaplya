export type KeyStore = Pick<Storage, "getItem" | "setItem" | "removeItem">;

/** Settings of this visit, for a browser that refuses the storage: a page inside a foreign frame often may not touch it. */
const visit = new Map<string, string>();

/** `localStorage` that never throws. Even reading `window.localStorage` throws when the browser blocks it. */
export const safeStorage: KeyStore = {
  getItem(key) {
    try {
      return window.localStorage.getItem(key);
    } catch {
      return visit.get(key) ?? null;
    }
  },
  setItem(key, value) {
    try {
      window.localStorage.setItem(key, value);
    } catch {
      visit.set(key, value);
    }
  },
  removeItem(key) {
    visit.delete(key);
    try {
      window.localStorage.removeItem(key);
    } catch {
      // there is nothing to remove
    }
  },
};
