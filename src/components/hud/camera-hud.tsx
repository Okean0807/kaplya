import { LocateFixed, Minus, Plus } from "lucide-react";
import { formatZoomLabel, type CameraPreset3D } from "@/ui/camera-math";
import { lengthName } from "@/ui/plain-language";
import { niceScaleBar } from "@/ui/scale-bar";
import { useScience } from "@/components/science-context";
import type { ViewPreset } from "@/view3d/camera";

const PRESETS: { id: CameraPreset3D; label: string }[] = [
  { id: "top", label: "Сверху" },
  { id: "iso", label: "Изо" },
  { id: "side", label: "Сбоку" },
];

export function CameraHud({
  show3d,
  section,
  outOfScale,
  preset3d,
  zoomValue,
  umPerPixel,
  canFollow,
  follow,
  onPreset3D,
  onZoomIn,
  onZoomOut,
  onResetZoom,
  onToggleFollow,
}: {
  show3d: boolean;
  /** A cell is open in the X-ray: the views of the whole drop are not offered. */
  section: boolean;
  /** A virus or another small thing is open: its drawing has no common scale with the cells. */
  outOfScale: boolean;
  preset3d: ViewPreset;
  zoomValue: number;
  umPerPixel: number;
  canFollow: boolean;
  follow: boolean;
  onPreset3D: (preset: CameraPreset3D) => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onResetZoom: () => void;
  onToggleFollow: () => void;
}) {
  const science = useScience();
  const bar = niceScaleBar(umPerPixel);
  const label = bar ? lengthName(bar.um, science) : "";

  return (
    <div className="pointer-events-none flex flex-col items-end gap-1.5">
      {outOfScale ? <p className="px-1 text-right text-[11px] text-mist [text-shadow:0_1px_3px_rgb(0_0_0/0.9)]">Увеличено намного сильнее, чем клетка</p> : null}
      {bar && !outOfScale ? (
        <div
          data-tour="scale"
          className="flex flex-col items-end gap-0.5 px-1 text-[11px] font-medium tabular-nums text-mist [text-shadow:0_1px_3px_rgb(0_0_0/0.9)]"
          aria-label={`Масштабная линейка ${label}`}
        >
          <span>{label}</span>
          <span className="block h-1.5 border-x border-b border-mist/90" style={{ width: Math.round(bar.px) }} aria-hidden="true" />
        </div>
      ) : null}

      {/* phones zoom with two fingers; «Вся капля» is in «Слои» */}
      <div className="pointer-events-auto flex flex-wrap items-center justify-end gap-1 max-sm:hidden">
        {show3d && !section ? (
          <div
            role="group"
            aria-label="Ракурс 3D"
            className="flex h-10 overflow-hidden rounded-xl border border-line/70 bg-ink-2/85 text-xs backdrop-blur-sm"
          >
            {PRESETS.map((item) => (
              <button
                key={item.id}
                type="button"
                aria-pressed={preset3d === item.id}
                onClick={() => onPreset3D(item.id)}
                className={`px-2.5 ${
                  preset3d === item.id
                    ? "bg-biolume text-biolume-ink font-medium"
                    : "text-mist hover:bg-line/50"
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        ) : null}

        <div className="flex items-center gap-1 rounded-xl border border-line/70 bg-ink-2/85 p-0.5 backdrop-blur-sm">
          <button
            type="button"
            aria-label="Дальше"
            title="Отдалить (−)"
            onClick={onZoomOut}
            className="flex size-8 items-center justify-center rounded-lg text-mist hover:bg-line/70"
          >
            <Minus className="size-4" />
          </button>
          <button
            type="button"
            aria-label="Вернуть обзор"
            title="Сбросить камеру (0)"
            onClick={onResetZoom}
            className="flex h-8 min-w-12 items-center justify-center rounded-lg px-2 text-xs font-medium tabular-nums text-mist hover:bg-line/70"
          >
            {formatZoomLabel(zoomValue)}
          </button>
          <button
            type="button"
            aria-label="Ближе"
            title="Приблизить (+)"
            onClick={onZoomIn}
            className="flex size-8 items-center justify-center rounded-lg text-mist hover:bg-line/70"
          >
            <Plus className="size-4" />
          </button>
          {canFollow ? (
            <button
              type="button"
              aria-label={follow ? "Отпустить" : "Следить"}
              aria-pressed={follow}
              title={follow ? "Отпустить (F)" : "Следить (F)"}
              onClick={onToggleFollow}
              className={`flex size-8 items-center justify-center rounded-lg ${
                follow ? "bg-biolume text-biolume-ink" : "text-mist hover:bg-line/70"
              }`}
            >
              <LocateFixed className="size-4" />
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}
