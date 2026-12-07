import { useState } from "react";
import { X } from "lucide-react";
import type { DropletGeometry } from "@/sim/physics/droplet";
import {
  DROPLET_SIZE_PRESETS,
  describeDropletGeometry,
  dropletVolumeBoundsUl,
  nearestDropletPresetId,
  sliderToVolumeUl,
  volumeUlToSlider,
} from "@/ui/droplet-presets";
import { formatUm } from "@/ui/scale-bar";

export function DropletSizePanel({
  droplet,
  onChangeVolumeUl,
  onClose,
}: {
  droplet: DropletGeometry;
  onChangeVolumeUl: (volumeUl: number, conserve: boolean) => void;
  onClose?: () => void;
}) {
  const [conserve, setConserve] = useState(true);
  const bounds = dropletVolumeBoundsUl(droplet.contactAngle);
  const info = describeDropletGeometry(droplet);
  const sliderVal = volumeUlToSlider(info.volumeUl, bounds.minUl, bounds.maxUl);
  const activePreset = nearestDropletPresetId(info.volumeUl);

  return (
    <div className={onClose ? "rounded-2xl border border-line bg-ink-2/90 p-3 backdrop-blur-md" : ""}>
      {onClose ? (
        <div className="mb-2 flex items-center justify-between gap-2">
          <div>
            <p className="font-display text-lg leading-tight">Размер капли</p>
            <p className="text-xs text-muted">Физический объём в микролитрах и геометрия мениска</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть настройки размера капли"
            className="flex size-8 items-center justify-center rounded-full bg-line/70 text-muted hover:text-mist"
          >
            <X className="size-4" />
          </button>
        </div>
      ) : null}

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <MetricTile
          label="Объём"
          value={`${info.volumeUl < 1 ? info.volumeUl.toFixed(2) : info.volumeUl.toFixed(1)} мкл`}
        />
        <MetricTile label="Диаметр пятна" value={formatUm(info.diameterUm)} />
        <MetricTile label="Высота купола" value={formatUm(info.heightUm)} />
        <MetricTile
          label="Угол / площадь"
          value={`${Math.round(info.contactAngleDeg)}° · ×${info.areaFactor.toFixed(1)}`}
        />
      </div>

      <div className="mt-3 flex flex-wrap gap-1.5">
        {DROPLET_SIZE_PRESETS.map((preset) => (
          <button
            key={preset.id}
            type="button"
            aria-pressed={activePreset === preset.id}
            title={preset.note}
            onClick={() => onChangeVolumeUl(preset.volumeUl, conserve)}
            className={`h-9 rounded-full px-3 text-xs ${
              activePreset === preset.id ? "bg-biolume text-biolume-ink font-medium" : "bg-line text-mist"
            }`}
          >
            {preset.label} · {preset.volumeUl < 1 ? preset.volumeUl.toFixed(2) : preset.volumeUl.toFixed(1)} мкл
          </button>
        ))}
      </div>

      <label className="mt-3 block text-sm">
        <span className="flex items-center justify-between gap-2 text-xs text-muted">
          <span>Тонкая настройка объёма (логарифмическая шкала)</span>
          <span className="tabular-nums text-mist">
            {bounds.minUl.toFixed(2)}…{bounds.maxUl.toFixed(1)} мкл
          </span>
        </span>
        <input
          type="range"
          min={0}
          max={1}
          step={0.005}
          value={sliderVal}
          onChange={(e) => onChangeVolumeUl(sliderToVolumeUl(Number(e.target.value), bounds.minUl, bounds.maxUl), conserve)}
          className="kaplya-range mt-2"
          aria-label="Объём капли в микролитрах"
        />
      </label>

      <div className="mt-3 flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          aria-pressed={conserve}
          onClick={() => setConserve(true)}
          className={`h-8 rounded-full px-3 text-xs ${
            conserve ? "bg-biolume text-biolume-ink font-medium" : "bg-line text-mist"
          }`}
        >
          Сохранить массу веществ
        </button>
        <button
          type="button"
          aria-pressed={!conserve}
          onClick={() => setConserve(false)}
          className={`h-8 rounded-full px-3 text-xs ${
            !conserve ? "bg-biolume text-biolume-ink font-medium" : "bg-line text-mist"
          }`}
        >
          Сохранить концентрации
        </button>
      </div>
      <p className="mt-1.5 text-xs text-muted">
        {conserve
          ? "При уменьшении капли соли и вещества сгущаются, при увеличении — разбавляются (чистая вода)."
          : "Добавление или удаление готового раствора: концентрации полей не пересчитываются."}
      </p>
    </div>
  );
}

function MetricTile({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl bg-ink/55 px-2.5 py-2">
      <div className="text-[11px] text-muted">{label}</div>
      <div className="mt-0.5 text-sm font-medium tabular-nums text-mist">{value}</div>
    </div>
  );
}
