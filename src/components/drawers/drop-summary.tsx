import { num } from "@/ui/num";
import { useEffect, useRef } from "react";
import type { Snapshot } from "@/sim/world";
import { useScience } from "@/components/science-context";
import { ROLE_SWATCH } from "@/components/hud/types";
import { acidityName, roleName } from "@/ui/plain-language";

/** Who lives in the drop and what the water is like. It used to be a part of the top bar. */
export function DropSummary({ snap }: { snap: Snapshot }) {
  const science = useScience();
  const { counts, medium } = snap;
  return (
    <div className="flex flex-col gap-2 text-xs text-muted tabular-nums">
      <div className="flex flex-wrap gap-x-3 gap-y-1">
        {ROLE_SWATCH.filter((role) => counts[role.id] > 0).map((role) => (
          <span key={role.id} className="inline-flex items-center gap-1">
            <span className={`size-2 rounded-full ${role.className}`} />
            {counts[role.id]} {science ? role.label : roleName(role.id, false)}
          </span>
        ))}
      </div>
      <p>
        В воде: минералы {counts.motes} · планктон {counts.plankton} · нектар {counts.nectar}
        {counts.spores > 0 ? ` · споры ${counts.spores}` : ""} · поколение {snap.maxGeneration}
      </p>
      <p>
        {science
          ? `${Math.round(medium.temperatureC)}° · pH ${num(medium.pH, 1)} · O₂ ${num(medium.oxygen, 2)} · CO₂ ${num(medium.co2, 2)} · DOC ${num(medium.doc, 2)} · N ${num(medium.nitrogen, 2)} · P ${num(medium.phosphorus, 2)} · био ${num(medium.biomassPg / 1000, 1)} нг`
          : `${Math.round(medium.temperatureC)}° · ${acidityName(medium.pH, false)} · кислород ${num(medium.oxygen, 2)} · растворённая еда ${num(medium.doc, 2)}`}
      </p>
      {snap.history.length > 1 ? <Trend history={snap.history} /> : null}
    </div>
  );
}

function Trend({ history }: { history: Snapshot["history"] }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const cssW = canvas.clientWidth || 240;
    const cssH = canvas.clientHeight || 48;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(cssW * dpr);
    canvas.height = Math.round(cssH * dpr);
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cssW, cssH);
    const style = getComputedStyle(document.documentElement);
    const colors = [
      style.getPropertyValue("--color-role-photo").trim() || "#c6e35a",
      style.getPropertyValue("--color-role-graze").trim() || "#e2a63a",
      style.getPropertyValue("--color-role-hunt").trim() || "#ff5d73",
      style.getPropertyValue("--color-role-scavenge").trim() || "#b48cff",
      style.getPropertyValue("--color-role-filter").trim() || "#3ec8d8",
      style.getPropertyValue("--color-role-sip").trim() || "#ff8ec7",
      style.getPropertyValue("--color-role-latch").trim() || "#ff9a62",
      style.getPropertyValue("--color-role-venom").trim() || "#6dffa8",
    ];
    const keys = ["photo", "graze", "hunt", "scavenge", "filter", "sip", "latch", "venom"] as const;
    let max = 1;
    for (const sample of history) {
      for (const key of keys) max = Math.max(max, sample[key]);
    }
    keys.forEach((key, series) => {
      ctx.beginPath();
      ctx.strokeStyle = colors[series] ?? "#d7f4ff";
      ctx.lineWidth = 1.5;
      history.forEach((sample, i) => {
        const x = history.length === 1 ? 0 : (i / (history.length - 1)) * cssW;
        const y = cssH - 2 - (sample[key] / max) * (cssH - 6);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.stroke();
    });
  }, [history]);
  return <canvas ref={ref} className="h-12 w-full" aria-hidden="true" />;
}
