import { useSyncExternalStore } from "react";
import { diary } from "@/ui/cell-diary";

/** Draws the component again when the observations of the cells change. */
export const useDiary = () => useSyncExternalStore(diary.subscribe, diary.stamp, () => 0);
