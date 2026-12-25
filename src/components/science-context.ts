import { createContext, useContext } from "react";
import { plainText } from "@/ui/plain-text";

/** «Научные термины»: false shows everyday words, true shows formulas, terms and exact units. */
export const ScienceContext = createContext(false);
export const useScience = () => useContext(ScienceContext);

/** Translator of ready sentences for the current view. */
export function usePlainText(): (text: string) => string {
  const science = useScience();
  return (text) => plainText(text, science);
}
