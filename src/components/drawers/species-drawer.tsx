import { X } from "lucide-react";
import { useScience } from "@/components/science-context";
import type { Snapshot } from "@/sim/world";
import { roleName } from "@/ui/plain-language";

/** Living species and the family tree of the chosen one. */
export function SpeciesDrawer({ snap, onPick, onClose }: { snap: Snapshot; onPick: (lineage: number) => void; onClose: () => void }) {
  const science = useScience();
  return (
    <div className="max-h-80 overflow-y-auto rounded-2xl border border-line bg-ink-2/90 p-3 backdrop-blur-md">
      <div className="flex items-center justify-between gap-2">
        <p className="font-display text-lg leading-tight">Живые виды</p>
        <button
          type="button"
          onClick={onClose}
          aria-label="Закрыть виды"
          className="flex size-8 items-center justify-center rounded-full bg-line/70 text-muted hover:text-mist"
        >
          <X className="size-4" />
        </button>
      </div>
      {snap.lineages.length === 0 ? (
        <p className="mt-2 text-sm text-muted">Пока никого.</p>
      ) : (
        <ul className="mt-2 flex flex-col gap-1">
          {snap.lineages.map((line) => (
            <li key={line.id}>
              <button
                type="button"
                aria-pressed={snap.highlightLineage === line.id}
                onClick={() => onPick(line.id)}
                className={`flex h-10 w-full items-center gap-2 rounded-xl px-2 text-left text-sm ${snap.highlightLineage === line.id ? "bg-line" : ""}`}
              >
                <span className="size-2.5 shrink-0 rounded-full" style={{ background: `hsl(${line.hue} 70% 58%)` }} />
                <span className="min-w-0 flex-1 truncate">
                  {line.name}
                  <span className="text-muted">
                    {" "}
                    · {roleName(line.role, science)}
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
          <p className="mt-2 text-sm text-muted">Выберите вид или клетку, и здесь появятся предки и потомки.</p>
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
                    style={{ background: `hsl(${node.hue} 70% 58%)`, opacity: node.alive > 0 ? 1 : 0.45 }}
                  />
                  <span className="min-w-0 flex-1 truncate">
                    {node.name}
                    <span className="text-muted">
                      {" "}
                      · {roleName(node.role, science)}
                      {node.kind === "sibling" ? " · ветвь" : node.kind === "child" ? " · потомок" : ""}
                    </span>
                  </span>
                  <span className="tabular-nums text-muted">{node.alive > 0 ? node.alive : "исчез"}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
