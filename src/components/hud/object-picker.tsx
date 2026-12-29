import { CellArt, GLASS, InspectHead, SignArt } from "@/components/hud/inspect-card";
import { Icon } from "@/components/easy/icons";
import { useScience } from "@/components/science-context";
import type { World } from "@/sim/world";
import { targetText, type Target } from "@/ui/hit-list";
import { artOf } from "@/ui/inspect-art";
import { isPresent } from "@/ui/xray-target";

const SURFACE = `${GLASS} mx-auto flex min-h-0 w-full max-w-sm flex-col gap-2 overflow-y-auto overscroll-contain p-2.5`;

function TargetArt({ world, target, small }: { world: World; target: Target; small?: boolean }) {
  return target.type === "cell" ? <CellArt world={world} id={target.id} small={small} /> : <SignArt art={artOf(target)} small={small} />;
}

/** Several objects lie under one finger: the reader says which one is meant. */
export function ObjectPicker({ world, targets, onPick, onClose }: { world: World; targets: readonly Target[]; onPick: (t: Target) => void; onClose: () => void }) {
  const science = useScience();
  return (
    <section aria-label="Что открыть?" data-inspect="picker" className={SURFACE}>
      <InspectHead title="Что открыть?" onClose={onClose} />
      <ul className="grid grid-cols-[minmax(0,1fr)] gap-1.5">
        {targets.map((t, i) => {
          const { name, note, life, warn } = targetText(world, t, science);
          return (
            <li key={i}>
              <button type="button" onClick={() => onPick(t)} className="flex min-h-12 w-full items-center gap-2.5 rounded-2xl border border-white/15 bg-white/10 px-2 py-1.5 text-left hover:bg-white/20">
                <TargetArt world={world} target={t} small />
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold leading-tight text-white">{name}</span>
                  <span className={`block text-xs leading-snug ${warn ? "text-coral" : "text-mist"}`}>{life ?? note}</span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** Short card of anything that is not a cell. Viruses, spores, vesicles and DNA have a section, food and poison do not. */
export function ObjectCard({ world, target, onOpen, onClose }: { world: World; target: Target; onOpen: () => void; onClose: () => void }) {
  const science = useScience();
  const { name, note, life } = targetText(world, target, science);
  const here = target.type !== "thing" || isPresent(world, target.thing);
  return (
    <section aria-label={name} data-inspect="object" className={SURFACE}>
      <InspectHead art={<TargetArt world={world} target={target} />} title={name} onClose={onClose}>
        <p className="mt-0.5 text-xs leading-snug text-mist">{here ? (life ?? note) : "Этого объекта в капле уже нет."}</p>
      </InspectHead>
      {here && life ? <p className="px-1 text-xs leading-relaxed text-muted">{note}</p> : null}
      {target.type === "thing" && here ? (
        <button type="button" onClick={onOpen} className="flex h-10 shrink-0 items-center gap-1.5 self-end rounded-full border border-white/30 bg-[#6d45b0] pl-2.5 pr-4 text-sm font-semibold text-white hover:bg-[#7b52c4]">
          <Icon id="peek" className="size-6" />
          Открыть разрез
        </button>
      ) : null}
    </section>
  );
}
