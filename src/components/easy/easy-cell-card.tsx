import type { CSSProperties } from "react";
import { Bubble } from "@/components/easy/bubble";
import { Icon, type IconId } from "@/components/easy/icons";
import type { EasyCell, Face, Level } from "@/ui/easy";

const MOOD_TONE: Record<Face, string> = { happy: "#5b9b2f", calm: "#2b8f7a", sad: "#c9772a", sick: "#b8404f", sleepy: "#5a6bc4" };

/** Name, three bubbles and three big buttons: no numbers, no genes. */
export function EasyCellCard({
  name,
  cell,
  follow,
  onFeed,
  onFollow,
  onInside,
  onClose,
}: {
  name: string;
  cell: EasyCell;
  follow: boolean;
  /** Absent in the blood drop: plasma cells are not fed by hand. */
  onFeed?: () => void;
  onFollow: () => void;
  onInside: () => void;
  onClose: () => void;
}) {
  return (
    <section aria-label={name} className="kaplya-panel kaplya-pop pointer-events-auto mx-auto w-full max-w-sm p-3">
      <div className="flex items-center gap-2">
        <h2 className="min-w-0 flex-1 truncate pl-1 font-display text-xl leading-tight text-white">{name}</h2>
        <Bubble size="sm" tone="#24515f" icon="close" label="Закрыть карточку" onClick={onClose} />
      </div>
      <div className="mt-2 grid grid-cols-3 gap-2 text-center">
        <Gauge icon="heart" title="Здоровье" tone="#e0485c" level={cell.health} />
        <Gauge icon="bolt" title="Силы" tone="#d99a1c" level={cell.power} />
        <div className="flex flex-col items-center gap-1">
          <span className="kaplya-bubble size-13" style={{ "--tone": MOOD_TONE[cell.mood.face] } as CSSProperties}>
            <Icon id={cell.mood.face} className="size-9" />
          </span>
          <span className="text-[11px] leading-none text-muted">Настроение</span>
        </div>
      </div>
      <p role="status" className="mt-2 text-center text-sm font-medium leading-snug text-white">
        {cell.mood.text}
      </p>
      <div className="mt-3 flex justify-center gap-4">
        {onFeed ? <Bubble tone="#d99a1c" icon="feed" label="Покормить" caption="Покормить" onClick={onFeed} /> : null}
        <Bubble tone={follow ? "#7fae1f" : "#2b7f97"} icon="whole" label="Следить" caption="Следить" pressed={follow} onClick={onFollow} />
        <Bubble tone="#8a5bd0" icon="peek" label="Внутрь (3D)" caption="Внутрь (3D)" onClick={onInside} />
      </div>
    </section>
  );
}

/** A bubble filled like a flask. The word under it says the same for those who do not see the colour. */
function Gauge({ icon, title, tone, level }: { icon: IconId; title: string; tone: string; level: Level }) {
  return (
    <div className="flex flex-col items-center gap-1">
      <span className="kaplya-bubble size-13" style={{ "--tone": "#17404e" } as CSSProperties}>
        <span
          aria-hidden="true"
          className="!absolute inset-x-0 bottom-0 transition-[height] duration-500"
          style={{ height: `${Math.round(8 + level.share * 92)}%`, background: `linear-gradient(180deg, color-mix(in oklab, ${tone} 65%, #fff), ${tone})`, opacity: level.low ? 0.65 : 0.95 }}
        />
        <Icon id={icon} className="size-8" />
      </span>
      <span className="text-[11px] leading-none text-muted">{title}</span>
      <span className={`text-xs font-semibold leading-none ${level.low ? "text-coral" : "text-white"}`}>{level.word}</span>
    </div>
  );
}
