import { type CSSProperties, type ReactNode, useState } from "react";
import { Hand } from "lucide-react";
import { Bubble } from "@/components/easy/bubble";
import { Icon, type IconId } from "@/components/easy/icons";
import { GLASS, InspectHead, Medallion } from "@/components/hud/inspect-card";
import type { CellDial, CellDials } from "@/sim/world/sandbox";
import type { EasyCell, Face } from "@/ui/easy";
import { dialWord } from "@/ui/easy-dials";

const MOOD_TONE: Record<Face, string> = { happy: "#5b9b2f", calm: "#2b8f7a", sad: "#c9772a", sick: "#b8404f", sleepy: "#5a6bc4" };

const DIALS: readonly { id: CellDial; title: string; icon: IconId; tone: string }[] = [
  { id: "size", title: "Размер", icon: "ruler", tone: "#3fa9d0" },
  { id: "energy", title: "Сытость", icon: "bolt", tone: "#d99a1c" },
  { id: "health", title: "Здоровье", icon: "heart", tone: "#e0485c" },
  { id: "speed", title: "Скорость", icon: "dash", tone: "#e8843b" },
];

/** The workshop of one cell: its mood, four dials and big buttons. No numbers, no genes. */
export function EasyCellCard({
  art,
  name,
  cell,
  dials,
  follow,
  noClone,
  tip,
  star,
  story,
  onDial,
  onClone,
  onRemove,
  onFollow,
  onInside,
  onClose,
}: {
  /** The portrait of the cell; without it the face of its mood stands there. */
  art?: ReactNode;
  name: string;
  cell: EasyCell;
  dials: CellDials | null;
  follow: boolean;
  /** Why this cell cannot be divided now; null when it can. */
  noClone: string | null;
  /** Said until the person has carried a cell once. */
  tip: string | null;
  /** «Избранное». */
  star?: ReactNode;
  /** The tabs about the cell; the card hands them its dials. */
  story?: (dials: ReactNode) => ReactNode;
  onDial: (dial: CellDial, share: number) => void;
  onClone: () => void;
  onRemove: () => void;
  onFollow: () => void;
  onInside: () => void;
  onClose: () => void;
}) {
  const workshop = dials ? (
    <div role="group" aria-label="Изменить клетку" className="mt-1">
      {DIALS.map((d) => (dials[d.id] === null ? null : <Dial key={d.id} {...d} share={dials[d.id]!} onChange={(v) => onDial(d.id, v)} />))}
    </div>
  ) : null;
  return (
    <section aria-label={name} data-inspect="cell" className={`${GLASS} mx-auto flex max-h-full w-full max-w-sm flex-col overflow-hidden p-2.5 sm:max-h-[calc(100dvh-14.5rem)] short:max-h-[calc(100dvh-9.75rem)]`}>
      <InspectHead
        art={
          art ? (
            <span className="relative shrink-0">
              {art}
              <span aria-hidden="true" data-mood={cell.mood.face} className="absolute -bottom-1 -right-1 flex size-5 items-center justify-center rounded-full bg-ink/90">
                <Icon id={cell.mood.face} className="size-4.5" />
              </span>
            </span>
          ) : (
            <Medallion tone={MOOD_TONE[cell.mood.face]}>
              <Icon id={cell.mood.face} className="size-7" />
            </Medallion>
          )
        }
        title={name}
        closeLabel="Закрыть карточку"
        star={star}
        onClose={onClose}
      >
        <p role="status" className="mt-0.5 text-xs font-medium leading-snug text-mist">
          {cell.mood.text}
        </p>
      </InspectHead>
      {tip ? (
        <p className="mt-1.5 flex shrink-0 items-center justify-center gap-1.5 rounded-xl short:hidden bg-white/10 px-2 py-1.5 text-center text-xs font-medium text-white">
          <Hand className="size-4 shrink-0" aria-hidden="true" />
          {tip}
        </p>
      ) : null}
      {/* only this part slides on a low screen: the name and the buttons stay in sight */}
      <div className="min-h-16 overflow-y-auto overscroll-contain">{story ? story(workshop) : workshop}</div>
      <div className="mt-1.5 flex shrink-0 justify-around gap-1">
        <Bubble size="sm" tone="#4f9a2f" icon="split" label={noClone ? `Поделить: ${noClone}` : "Поделить"} caption="Поделить" disabled={noClone !== null} onClick={onClone} />
        <Bubble size="sm" tone="#b8404f" icon="trash" label="Убрать" caption="Убрать" onClick={onRemove} />
        <Bubble size="sm" tone={follow ? "#7fae1f" : "#2b7f97"} icon="whole" label="Следить камерой" caption="Следить камерой" pressed={follow} onClick={onFollow} />
        <Bubble size="sm" tone="#8a5bd0" icon="peek" label="Внутрь (3D)" caption="Внутрь (3D)" onClick={onInside} />
      </div>
    </section>
  );
}

/** While the finger holds the dial, it shows what the finger asks for; then what the cell really has. */
function Dial({ id, title, icon, tone, share, onChange }: { id: CellDial; title: string; icon: IconId; tone: string; share: number; onChange: (share: number) => void }) {
  const [held, setHeld] = useState<number | null>(null);
  const value = held ?? share;
  const word = dialWord(id, value);
  const free = () => setHeld(null);
  return (
    <label className="flex h-10 items-center gap-2">
      <Icon id={icon} className="size-6 shrink-0" />
      <span className="w-[4.25rem] shrink-0 text-xs font-semibold text-white">{title}</span>
      <input
        type="range"
        min={0}
        max={100}
        step={1}
        value={Math.round(value * 100)}
        aria-valuetext={word}
        className="kaplya-dial min-w-0 flex-1"
        style={{ "--tone": tone, "--share": `${Math.round(value * 100)}%` } as CSSProperties}
        onChange={(e) => {
          const next = Number(e.target.value) / 100;
          setHeld(next);
          onChange(next);
        }}
        onPointerUp={free}
        onPointerCancel={free}
        onKeyUp={free}
        onBlur={free}
      />
      <span className="w-[4.5rem] shrink-0 text-right text-xs text-mist">{word}</span>
    </label>
  );
}
