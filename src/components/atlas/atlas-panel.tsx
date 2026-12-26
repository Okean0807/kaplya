import { useState } from "react";
import { useScience } from "@/components/science-context";
import type { World } from "@/sim/world";
import { ATLAS, ATLAS_GROUPS, BLOOD_ABSENT, originOf, sowEntry, sowRefusal, type AtlasEntry, type AtlasGroupId, type SowResult } from "@/ui/atlas";

export type AtlasLinks = {
  world: World;
  isBusy: () => boolean;
  onChanged: () => void;
  onView: (e: AtlasEntry) => void;
  onReagent: (id: string) => void;
};

const BUTTON = "min-h-10 rounded-xl px-3 text-xs disabled:opacity-45";

/** Everything that can be met in the drop, in five groups. */
export function AtlasPanel({ world, isBusy, onChanged, onView, onReagent }: AtlasLinks) {
  const science = useScience();
  const i = science ? 1 : 0;
  const [group, setGroup] = useState<AtlasGroupId>("alive");
  const [result, setResult] = useState<SowResult | null>(null);
  const blood = world.blood !== null;
  const all = [...ATLAS, ...BLOOD_ABSENT];
  const ofBlood = (e: AtlasEntry) => e.absent || e.id.startsWith("blood-");
  // in plasma its own cells come first
  const entries = blood ? [...all.filter(ofBlood), ...all.filter((e) => !ofBlood(e))] : all;
  return (
    <div className="mt-2">
      <div className="flex flex-wrap gap-1" role="group" aria-label="Группы атласа">
        {ATLAS_GROUPS.map((g) => (
          <button key={g.id} type="button" aria-pressed={group === g.id} onClick={() => setGroup(g.id)} className={`${BUTTON} ${group === g.id ? "bg-biolume font-medium text-biolume-ink" : "bg-line/70 text-mist hover:bg-line"}`}>
            {g.label}
          </button>
        ))}
      </div>
      <p className="mt-2 text-xs text-muted">{ATLAS_GROUPS.find((g) => g.id === group)!.note}</p>
      <p role="status" className={`min-h-4 text-xs ${result && !result.ok ? "text-coral" : "text-biolume"}`}>
        {result?.text ?? ""}
      </p>
      <ul className="mt-1 grid gap-2">
        {entries.filter((e) => e.group === group).map((e) => {
          const origin = originOf(e, blood);
          const refusal = e.sow ? sowRefusal(world, e, isBusy()) : null;
          return (
            <li key={e.id} className="rounded-xl border border-line/70 p-2.5">
              <h3 className="text-sm font-medium text-mist">
                {e.name[i]}
                {e.absent ? <span className="ml-2 rounded-full border border-dashed border-mist/50 px-2 py-0.5 text-[11px] font-normal">Из учебника · в капле нет</span> : null}
              </h3>
              <p className="mt-0.5 text-xs text-mist">{e.text[i]}</p>
              {origin ? <p className="mt-1 text-xs text-muted">{origin[i]}</p> : null}
              {refusal ? <p id={`atlas-no-${e.id}`} className="mt-1 text-xs text-muted">{refusal}</p> : null}
              {e.model || e.sow || (e.reagent && !blood) ? (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {e.model ? (
                    <button type="button" aria-label={`Открыть в 3D: ${e.name[i]}`} onClick={() => onView(e)} className={`${BUTTON} bg-line/70 text-mist hover:bg-line`}>
                      Открыть в 3D
                    </button>
                  ) : null}
                  {e.sow ? (
                    <button
                      type="button"
                      disabled={refusal != null}
                      aria-describedby={refusal ? `atlas-no-${e.id}` : undefined}
                      aria-label={`${e.sow.type === "cells" ? "Посеять" : "Выпустить"} в каплю: ${e.name[i]}`}
                      onClick={() => {
                        setResult(sowEntry(world, e, isBusy(), science));
                        onChanged();
                      }}
                      className={`${BUTTON} border border-biolume/60 text-biolume hover:bg-biolume/10`}
                    >
                      {e.sow.type === "cells" ? "Посеять в каплю" : "Выпустить в каплю"}
                    </button>
                  ) : null}
                  {e.reagent && !blood ? (
                    <button type="button" aria-label={`Открыть среди реагентов: ${e.name[i]}`} onClick={() => onReagent(e.reagent!)} className={`${BUTTON} bg-line/70 text-mist hover:bg-line`}>
                      Открыть среди реагентов
                    </button>
                  ) : null}
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
