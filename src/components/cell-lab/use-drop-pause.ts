import { useLayoutEffect, useRef } from "react";
import type { World } from "@/sim/world";

/**
 * The droplet stands still while the laboratory is open and then goes on as before. Leaving the page counts as closing:
 * otherwise the saved droplet would come back paused.
 */
export function useDropPause(world: World, isBusy: () => boolean, onChange: () => void) {
  const calls = useRef({ isBusy, onChange });
  calls.current = { isBusy, onChange };
  useLayoutEffect(() => {
    let held = false;
    const hold = () => {
      if (!world.paused) {
        world.togglePause();
        held = true;
      }
    };
    const release = () => {
      if (held && world.paused) world.togglePause();
      held = false;
    };
    const leave = () => {
      if (!held) return;
      release();
      if (!calls.current.isBusy()) world.persist();
    };
    hold();
    calls.current.onChange();
    window.addEventListener("pagehide", leave);
    window.addEventListener("pageshow", hold);
    return () => {
      window.removeEventListener("pagehide", leave);
      window.removeEventListener("pageshow", hold);
      release();
      calls.current.onChange();
    };
  }, [world]);
}
