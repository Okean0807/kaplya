import type { CSSProperties } from "react";
import { EVAP_FACTOR, EVAP_NAME, EVAP_NOTE, EVAP_PACE, type EvapMode, type EvapNote } from "../ui/evaporation.ts";

export type EvaporationControl = { mode: EvapMode; /** What the water really does now. */ now: EvapNote; onMode: (mode: EvapMode) => void };

const MODES = Object.keys(EVAP_PACE) as EvapMode[];

/** Three speeds of drying, one of them pressed, and a line about what the water does now. */
export function EvaporationSwitch({ mode, now, onMode, factors = false }: EvaporationControl & { factors?: boolean }) {
  return (
    <div data-evaporation={mode} className="flex min-w-0 flex-col items-center gap-1">
      <div className="flex max-w-full flex-wrap items-center justify-center gap-x-2 gap-y-1">
        <span className="text-xs">Испарение</span>
        <span role="group" aria-label="Испарение" className="kaplya-switch flex">
          {MODES.map((m) => (
            <button key={m} type="button" data-evap={m} aria-pressed={mode === m} onClick={() => onMode(m)} style={{ "--tone": "#2b86a8" } as CSSProperties} className="kaplya-switch-item h-10 whitespace-nowrap px-3 text-xs font-semibold leading-tight">
              {EVAP_NAME[m]}
              {factors ? <span className="block font-normal">{EVAP_FACTOR[m]}</span> : null}
            </button>
          ))}
        </span>
      </div>
      <p data-evap-now={now} role="status" className={`m-0 text-center text-xs ${factors ? "" : "[@media(max-height:430px)]:sr-only"}`}>
        {EVAP_NOTE[now]}
      </p>
    </div>
  );
}
