import { num } from "@/ui/num";
import { useState } from "react";
import { X } from "lucide-react";
import type { DropletGeometry } from "@/sim/physics/droplet";
import type { SubstrateId } from "@/sim/physics/surface";
import {
  DROPLET_SIZE_PRESETS,
  describeDropletGeometry,
  dropletVolumeBoundsUl,
  nearestDropletPresetId,
  sliderToVolumeUl,
  volumeUlToSlider,
} from "@/ui/droplet-presets";
import {
  SUBSTRATE_ORDER,
  SUBSTRATE_PROFILES,
  describeSubstratePhysics,
  substrateProfileOf,
} from "@/ui/environment-profiles";
import { lengthName } from "@/ui/plain-language";
import { volumeName } from "@/ui/plain-text";
import { usePlainText, useScience } from "@/components/science-context";

export function DropletSizePanel({
  droplet,
  substrate,
  volumeHeld,
  onChangeVolumeUl,
  onChangeSubstrate,
  onToggleVolumeHold,
  onClose,
}: {
  droplet: DropletGeometry;
  substrate: SubstrateId;
  volumeHeld: boolean;
  onChangeVolumeUl: (volumeUl: number, conserve: boolean) => void;
  onChangeSubstrate: (id: SubstrateId) => void;
  onToggleVolumeHold: (hold: boolean) => void;
  onClose?: () => void;
}) {
  const science = useScience();
  const plain = usePlainText();
  const [conserve, setConserve] = useState(true);
  const bounds = dropletVolumeBoundsUl(droplet.contactAngle);
  const info = describeDropletGeometry(droplet);
  const sliderVal = volumeUlToSlider(info.volumeUl, bounds.minUl, bounds.maxUl);
  const activePreset = nearestDropletPresetId(info.volumeUl);
  const activeSubstrate = substrateProfileOf(substrate);
  const substratePhys = describeSubstratePhysics(substrate);

  return (
    <div className={onClose ? "rounded-2xl border border-line bg-ink-2/90 p-3 backdrop-blur-md" : ""}>
      {onClose ? (
        <div className="mb-2 flex items-center justify-between gap-2">
          <div>
            <p className="font-display text-lg leading-tight">Размер капли</p>
            <p className="text-xs text-muted">{science ? "Физический объём в микролитрах и геометрия мениска" : "Сколько воды и на чём она лежит"}</p>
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
          value={volumeName(info.volumeUl, science)}
        />
        <MetricTile label={science ? "Диаметр пятна" : "Ширина"} value={lengthName(info.diameterUm, science)} />
        <MetricTile label={science ? "Высота купола" : "Высота"} value={lengthName(info.heightUm, science)} />
        <MetricTile
          label={science ? "Угол / площадь" : "Больше обычной"}
          value={`${science ? `${Math.round(info.contactAngleDeg)}° · ` : ""}×${num(info.areaFactor, 1)}`}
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
            {preset.label}
            {science ? ` · ${volumeName(preset.volumeUl, true)}` : ""}
          </button>
        ))}
      </div>

      <label className="mt-3 block text-sm">
        <span className="flex items-center justify-between gap-2 text-xs text-muted">
          <span>{science ? "Тонкая настройка объёма (логарифмическая шкала)" : "Точный размер"}</span>
          <span className="tabular-nums text-mist">
            {science ? `${num(bounds.minUl, 2)}…${num(bounds.maxUl, 1)} мкл` : volumeName(info.volumeUl, false)}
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
          aria-label="Объём капли"
          aria-valuetext={volumeName(info.volumeUl, science)}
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
          {science ? "Сохранить массу веществ" : "Менять только воду"}
        </button>
        <button
          type="button"
          aria-pressed={!conserve}
          onClick={() => setConserve(false)}
          className={`h-8 rounded-full px-3 text-xs ${
            !conserve ? "bg-biolume text-biolume-ink font-medium" : "bg-line text-mist"
          }`}
        >
          {science ? "Сохранить концентрации" : "Менять воду вместе с солью и едой"}
        </button>
      </div>
      <p className="mt-1.5 text-xs text-muted">
        {conserve
          ? science
            ? "При уменьшении капли соли и вещества сгущаются, при увеличении — разбавляются (чистая вода)."
            : "Меньше капля: соль и вещества гуще. Больше капля: они разбавляются."
          : science
            ? "Добавление или удаление готового раствора: концентрации полей не пересчитываются."
            : "Вода останется такой же солёной и сытной."}
      </p>

      <div className="mt-2.5 flex flex-wrap items-center gap-2">
        <button
          type="button"
          aria-pressed={volumeHeld}
          onClick={() => onToggleVolumeHold(!volumeHeld)}
          className={`h-8 rounded-full px-3 text-xs ${
            volumeHeld ? "bg-biolume text-biolume-ink font-medium" : "bg-line text-mist"
          }`}
        >
          {science ? "Удерживать объём (без дождя/испарения)" : "Держать размер"}
        </button>
      </div>
      <p className="mt-1 text-xs text-muted">
        {volumeHeld
          ? science
            ? "Объём зафиксирован (без дождя и усадки), атмосферный газообмен O₂/CO₂ сохраняется."
            : "Размер не меняют ни дождь, ни жара. Капля продолжает дышать воздухом."
          : "Погода и дождь постепенно возвращают объём капли к сезонному уровню."}
      </p>

      <div className="mt-3 border-t border-line pt-3">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-medium text-mist">{science ? "Подложка и смачивание" : "На чём лежит"} · {plain(activeSubstrate.label)}</span>
          <span className={science ? "tabular-nums text-muted" : "hidden"}>
            угол {Math.round(substratePhys.contactAngleDeg)}° · адгезия {num(substratePhys.adhesion, 2)}
          </span>
        </div>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {SUBSTRATE_ORDER.map((id) => {
            const prof = SUBSTRATE_PROFILES[id];
            const selected = substrate === id;
            return (
              <button
                key={id}
                type="button"
                aria-pressed={selected}
                title={science ? prof.note : prof.label}
                onClick={() => onChangeSubstrate(id)}
                className={`inline-flex h-8 items-center gap-1.5 rounded-full px-2.5 text-xs ${
                  selected ? "bg-biolume text-biolume-ink font-medium" : "bg-line text-mist"
                }`}
              >
                <span
                  className="size-2 shrink-0 rounded-full border border-ink/40"
                  style={{ background: prof.visual.canvasRim }}
                />
                <span>{plain(prof.shortLabel)}</span>
                {science ? <span className="tabular-nums opacity-80">{Math.round(prof.contactAngleDeg)}°</span> : null}
              </button>
            );
          })}
        </div>
        <p className="mt-1.5 text-xs text-muted">
          {science
            ? "Смена подложки перестраивает купол под новый угол смачивания при сохранении физического объёма воды и массы веществ."
            : "На новой поверхности капля расплывётся или соберётся в купол. Воды и веществ останется столько же."}
        </p>
      </div>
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
