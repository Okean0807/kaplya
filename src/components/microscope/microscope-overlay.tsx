import type { Ref } from "react";
import { num } from "@/ui/num";
import { Crosshair, Eye, LocateFixed, X } from "lucide-react";
import { formatZoomLabel } from "@/ui/camera-math";
import { CELL_SCALES, type CellScale } from "@/view3d/effects";
import { useScience } from "@/components/science-context";
import { opticsName } from "@/ui/plain-language";
import { MODES, type MicroscopeMode } from "@/view3d/microscope";

const chip = (active: boolean) =>
  `h-8 shrink-0 rounded-full px-2.5 text-xs transition max-sm:order-2 ${
    active ? "bg-biolume font-medium text-biolume-ink" : "bg-ink-2/85 text-mist hover:bg-line/70"
  }`;

/**
 * Cross-mode Microscope HUD & optical reticle overlay (2D Canvas and 3D WebGL).
 * Viewport frame and SVG reticle stay strictly `pointer-events-none` so canvas navigation is unobstructed.
 */
export function MicroscopeOverlay({
  open,
  show3d,
  opticalMode,
  reticleOn,
  cellScale,
  zoomValue,
  umPerPixel,
  targetName,
  follow,
  onOpticalMode,
  onToggleReticle,
  onCellScale,
  onToggleFollow,
  onFocusTarget,
  onClose,
  barRef,
  insets,
}: {
  open: boolean;
  show3d: boolean;
  opticalMode: MicroscopeMode;
  reticleOn: boolean;
  cellScale?: CellScale;
  zoomValue: number;
  umPerPixel: number;
  targetName: string | null;
  follow: boolean;
  onOpticalMode: (mode: MicroscopeMode) => void;
  onToggleReticle: () => void;
  onCellScale?: (scale: CellScale) => void;
  onToggleFollow: () => void;
  onFocusTarget: () => void;
  onClose: () => void;
  barRef: Ref<HTMLDivElement>;
  /** Screen parts under the panels: the sight stands in the middle of what is left, where the cell is. */
  insets: { top: number; bottom: number };
}) {
  const science = useScience();
  if (!open) return null;

  const vignetteStyle =
    opticalMode === "bright"
      ? "radial-gradient(circle at center, rgba(255,255,255,0) 48%, rgba(16,32,42,0.22) 86%, rgba(8,18,26,0.48) 100%)"
      : "radial-gradient(circle at center, rgba(0,0,0,0) 46%, rgba(4,12,18,0.28) 85%, rgba(2,6,10,0.62) 100%)";

  const reticleStroke = opticalMode === "bright" ? "rgba(18, 42, 54, 0.42)" : "rgba(175, 232, 255, 0.34)";

  const middle = { top: insets.top, bottom: insets.bottom };
  return (
    <>
      <div className="pointer-events-none fixed inset-0 z-10 overflow-hidden" aria-hidden="true">
        <div className="absolute inset-0" style={{ background: vignetteStyle }} />
        <div className="absolute inset-x-0 flex items-center justify-center" style={middle}>
          <div
            className="size-[min(78vw,78vh)] shrink-0 rounded-full border border-white/10"
            style={{ boxShadow: "inset 0 0 36px rgba(0,0,0,0.25)" }}
          />
        </div>
        {show3d && reticleOn ? (
          <svg
            viewBox="-120 -120 240 240"
            className="absolute inset-x-0 w-full overflow-visible"
            style={{ ...middle, height: `calc(100% - ${insets.top + insets.bottom}px)` }}
            preserveAspectRatio="xMidYMid meet"
          >
            <circle cx="0" cy="0" r="32" fill="none" stroke={reticleStroke} strokeWidth="0.6" strokeDasharray="3 3" />
            <circle cx="0" cy="0" r="76" fill="none" stroke={reticleStroke} strokeWidth="0.5" />
            <line x1="-108" y1="0" x2="-12" y2="0" stroke={reticleStroke} strokeWidth="0.7" />
            <line x1="12" y1="0" x2="108" y2="0" stroke={reticleStroke} strokeWidth="0.7" />
            <line x1="0" y1="-108" x2="0" y2="-12" stroke={reticleStroke} strokeWidth="0.7" />
            <line x1="0" y1="12" x2="0" y2="108" stroke={reticleStroke} strokeWidth="0.7" />
            <circle cx="0" cy="0" r="2.2" fill={reticleStroke} />
          </svg>
        ) : null}
      </div>

      <div ref={barRef} className="pointer-events-none relative z-20 flex justify-center px-3 pt-1">
        <div
          role="region"
          aria-label="Панель микроскопа"
          className="kaplya-hud-surface pointer-events-auto flex max-w-full flex-wrap items-center gap-1.5 rounded-2xl px-2.5 py-1.5 shadow-lg"
        >
          <span className="inline-flex items-center gap-1.5 pr-1 text-xs font-medium text-mist">
            <Eye className="size-3.5 text-biolume" />
            <span>Микроскоп</span>
            <span className="tabular-nums text-muted">
              {formatZoomLabel(zoomValue)}
              {science && umPerPixel > 0 ? ` · ${umPerPixel >= 1 ? num(umPerPixel, 1) : num(umPerPixel, 2)} мкм/пкс` : ""}
            </span>
          </span>

          {targetName ? (
            <button
              type="button"
              onClick={onFocusTarget}
              title="Навести объектив на выбранную клетку"
              className="h-8 max-w-44 truncate max-sm:max-w-24 rounded-full border border-biolume/40 bg-biolume/10 px-2.5 text-xs text-mist hover:bg-biolume/20"
            >
              {targetName}
            </button>
          ) : (
            <span className="px-1 text-xs text-muted">выберите клетку</span>
          )}

          <div role="group" aria-label="Освещение" className="contents">
            {(Object.keys(MODES) as MicroscopeMode[]).map((mode) => (
              <button
                key={mode}
                type="button"
                aria-pressed={opticalMode === mode}
                className={chip(opticalMode === mode)}
                onClick={() => onOpticalMode(mode)}
              >
                {opticsName(mode, science)}
              </button>
            ))}
          </div>

          <button
            type="button"
            aria-pressed={reticleOn}
            onClick={onToggleReticle}
            className={`inline-flex h-8 items-center gap-1 rounded-full px-2.5 text-xs max-sm:order-2 ${
              reticleOn ? "bg-biolume font-medium text-biolume-ink" : "bg-ink-2/85 text-mist hover:bg-line/70"
            }`}
            title="Оптическая сетка с делениями"
          >
            <Crosshair className="size-3.5" />
            <span>Прицел</span>
          </button>

          {show3d && cellScale != null && onCellScale ? (
            <div role="group" className="flex items-center gap-1 max-sm:hidden" aria-label="Масштаб клеток 3D">
              <span className="pl-1 text-[11px] text-muted">Клетки</span>
              {CELL_SCALES.map((s) => (
                <button
                  key={s}
                  type="button"
                  aria-pressed={cellScale === s}
                  className={chip(cellScale === s)}
                  onClick={() => onCellScale(s)}
                >
                  ×{s}
                </button>
              ))}
            </div>
          ) : null}

          {targetName ? (
            <button
              type="button"
              aria-pressed={follow}
              onClick={onToggleFollow}
              className={`inline-flex h-8 items-center gap-1 rounded-full px-2.5 text-xs max-sm:hidden ${
                follow ? "bg-biolume font-medium text-biolume-ink" : "bg-ink-2/85 text-mist hover:bg-line/70"
              }`}
              title="Автосопровождение клетки"
            >
              <LocateFixed className="size-3.5" />
              <span>Следить</span>
            </button>
          ) : null}

          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-8 items-center gap-1 rounded-full border border-line bg-ink-2 px-2.5 text-xs text-muted hover:text-mist max-sm:order-1 max-sm:ml-auto"
            title="Выйти из микроскопа (M)"
          >
            <X className="size-3.5" />
            <span>Выйти</span>
            <span className="max-sm:hidden">· M</span>
          </button>
        </div>
      </div>
    </>
  );
}
