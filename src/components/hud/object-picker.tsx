import { X } from "lucide-react";
import { useScience } from "@/components/science-context";
import type { World } from "@/sim/world";
import { targetText, type Target } from "@/ui/hit-list";
import { isPresent } from "@/ui/xray-target";

const SURFACE = "pointer-events-auto flex min-h-0 flex-col gap-1.5 overflow-y-auto rounded-2xl border border-line bg-ink-2/90 p-2 text-mist backdrop-blur-md";

/** Several objects lie under one finger: the reader says which one is meant. */
export function ObjectPicker({ world, targets, onPick, onClose }: { world: World; targets: readonly Target[]; onPick: (t: Target) => void; onClose: () => void }) {
  const science = useScience();
  return (
    <section aria-label="Что открыть?" className={SURFACE}>
      <Head title="Что открыть?" onClose={onClose} />
      <ul className="grid grid-cols-[minmax(0,1fr)] gap-1">
        {targets.map((t, i) => {
          const { name, note, warn, hue } = targetText(world, t, science);
          return (
            <li key={i}>
              <button type="button" onClick={() => onPick(t)} className="flex min-h-10 w-full items-center gap-2 rounded-xl bg-line/60 px-3 py-2 text-left text-xs hover:bg-line">
                {hue == null ? null : <span aria-hidden className="size-2.5 shrink-0 rounded-full" style={{ background: `hsl(${hue} 70% 58%)` }} />}
                <span className="shrink-0 font-medium">{name}</span>
                <span className={`min-w-0 truncate ${warn ? "text-coral" : "text-muted"}`}>{note}</span>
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
  const { name, note } = targetText(world, target, science);
  const here = target.type !== "thing" || isPresent(world, target.thing);
  return (
    <section aria-label={name} className={SURFACE}>
      <Head title={name} onClose={onClose} />
      <p className="px-1 pb-1 text-xs leading-relaxed text-muted">{here ? note : "Этого объекта в капле уже нет."}</p>
      {target.type === "thing" && here ? (
        <button type="button" onClick={onOpen} className="h-10 rounded-xl bg-biolume px-3 text-xs font-medium text-biolume-ink">
          Открыть разрез
        </button>
      ) : null}
    </section>
  );
}

function Head({ title, onClose }: { title: string; onClose: () => void }) {
  return (
    <div className="flex items-center gap-2 pl-1">
      <h2 className="min-w-0 flex-1 font-display text-base leading-tight">{title}</h2>
      <button type="button" onClick={onClose} aria-label="Закрыть" className="flex size-10 shrink-0 items-center justify-center rounded-xl text-muted hover:text-mist">
        <X className="size-4" />
      </button>
    </div>
  );
}
