import { useEffect, useSyncExternalStore } from "react";
import { firstLang, getLang, onLang, showLang, TITLE, type Lang } from "./lang.ts";

/** A component that asks for the language is drawn again with everything inside it when the language changes; no state is lost. The server never leaves Russian. */
export const useLang = (): Lang => useSyncExternalStore(onLang, getLang, getLang);

/** For the root of a page, with its title when it is not the game: picks the language once the page is alive and shows the page when its words are there. */
export function usePageLang(title: string | null = null): Lang {
  const lang = useLang();
  useEffect(() => {
    const show = () => document.documentElement.removeAttribute("data-lang-wait");
    const wanted = navigator.languages?.length ? navigator.languages : [navigator.language ?? ""];
    let storage: Storage | null = null;
    try {
      storage = window.localStorage;
    } catch {
      // refused by the browser
    }
    void showLang(firstLang(storage, wanted)).finally(show);
  }, []);
  useEffect(() => {
    document.title = title ?? TITLE[lang];
  }, [lang, title]);
  return lang;
}
