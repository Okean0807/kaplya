import { createContext, useContext } from "react";

/** «Научный вид»: false shows everyday words, true shows formulas, terms and exact units. */
export const ScienceContext = createContext(false);
export const useScience = () => useContext(ScienceContext);
