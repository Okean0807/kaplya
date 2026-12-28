/** Whether the small scales of the medium stay on the screen. A habit of the person, not a part of the drop: never in its save. */
const PIN_KEY = "kaplya-pulse-pin";

export function loadPin(store: Pick<Storage, "getItem"> | null): boolean {
  try {
    return store?.getItem(PIN_KEY) === "1";
  } catch {
    return false;
  }
}

export function savePin(store: Pick<Storage, "setItem"> | null, pinned: boolean) {
  try {
    store?.setItem(PIN_KEY, pinned ? "1" : "0");
  } catch {
    // private mode: the choice lasts until the page is closed
  }
}
