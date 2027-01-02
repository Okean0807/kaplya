import { useEffect, useRef, type CSSProperties, type ReactNode } from "react";
import { X } from "lucide-react";
import { LangSwitch } from "@/components/lang-switch";
import { AboutLinks, type AboutId } from "@/components/about/about-links";
import type { WorldKind } from "@/ui/easy";
import { VERSION } from "@/ui/version";

/** Start screen: which drop to look into. Also opened from the arc, then it can be closed without a choice. */
export function WorldChoice({ current, onChoose, onClose, onAbout }: { current: WorldKind | null; onChoose: (w: WorldKind) => void; onClose?: () => void; onAbout: (id: AboutId) => void }) {
  const first = useRef<HTMLButtonElement>(null);
  useEffect(() => first.current?.focus({ preventScroll: true }), []);
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="kaplya-worlds-title"
      onKeyDown={(e) => {
        if (e.key === "Escape" && onClose) {
          e.stopPropagation();
          onClose();
        }
      }}
      className="kaplya-worlds pointer-events-auto fixed inset-0 z-50 flex flex-col items-center overflow-y-auto overscroll-contain px-4 py-6"
    >
      <div className="my-auto flex w-full max-w-3xl flex-col items-center gap-5">
        <LangSwitch />
        <h2 id="kaplya-worlds-title" className="text-center font-display text-3xl leading-tight text-white sm:text-5xl">
          В какую каплю заглянем?
        </h2>
        <p className="-mt-2 max-w-xl text-center text-base leading-snug text-white/90 sm:text-lg">
          Живая песочница микромира: выбери каплю, корми, меняй погоду и заглядывай внутрь клеток.
        </p>
        <div className="grid w-full gap-3 sm:grid-cols-3 sm:gap-4">
          <Card refTo={first} tone="#1fa3c4" name="Водная капля" text="Зелёные ловят свет, охотники гоняются за едой. Корми, грей и мешай." here={current === "water"} onClick={() => onChoose("water")}>
            <WaterScene />
          </Card>
          <Card tone="#d63c4c" name="Капля крови" text="Красные клетки и защитники против бактерий, паразитов и вирусов." note="Учебная модель, не медицинский совет" here={current === "blood"} onClick={() => onChoose("blood")}>
            <BloodScene />
          </Card>
          <Card tone="#b8487a" name="Солёное озеро" text="Крепкий рассол, кристаллы соли и розовые квадратные клетки." here={current === "lake"} onClick={() => onChoose("lake")}>
            <LakeScene />
          </Card>
        </div>
        <p className="text-center text-sm text-muted">Мир можно сменить в любой момент. Все три капли сохраняются.</p>
        <div className="-mt-3 flex flex-col items-center gap-1.5">
          <AboutLinks onOpen={onAbout} />
          <p className="text-center text-xs text-muted">{`Капля ${VERSION}`}</p>
        </div>
      </div>
      {onClose ? (
        <button type="button" aria-label="Закрыть" onClick={onClose} className="fixed right-3 top-3 flex size-11 items-center justify-center rounded-full bg-ink-2 text-mist">
          <X className="size-5" />
        </button>
      ) : null}
    </div>
  );
}

function Card({ tone, name, text, note, here, onClick, refTo, children }: { tone: string; name: string; text: string; note?: string; here: boolean; onClick: () => void; refTo?: React.Ref<HTMLButtonElement>; children: ReactNode }) {
  return (
    <button ref={refTo} type="button" aria-label={name} onClick={onClick} style={{ "--tone": tone } as CSSProperties} className="kaplya-world-card flex items-center gap-3 p-3 text-left text-white sm:flex-col sm:gap-4 sm:p-6 sm:text-center">
      <span className="block w-32 shrink-0 sm:w-56">{children}</span>
      <span className="min-w-0">
        <span className="block font-display text-2xl leading-tight sm:text-3xl">{name}</span>
        <span className="mt-1.5 block text-sm leading-snug text-white/90">{text}</span>
        {note ? <span className="mt-2 block text-xs text-white/85">{note}</span> : null}
        {here ? <span className="mt-2 inline-block rounded-full bg-black/30 px-3 py-1 text-xs">Вы сейчас здесь</span> : null}
      </span>
    </button>
  );
}

const Eyes = ({ x, y, r = 5, gap = 13 }: { x: number; y: number; r?: number; gap?: number }) => (
  <>
    {[x, x + gap].map((cx) => (
      <g key={cx}>
        <circle cx={cx} cy={y} r={r} fill="#fff" />
        <circle cx={cx + 1.2} cy={y + 0.8} r={r * 0.5} fill="#0b2a36" />
      </g>
    ))}
  </>
);

function Glass({ id, inner, outer, children }: { id: string; inner: string; outer: string; children: ReactNode }) {
  return (
    <svg viewBox="0 0 200 200" className="w-full" aria-hidden="true">
      <defs>
        <radialGradient id={id} cx=".4" cy=".3" r=".8">
          <stop offset="0" stopColor={inner} />
          <stop offset="1" stopColor={outer} />
        </radialGradient>
        <clipPath id={`${id}-clip`}>
          <circle cx="100" cy="100" r="90" />
        </clipPath>
      </defs>
      <ellipse cx="100" cy="190" rx="66" ry="8" fill="#000" opacity=".28" />
      <circle cx="100" cy="100" r="92" fill={`url(#${id})`} stroke="#fff" strokeOpacity=".75" strokeWidth="4" />
      <g clipPath={`url(#${id}-clip)`}>{children}</g>
      <path d="M34 78c6-24 22-40 44-47" fill="none" stroke="#fff" strokeWidth="9" strokeLinecap="round" opacity=".8" />
      <circle cx="29" cy="100" r="5" fill="#fff" opacity=".8" />
    </svg>
  );
}

function WaterScene() {
  return (
    <Glass id="kw-water" inner="#8be6f7" outer="#0f6d88">
      <path d="M40 200c-8-30 8-38 0-66M58 200c-6-24 8-34 2-52M150 200c8-28-8-36 2-62" fill="none" stroke="#4fae5a" strokeWidth="9" strokeLinecap="round" />
      <path d="M112 38c22 14 22 62 0 76-22-14-22-62 0-76Z" fill="#8fd85a" stroke="#2f6e2a" strokeWidth="3" />
      <path d="m102 62 10 6 10-6m-22 22 12 6 12-6" fill="none" stroke="#3f8a2c" strokeWidth="3" />
      <Eyes x={106} y={76} r={4.5} gap={11} />
      <path d="M50 88c14-12 22 4 34 2s24-6 26 12-8 18-6 30-6 26-20 20-20-2-32 2-18-14-12-24 0-22 0-26-2-8 10-16Z" fill="#ff7a6b" stroke="#8c2f2a" strokeWidth="3" />
      <Eyes x={66} y={112} r={6.5} gap={18} />
      <path d="M62 128c9 9 22 9 31 0l-6 9-6-5-5 6-6-6-5 4Z" fill="#fff" />
      <path d="M176 118c8 0 8-8 16-4" fill="none" stroke="#8a5410" strokeWidth="4" strokeLinecap="round" />
      <ellipse cx="150" cy="118" rx="26" ry="19" fill="#ffb94d" stroke="#8a5410" strokeWidth="3" />
      <Eyes x={139} y={113} r={5} gap={14} />
      <path d="M138 125c5 4 11 4 16 0" fill="none" stroke="#8a5410" strokeWidth="3" strokeLinecap="round" />
      <g fill="#fff" fillOpacity=".35" stroke="#fff" strokeOpacity=".7" strokeWidth="2">
        <circle cx="76" cy="56" r="8" />
        <circle cx="60" cy="42" r="5" />
        <circle cx="150" cy="78" r="6" />
        <circle cx="120" cy="164" r="7" />
      </g>
    </Glass>
  );
}

function LakeScene() {
  const tile = (x: number, y: number, side: number, turn: number) => (
    <g transform={`translate(${x} ${y}) rotate(${turn})`}>
      <rect x={-side / 2} y={-side / 2} width={side} height={side} rx="4" fill="#ff9dbb" fillOpacity=".85" stroke="#8c2a55" strokeWidth="3" />
      <Eyes x={-side / 5} y={-2} r={side / 10} gap={(side * 2) / 5} />
    </g>
  );
  const salt = (x: number, y: number, k: number) => <path d="M0-22 19-11V11L0 22-19 11V-11Z" transform={`translate(${x} ${y}) scale(${k})`} fill="#eaf8ff" stroke="#6a93ac" strokeWidth="3" strokeLinejoin="round" />;
  return (
    <Glass id="kw-lake" inner="#ffd3e1" outer="#8c3a66">
      {tile(70, 70, 46, -12)}
      {tile(132, 110, 58, 14)}
      {tile(60, 140, 34, 22)}
      {salt(140, 50, 0.9)}
      {salt(112, 164, 1.15)}
      {salt(34, 100, 0.6)}
    </Glass>
  );
}

function BloodScene() {
  const red = (x: number, y: number, turn: number) => (
    <g transform={`translate(${x} ${y}) rotate(${turn})`}>
      <ellipse rx="26" ry="20" fill="#f0525f" stroke="#7d1a27" strokeWidth="3" />
      <ellipse cy="2" rx="13" ry="8.5" fill="#b92b3c" />
      <path d="M-17-7c4-6 10-8 16-8" fill="none" stroke="#ffd5d8" strokeWidth="4" strokeLinecap="round" />
    </g>
  );
  return (
    <Glass id="kw-blood" inner="#ffb3a2" outer="#7a1626">
      {red(64, 56, -18)}
      {red(152, 74, 24)}
      {red(44, 122, 12)}
      {red(150, 160, -10)}
      <path d="M78 104c-12-14 6-26 16-14 6-16 26-14 28 0 16-8 28 10 16 20 14 10 6 28-10 24-2 18-28 20-32 4-16 8-30-8-18-20-10-4-10-14 0-14Z" fill="#fff0d2" stroke="#8a5a2a" strokeWidth="3" />
      <path d="M90 124c4-8 14-4 20-6s16 6 8 12-28 6-28-6Z" fill="#c9a6ff" />
      <Eyes x={98} y={108} r={6} gap={16} />
      <g transform="translate(92 172) rotate(-14)">
        <rect x="-20" y="-9" width="40" height="18" rx="9" fill="#8fd85a" stroke="#2f6e2a" strokeWidth="3" />
        <Eyes x={2} y={-1} r={3.6} gap={9} />
      </g>
    </Glass>
  );
}
