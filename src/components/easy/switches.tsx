import type { CSSProperties } from "react";
import { Icon, type IconId } from "@/components/easy/icons";
import type { UiMode, WorldKind } from "@/ui/easy";

function Switch<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: readonly { id: T; text: string; icon: IconId; tone: string; title: string; wide?: boolean }[]; onChange: (id: T) => void }) {
  return (
    <div role="group" aria-label={label} className="kaplya-switch pointer-events-auto flex shrink-0">
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          aria-pressed={value === o.id}
          title={o.title}
          onClick={() => onChange(o.id)}
          style={{ "--tone": o.tone } as CSSProperties}
          className={`kaplya-switch-item h-10 items-center gap-1 px-1.5 text-xs font-semibold max-[389px]:text-[11px] sm:px-3 sm:text-sm ${o.wide ? "hidden sm:flex" : "flex"}`}
        >
          <Icon id={o.icon} className="size-5 shrink-0 max-[389px]:size-4.5" />
          {o.text}
        </button>
      ))}
    </div>
  );
}

const WORLDS = [
  { id: "water", text: "Вода", icon: "drop", tone: "#1fa3c4", title: "Водная капля" },
  { id: "blood", text: "Кровь", icon: "blood", tone: "#d63c4c", title: "Капля крови. Учебная модель, не медицинский совет" },
  // a phone has no room for a third name: there the lake is opened from the start screen and from «Помощь»
  { id: "lake", text: "Озеро", icon: "halo", tone: "#b8487a", title: "Солёное озеро", wide: true },
] as const;

const MODES = [
  { id: "easy", text: "Чайник", icon: "gamepad", tone: "#5b9b2f", title: "Большая капля и крупные кнопки" },
  { id: "science", text: "Наука", icon: "microscope", tone: "#6a5bd6", title: "Все панели, цифры и опыты" },
] as const;

/** Water or blood, one tap, in both modes. The drop that is left is kept. A tap on the world of the screen is heard too: on a pause it must not look broken. */
export const WorldSwitch = ({ world, onWorld }: { world: WorldKind; onWorld: (w: WorldKind) => void }) => <Switch<WorldKind> label="Мир" value={world} options={WORLDS} onChange={onWorld} />;

export const ModeSwitch = ({ mode, onMode }: { mode: UiMode; onMode: (m: UiMode) => void }) => <Switch<UiMode> label="Режим" value={mode} options={MODES} onChange={(m) => m !== mode && onMode(m)} />;
