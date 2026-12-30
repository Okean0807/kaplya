import { type CSSProperties, type ReactNode, useEffect, useRef } from "react";
import { Bubble } from "@/components/easy/bubble";
import { Icon } from "@/components/easy/icons";
import type { World } from "@/sim/world";
import { type Art, bentInside, paintPortrait, stageInside } from "@/ui/inspect-art";

/** The glass of every card that opens over the drop on a tap. */
export const GLASS = "kaplya-panel kaplya-pop pointer-events-auto text-mist";

/** A round dark window of glass with the picture of the object in it. */
export function Medallion({ tone, small, children }: { tone: string; small?: boolean; children: ReactNode }) {
  return (
    <span aria-hidden="true" className={`kaplya-medallion ${small ? "size-9" : "size-11"}`} style={{ "--tone": tone } as CSSProperties}>
      {children}
    </span>
  );
}

export function SignArt({ art, small }: { art: Art; small?: boolean }) {
  return (
    <Medallion tone={art.tone} small={small}>
      <Icon id={art.icon} className={small ? "size-6" : "size-7"} />
    </Medallion>
  );
}

const PORTRAIT_PX = 44;

/** A cell as it looks close up, painted once when the card opens and again only if its look changes. */
export function CellArt({ world, id, small }: { world: World; id: number; small?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const cell = world.find(id);
  const stage = stageInside(world, id);
  const bent = bentInside(world, id);
  const look = cell ? `${cell.form}|${cell.hue}|${cell.dormant}|${cell.lost?.join()}|${stage}|${bent}` : "";
  useEffect(() => {
    const canvas = ref.current;
    const now = world.find(id);
    const g = canvas?.getContext("2d");
    if (!canvas || !now || !g) return;
    canvas.width = canvas.height = Math.round(PORTRAIT_PX * Math.min(3, window.devicePixelRatio || 1));
    paintPortrait(g, canvas.width, now, stageInside(world, id), bentInside(world, id));
  }, [world, id, look]);
  return (
    <Medallion tone={world.blood ? "#5a1f30" : "#163f4f"} small={small}>
      <canvas ref={ref} data-portrait={id} className={small ? "size-9" : "size-11"} />
    </Medallion>
  );
}

/** Picture, name, one short line about it, and the way out. */
export function InspectHead({ art, title, children, closeLabel = "Закрыть", star, onClose }: { art?: ReactNode; title: string; /** The line under the name. */ children?: ReactNode; closeLabel?: string; /** «Избранное», for a cell. */ star?: ReactNode; onClose: () => void }) {
  return (
    <div className="flex shrink-0 items-center gap-2.5">
      {art}
      <div className="min-w-0 flex-1">
        <h2 className="break-words font-sans text-base font-semibold leading-tight text-white">{title}</h2>
        {children}
      </div>
      {star}
      <Bubble size="sm" tone="#24515f" icon="close" label={closeLabel} onClick={onClose} />
    </div>
  );
}
