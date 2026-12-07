import { LocateFixed, Minus, Plus } from "lucide-react";
import { formatZoomLabel, type CameraPreset3D } from "@/ui/camera-math";
import { niceScaleBar } from "@/ui/scale-bar";
import type { ViewPreset } from "@/view3d/camera";

const PRESETS: { id: CameraPreset3D; label: string }[] = [
  { id: "top", label: "Сверху" },
  { id: "iso", label: "Изо" },
  { id: "side", label: "Сбоку" },
];

export function CameraHud({
  show3d,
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
  const bar = niceScaleBar(umPerPixel);

  return (
    <div className="pointer-events-none flex flex-col items-end gap-1.5">
      {bar ? (
        <div
          className="pointer-events-auto flex items-center gap-2 rounded-xl border border-line/80 bg-ink/85 px-2.5 py-1.5 text-[11px] font-medium tabular-nums text-mist backdrop-blur-sm"
          aria-label={`Масштабная линейка ${bar.label}`}
        >
          <span
            className="inline-block h-1.5 border-x border-b border-mist/90"
            style={{ width: Math.round(bar.px) }}
            aria-hidden="true"
          />
          <span>{bar.label}</span>
        </div>
      ) : null}

      <div className="pointer-events-auto flex flex-wrap items-center justify-end gap-1">
        {show3d ? (
          <div
            role="group"
            aria-label="Ракурс 3D"
            className="flex h-9 overflow-hidden rounded-xl border border-line/70 bg-ink-2/85 text-xs backdrop-blur-sm"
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
                follow
                  ? "bg-biolume text-biolume-ink"
                  : "text-mist hover:bg-line/70"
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
