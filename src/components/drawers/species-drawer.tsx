import { useState } from "react";
import { X } from "lucide-react";
import { AtlasPanel, type AtlasLinks } from "@/components/atlas/atlas-panel";
import { useScience } from "@/components/science-context";
import type { Snapshot } from "@/sim/world";
import type { BloodFamily } from "@/ui/blood-look";
import { roleName } from "@/ui/plain-language";

/** Living species with the family tree of the chosen one, and the atlas of everything that can be met in the drop. */
export function SpeciesDrawer({
  snap,
  atlas,
  onPick,
  onClose,
  nameOf,
  families,
}: {
  snap: Snapshot;
  atlas: AtlasLinks | null;
  onPick: (lineage: number) => void;
  onClose: () => void;
  /** In the plasma drop a family is called by the kind of its cells instead of a pond role. */
  nameOf?: (lineage: number) => string | null;
  /** In the plasma drop: one row for each kind of cell instead of one for each lineage. */
  families?: BloodFamily[] | null;
}) {
  const science = useScience();
  const [tab, setTab] = useState<"living" | "atlas">("living");
  return (
    <div className="sm:max-h-[min(60dvh,32rem)] sm:overflow-y-auto rounded-2xl border border-line bg-ink-2/90 p-3 backdrop-blur-md">
      <div className="flex items-center justify-between gap-2">
        <div className="flex gap-1" role="group" aria-label="Что показать">
          {(["living", "atlas"] as const).map((id) => (
            <button
              key={id}
              type="button"
              aria-pressed={tab === id}
              onClick={() => setTab(id)}
              className={`min-h-10 rounded-xl px-3 font-display text-base leading-tight ${tab === id ? "bg-line text-mist" : "text-muted hover:text-mist"}`}
            >
              {id === "living" ? "Живые виды" : "Атлас капли"}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Закрыть виды"
          className="flex size-10 shrink-0 items-center justify-center rounded-full bg-line/70 text-muted hover:text-mist"
        >
          <X className="size-4" />
        </button>
      </div>
      {tab === "atlas" ? (
        atlas ? (
          <AtlasPanel {...atlas} />
        ) : null
      ) : (
        <>
          {snap.lineages.length === 0 ? (
            <p className="mt-2 text-sm text-muted">Пока никого.</p>
          ) : (
            <ul className="mt-2 flex flex-col gap-1">
              {families?.map((family) => {
                const on = snap.highlightLineage != null && family.ids.includes(snap.highlightLineage);
                return (
                  <li key={family.id}>
                    <button
                      type="button"
                      aria-pressed={on}
                      // one cell of the family is marked: the drop can highlight a single lineage
                      onClick={() => onPick(on ? snap.highlightLineage! : family.id)}
                      className={`flex h-10 w-full items-center gap-2 rounded-xl px-2 text-left text-sm ${on ? "bg-line" : ""}`}
                    >
                      <span className="size-2.5 shrink-0 rounded-full" style={{ background: `hsl(${family.hue} 70% 58%)` }} />
                      <span className="min-w-0 flex-1 truncate">{family.name}</span>
                      <span className="tabular-nums text-muted">{family.count}</span>
                    </button>
                  </li>
                );
              })}
              {(families ? [] : snap.lineages).map((line) => (
                <li key={line.id}>
                  <button
                    type="button"
                    aria-pressed={snap.highlightLineage === line.id}
                    onClick={() => onPick(line.id)}
                    className={`flex h-10 w-full items-center gap-2 rounded-xl px-2 text-left text-sm ${snap.highlightLineage === line.id ? "bg-line" : ""}`}
                  >
                    <span
                      className="size-2.5 shrink-0 rounded-full"
                      style={{ background: `hsl(${line.hue} 70% 58%)` }}
                    />
                    <span className="min-w-0 flex-1 truncate">
                      {line.name}
                      <span className="text-muted">
                        {" "}
                        · {nameOf?.(line.id) ?? roleName(line.role, science)}
                        {line.parentName ? ` · от ${line.parentName}` : ""}
                      </span>
                    </span>
                    <span className="tabular-nums text-muted">{line.count}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}

          <div className="mt-3 border-t border-line pt-2">
            <p className="text-xs text-muted">Родословная</p>
            {snap.pedigree.length === 0 ? (
              <p className="mt-2 text-sm text-muted">
                Выберите вид или клетку, и здесь появятся предки и потомки.
              </p>
            ) : (
              <ul className="mt-2 flex flex-col">
                {snap.pedigree.map((node) => (
                  <li key={`${node.kind}-${node.id}`}>
                    <button
                      type="button"
                      disabled={node.alive <= 0}
                      onClick={() => onPick(node.id)}
                      className={`flex h-10 w-full items-center gap-2 rounded-lg pr-2 text-left text-sm ${node.kind === "focus" ? "bg-line" : ""}`}
                      style={{ paddingLeft: 8 + node.depth * 14 }}
                    >
                      <span
                        className="size-2 shrink-0 rounded-full"
                        style={{
                          background: `hsl(${node.hue} 70% 58%)`,
                          opacity: node.alive > 0 ? 1 : 0.45,
                        }}
                      />
                      <span className="min-w-0 flex-1 truncate">
                        {node.name}
                        <span className="text-muted">
                          {" "}
                          · {nameOf?.(node.id) ?? roleName(node.role, science)}
                          {node.kind === "sibling"
                            ? " · ветвь"
                            : node.kind === "child"
                              ? " · потомок"
                              : ""}
                        </span>
                      </span>
                      <span className="tabular-nums text-muted">
                        {node.alive > 0 ? node.alive : "исчез"}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </>
      )}
    </div>
  );
}
