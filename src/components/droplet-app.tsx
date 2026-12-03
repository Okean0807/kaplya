import { lazy, Suspense, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import {
  Dna,
  ChevronDown,
  ChevronUp,
  Droplets,
  Eye,
  FlaskConical,
  Heart,
  LocateFixed,
  Minus,
  Orbit,
  Pause,
  Pipette,
  Play,
  Plus,
  RotateCcw,
  Share2,
  SlidersHorizontal,
  Sprout,
  Star,
  Sun,
  Wind,
} from "lucide-react";
import { DROP_RADIUS_MAX, PRESETS, ROLE_LABEL, SEASON_LABEL, SPEEDS, WEATHER_LABEL, World, type Genome, type Role, type Snapshot } from "@/sim/world";
import { LabPanel, type AuditCard } from "@/components/lab-panel";
import { dashboard, ExperimentRunner, parameterSweep, toCSV, toJSON } from "@/sim/lab/runner";
import { presetById } from "@/sim/lab/presets";
import { runAudit } from "@/sim/validate/audit";
import { temperatureCFromLegacy } from "@/sim/physics/units";
import { bindCanvas, clientToWorld, getCamera, panByScreen, resetCamera, setFollowEnabled, zoomAt, zoomCenter, type Insets } from "@/sim/render";
import { loadQualityChoice, loadViewMode, saveQualityChoice, saveViewMode, webgl2Available } from "@/view3d/support";
import type { View3D, View3DState } from "@/view3d/scene";
import { Sheet3D } from "@/components/sheet3d";
import { PIPETTE_DOSES, pipetteSubstances, substanceByView, substanceOf, type SubstanceId } from "@/sim/chemistry/substances";

const View3DBar = lazy(() => import("@/components/view3d-bar"));

type Tool = "watch" | "light" | "nutrient" | "pipette" | "toxin" | "seed" | "favor" | "cross";

const TOOLS: { id: Tool; label: string; hint: string; icon: typeof Eye }[] = [
  { id: "watch", label: "Смотреть", hint: "Коснитесь существа. Колёсико или два пальца приближают каплю, «Следить» держит клетку или род в центре.", icon: Eye },
  { id: "light", label: "Свет", hint: "Перетащите луч. Зелёные потянутся за ним.", icon: Sun },
  { id: "nutrient", label: "Корм", hint: "Минералы для зелёных. Планктон и нектар живут сами.", icon: Droplets },
  { id: "pipette", label: "Пипетка", hint: "Выберите вещество и дозу, коснитесь капли: оно мгновенно появится в нескольких ячейках сетки вокруг точки.", icon: Pipette },
  { id: "toxin", label: "Яд", hint: "Ядовитое пятно. Броня и циста спасают не всех.", icon: FlaskConical },
  { id: "seed", label: "Посев", hint: "Тринадцать форм: сито, медуза, стая, споры, паразит.", icon: Sprout },
  { id: "favor", label: "Отбор", hint: "Избранные сытее, и их реже едят. Это ваш отбор.", icon: Star },
  { id: "cross", label: "Крест", hint: "Коснитесь первой клетки, затем второй. Потомок получит гены обоих.", icon: Heart },
];

const PRESET_LIST: { id: string; label: string; gene: Genome }[] = [
  { id: "algae", label: "Водоросль", gene: PRESETS.algae },
  { id: "spore", label: "Споры", gene: PRESETS.spore },
  { id: "grazer", label: "Пастух", gene: PRESETS.grazer },
  { id: "school", label: "Стая", gene: PRESETS.school },
  { id: "filter", label: "Сито", gene: PRESETS.filter },
  { id: "sip", label: "Сосун", gene: PRESETS.sip },
  { id: "symbiont", label: "Симбионт", gene: PRESETS.symbiont },
  { id: "scavenger", label: "Падаль", gene: PRESETS.scavenger },
  { id: "hunter", label: "Охотник", gene: PRESETS.hunter },
  { id: "ambush", label: "Засада", gene: PRESETS.ambush },
  { id: "jelly", label: "Медуза", gene: PRESETS.jelly },
  { id: "parasite", label: "Паразит", gene: PRESETS.parasite },
  { id: "omnivore", label: "Всеядный", gene: PRESETS.omnivore },
];

const ROLE_SWATCH: { id: Role; label: string; className: string }[] = [
  { id: "photo", label: "свет", className: "bg-role-photo" },
  { id: "graze", label: "выпас", className: "bg-role-graze" },
  { id: "hunt", label: "охота", className: "bg-role-hunt" },
  { id: "scavenge", label: "падаль", className: "bg-role-scavenge" },
  { id: "filter", label: "сито", className: "bg-role-filter" },
  { id: "sip", label: "нектар", className: "bg-role-sip" },
  { id: "latch", label: "паразит", className: "bg-role-latch" },
  { id: "venom", label: "яд", className: "bg-role-venom" },
];

function ru(n: number, one: string, few: string, many: string) {
  const a = Math.abs(n) % 100;
  const b = a % 10;
  if (a > 10 && a < 20) return many;
  if (b === 1) return one;
  if (b >= 2 && b <= 4) return few;
  return many;
}

function wordTemp(t: number) {
  const c = Math.round(temperatureCFromLegacy(t));
  if (t < 0.85) return `холод ${c}°`;
  if (t > 1.18) return `жар ${c}°`;
  return `мягко ${c}°`;
}
function wordChem(c: number) {
  if (c < -0.2) return "светлая";
  if (c > 0.2) return "органика";
  return "равновесие";
}
function wordMut(m: number) {
  if (m < 0.7) return "тихо";
  if (m > 1.4) return "бурно";
  return "обычно";
}
function wordVol(v: number) {
  const area = v * v;
  if (area < 0.85) return "тесно";
  if (area < 1.4) return "как есть";
  if (area < 8) return `×${area.toFixed(1)}`;
  return "вдесятеро";
}
function wordLight(v: number) {
  if (v < 0.55) return "сумрак";
  if (v > 1.05) return "полдень";
  return "день";
}
function wordExposure(v: number) {
  if (v < 0.28) return "укрытие";
  if (v > 0.72) return "настежь";
  return "щель";
}

const Bench3D = lazy(() => import("@/components/bench3d"));

/** `?bench=1` shows the benchmark page instead of the app, so the user's save is never read or written. */
export function DropletApp() {
  const [bench] = useState(() => typeof window !== "undefined" && new URLSearchParams(window.location.search).get("bench") === "1");
  if (bench) {
    return (
      <Suspense fallback={null}>
        <Bench3D />
      </Suspense>
    );
  }
  return <DropletMain />;
}

function DropletMain() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const worldRef = useRef<World | null>(null);
  const runnerRef = useRef<ExperimentRunner>(new ExperimentRunner());
  const stashRef = useRef<string | null>(null);
  const [labNote, setLabNote] = useState("");
  const [audit, setAudit] = useState<AuditCard | null>(null);
  const topRef = useRef<HTMLDivElement>(null);
  const botRef = useRef<HTMLDivElement>(null);
  const insetsRef = useRef<Insets>({ top: 108, bottom: 168 });
  const toolRef = useRef<Tool>("watch");
  const presetRef = useRef<Genome>(PRESETS.algae);
  const dragRef = useRef<Tool | null>(null);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const pinchRef = useRef<{ dist: number; x: number; y: number } | null>(null);
  const watchDrag = useRef<{ x: number; y: number; moved: boolean } | null>(null);
  const host3dRef = useRef<HTMLDivElement>(null);
  const view3dRef = useRef<View3D | null>(null);
  const stop2dRef = useRef<(() => void) | null>(null);
  const disposedRef = useRef(false);
  const applyRef = useRef<(p: { x: number; y: number }, fromMove: boolean) => void>(() => {});

  const [snap, setSnap] = useState<Snapshot | null>(null);
  const [tool, setTool] = useState<Tool>("watch");
  const [preset, setPreset] = useState("algae");
  const [pipetteId, setPipetteId] = useState<SubstanceId>("phosphate");
  const [pipetteDose, setPipetteDose] = useState(1);
  const [hint, setHint] = useState(true);
  const [news, setNews] = useState(false);
  const [envOpen, setEnvOpen] = useState(false);
  const [speciesOpen, setSpeciesOpen] = useState(false);
  const [genesOpen, setGenesOpen] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [cam, setCam] = useState({ zoom: 1, follow: false });
  const [view, setView] = useState<"2d" | "3d">("2d");
  const [show3d, setShow3d] = useState(false);
  const [glOk, setGlOk] = useState(true);
  const [v3, setV3] = useState<View3DState | null>(null);
  const [qualityChoice, setQualityChoice] = useState("auto");
  const [layer, setLayer] = useState(2);
  const [topOpen, setTopOpen] = useState(true);
  const [barOpen, setBarOpen] = useState(false);
  const fold = show3d && !topOpen;

  toolRef.current = tool;
  presetRef.current = PRESET_LIST.find((p) => p.id === preset)?.gene ?? PRESETS.algae;

  useLayoutEffect(() => {
    const measure = () => {
      insetsRef.current = {
        top: (topRef.current?.offsetHeight ?? 0) + 6,
        bottom: (botRef.current?.offsetHeight ?? 0) + 6,
      };
    };
    measure();
    const ro = new ResizeObserver(measure);
    if (topRef.current) ro.observe(topRef.current);
    if (botRef.current) ro.observe(botRef.current);
    return () => ro.disconnect();
  }, [hint, news, envOpen, speciesOpen, genesOpen, tool, confirmReset, snap?.selected?.id, view, snap?.fieldView, topOpen, barOpen, show3d, v3?.recording]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    disposedRef.current = false;
    const world = new World();
    world.restore();
    worldRef.current = world;
    setSnap(world.snapshot());
    const gl = webgl2Available();
    setGlOk(gl);
    setQualityChoice(loadQualityChoice());
    if (gl && loadViewMode() === "3d") setView("3d");
    if (window.innerWidth < 640) setTopOpen(false);
    if (localStorage.getItem("kaplya-hint") === "1") setHint(false);
    if (localStorage.getItem("kaplya-hint") === "1" && localStorage.getItem("kaplya-news") !== "1") setNews(true);
    const runner = runnerRef.current;
    stop2dRef.current = bindCanvas(canvas, world, () => insetsRef.current);
    const poll = window.setInterval(() => {
      if (runner.status === "running") runner.advance(world, runner.stepsPerFrame);
      setSnap(world.snapshot());
      setCam((prev) => {
        const next = getCamera();
        return prev.zoom === next.zoom && prev.follow === next.follow ? prev : next;
      });
      const v = view3dRef.current;
      if (v) {
        const st = v.state();
        const key = (x: View3DState) => JSON.stringify({ ...x, fps: Math.round(x.fps), distance: 0, drawCalls: 0, triangles: 0, nearCells: 0, flagella: 0, tracers: 0, recordSeconds: Math.round(x.recordSeconds) });
        setV3((prev) => (prev && key(prev) === key(st) ? prev : st));
      }
    }, 250);
    const save = window.setInterval(() => {
      if (stashRef.current) return;
      world.persist();
    }, 4000);
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement) return;
      if (e.code === "Space") {
        e.preventDefault();
        world.togglePause();
      } else if (e.key >= "1" && e.key <= "6") {
        const speed = SPEEDS[Number(e.key) - 1];
        if (speed) world.setSpeed(speed);
      } else if ((e.key === "+" || e.key === "=") && canvas) {
        e.preventDefault();
        if (view3dRef.current) view3dRef.current.zoomBy(1.18);
        else zoomCenter(canvas, 1.18, insetsRef.current);
      } else if ((e.key === "-" || e.key === "_") && canvas) {
        e.preventDefault();
        if (view3dRef.current) view3dRef.current.zoomBy(1 / 1.18);
        else zoomCenter(canvas, 1 / 1.18, insetsRef.current);
      } else if (e.key === "0") {
        if (view3dRef.current) view3dRef.current.home();
        else resetCamera();
      } else if (e.key === "f" && (world.selectedId != null || world.highlightLineage != null)) {
        if (view3dRef.current) view3dRef.current.setFollow(!view3dRef.current.state().follow);
        else setFollowEnabled(!getCamera().follow);
      }
      setSnap(world.snapshot());
      setCam(getCamera());
    };
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const dy = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaMode === 2 ? e.deltaY * canvas.clientHeight : e.deltaY;
      zoomAt(canvas, e.clientX, e.clientY, Math.exp(-dy * 0.00115), insetsRef.current);
      setCam(getCamera());
    };
    canvas.addEventListener("wheel", onWheel, { passive: false });
    window.addEventListener("keydown", onKey);
    return () => {
      disposedRef.current = true;
      stop2dRef.current?.();
      stop2dRef.current = null;
      window.clearInterval(poll);
      window.clearInterval(save);
      world.persist();
      canvas.removeEventListener("wheel", onWheel);
      window.removeEventListener("keydown", onKey);
    };
  }, []);

  // The 3D view is a separate chunk (three.js). It loads only when 3D is switched on, and it takes over
  // the frame loop (stepping the model) from the 2D canvas while it is active.
  useEffect(() => {
    if (view !== "3d") return;
    const world = worldRef.current;
    const canvas = canvasRef.current;
    const host = host3dRef.current;
    if (!world || !canvas || !host) return;
    let cancelled = false;
    let mounted: View3D | null = null;
    import("@/view3d/scene")
      .then((m) => {
        if (cancelled) return;
        stop2dRef.current?.();
        stop2dRef.current = null;
        mounted = m.mountView3D(host, world, {
          getTool: () => toolRef.current,
          onPoint: (p, fromMove) => applyRef.current(p, fromMove),
          getInsets: () => insetsRef.current,
          quality: loadQualityChoice() as "auto" | "low" | "medium" | "high",
        });
        view3dRef.current = mounted;
        setShow3d(true);
        setV3(mounted.state());
      })
      .catch(() => {
        if (cancelled) return;
        setGlOk(false);
        setView("2d");
      });
    return () => {
      cancelled = true;
      if (mounted) {
        mounted.dispose();
        view3dRef.current = null;
        setShow3d(false);
        setV3(null);
        if (!disposedRef.current) stop2dRef.current = bindCanvas(canvas, world, () => insetsRef.current);
      }
    };
  }, [view]);

  function chooseView(next: "2d" | "3d") {
    if (next === "3d" && !glOk) return;
    saveViewMode(next);
    setView(next);
  }

  function sync() {
    const world = worldRef.current;
    if (world) setSnap(world.snapshot());
  }

  function point(e: React.PointerEvent) {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    return clientToWorld(canvas, e.clientX, e.clientY);
  }

  function apply(p: { x: number; y: number }, fromMove: boolean) {
    const world = worldRef.current;
    if (!world) return;
    const current = toolRef.current;
    if (current === "light") world.moveLight(p.x, p.y);
    else if (current === "nutrient") world.dropNutrients(p.x, p.y);
    else if (current === "toxin") world.dropToxin(p.x, p.y);
    else if (fromMove) return;
    else if (current === "pipette") {
      // 3D taps land on the free surface or the substrate: the tip reaches the upper part of the drop there
      const dose = PIPETTE_DOSES[pipetteDose] ?? PIPETTE_DOSES[1];
      world.addSubstance(pipetteId, dose * world.geometry.volumeUl, p.x, p.y, view === "3d" ? world.geometry.heightUm * 0.8 : undefined);
    }
    else if (current === "seed") world.sow(presetRef.current, p.x, p.y);
    else if (current === "favor") world.favorAt(p.x, p.y);
    else if (current === "cross") world.crossAt(p.x, p.y);
    else world.selectAt(p.x, p.y);
    setSnap(world.snapshot());
  }
  applyRef.current = apply;

  function onPointerDown(e: React.PointerEvent<HTMLCanvasElement>) {
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    e.currentTarget.setPointerCapture(e.pointerId);
    if (pointers.current.size >= 2) {
      dragRef.current = null;
      watchDrag.current = null;
      const pts = [...pointers.current.values()];
      const a = pts[0]!;
      const b = pts[1]!;
      pinchRef.current = {
        dist: Math.hypot(a.x - b.x, a.y - b.y) || 1,
        x: (a.x + b.x) / 2,
        y: (a.y + b.y) / 2,
      };
      return;
    }
    const p = point(e);
    if (!p) return;
    if (toolRef.current === "watch" && getCamera().zoom > 1.02) {
      watchDrag.current = { x: e.clientX, y: e.clientY, moved: false };
      dragRef.current = "watch";
      return;
    }
    watchDrag.current = null;
    dragRef.current = toolRef.current;
    apply(p, false);
  }

  function onPointerMove(e: React.PointerEvent<HTMLCanvasElement>) {
    if (!pointers.current.has(e.pointerId)) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const canvas = canvasRef.current;
    if (pointers.current.size >= 2 && pinchRef.current && canvas) {
      const pts = [...pointers.current.values()];
      const a = pts[0]!;
      const b = pts[1]!;
      const dist = Math.hypot(a.x - b.x, a.y - b.y) || 1;
      const mx = (a.x + b.x) / 2;
      const my = (a.y + b.y) / 2;
      const factor = dist / pinchRef.current.dist;
      if (factor > 1.01 || factor < 0.99) zoomAt(canvas, mx, my, factor, insetsRef.current);
      const pdx = mx - pinchRef.current.x;
      const pdy = my - pinchRef.current.y;
      if (pdx * pdx + pdy * pdy > 9) panByScreen(canvas, pdx, pdy);
      pinchRef.current = { dist, x: mx, y: my };
      setCam(getCamera());
      return;
    }
    if (watchDrag.current && canvas) {
      const dx = e.clientX - watchDrag.current.x;
      const dy = e.clientY - watchDrag.current.y;
      if (!watchDrag.current.moved && dx * dx + dy * dy < 36) return;
      watchDrag.current.moved = true;
      panByScreen(canvas, dx, dy);
      watchDrag.current.x = e.clientX;
      watchDrag.current.y = e.clientY;
      setCam(getCamera());
      return;
    }
    if (!dragRef.current) return;
    const p = point(e);
    if (!p) return;
    apply(p, true);
  }

  function endPointer(e: React.PointerEvent<HTMLCanvasElement>, selectIfTap: boolean) {
    const wasWatch = watchDrag.current;
    if (selectIfTap && wasWatch && !wasWatch.moved) {
      const p = point(e);
      const world = worldRef.current;
      if (p && world) {
        world.selectAt(p.x, p.y);
        setSnap(world.snapshot());
      }
    }
    pointers.current.delete(e.pointerId);
    if (pointers.current.size < 2) pinchRef.current = null;
    if (pointers.current.size === 0) {
      dragRef.current = null;
      watchDrag.current = null;
    }
  }

  const active = TOOLS.find((t) => t.id === tool) ?? TOOLS[0]!;
  const counts = snap?.counts;

  return (
    <main className="fixed inset-0 select-none overflow-hidden bg-ink text-mist">
      <div ref={host3dRef} className={show3d ? "absolute inset-0" : "hidden"} />
      <canvas
        ref={canvasRef}
        className={show3d ? "hidden" : "absolute inset-0 h-full w-full touch-none"}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={(e) => endPointer(e, true)}
        onPointerCancel={(e) => endPointer(e, false)}
        aria-hidden="true"
      />
      <div className="pointer-events-none absolute inset-0 flex flex-col">
        <div ref={topRef} className={`pointer-events-auto ${fold ? "p-2" : "p-3"}`}>
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h1 className="font-display text-3xl leading-none tracking-tight">Капля</h1>
              <p className={`mt-1 text-sm text-muted ${fold ? "hidden" : ""}`}>
                {snap ? (
                  <>
                    день {snap.day}
                    {" · "}
                    {SEASON_LABEL[snap.season]}, {WEATHER_LABEL[snap.weather]}
                    {snap.volume * snap.volume > 1.35 ? ` · вода ×${(snap.volume * snap.volume).toFixed(1)}` : ""}
                    {" · "}
                    {counts?.total ?? 0} {ru(counts?.total ?? 0, "особь", "особи", "особей")}
                    {" · "}
                    {snap.species} {ru(snap.species, "вид", "вида", "видов")}
                    <span className="hidden sm:inline"> · поколение {snap.maxGeneration}</span>
                    {snap.paused ? <span className="text-coral"> · пауза</span> : <span> · время ×{snap.speed}</span>}
                  </>
                ) : (
                  "капля собирается"
                )}
              </p>
              <div className={fold ? "hidden" : ""}>
              {snap?.pace ? (
                <p className="mt-1 text-xs text-muted tabular-nums">
                  {snap.pace.fps.toFixed(0)} кадр/с · {snap.pace.sps.toFixed(0)} шаг/с · {snap.pace.agents} клеток · поле {snap.pace.fieldCells} ·{" "}
                  {snap.pace.stepMs.toFixed(1)} мс · {snap.pace.bottleneck}
                  {snap.pace.memoryMB > 0 ? ` · ${snap.pace.memoryMB.toFixed(0)} МБ` : ""}
                  {snap.pace.mode !== "full" ? " · упрощённый рисунок" : ""}
                </p>
              ) : null}
              {counts ? (
                <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted">
                  {ROLE_SWATCH.filter((role) => counts[role.id] > 0).map((role) => (
                    <Legend key={role.id} className={role.className} label={role.label} value={counts[role.id]} />
                  ))}
                  <span className="tabular-nums">минералы {counts.motes}</span>
                  <span className="tabular-nums">планктон {counts.plankton}</span>
                  <span className="tabular-nums">нектар {counts.nectar}</span>
                  {counts.spores > 0 ? <span className="tabular-nums">споры {counts.spores}</span> : null}
                  {snap && snap.hgt.dna + snap.hgt.phage + snap.hgt.vesicles > 0 ? (
                    <span className="tabular-nums">
                      носители {snap.hgt.dna + snap.hgt.phage + snap.hgt.vesicles}
                    </span>
                  ) : null}
                </div>
              ) : null}
              {snap ? (
                <p className="mt-1 text-xs text-muted tabular-nums">
                  {Math.round(snap.medium.temperatureC)}° · pH {snap.medium.pH.toFixed(1)} · O₂ {snap.medium.oxygen.toFixed(2)} · CO₂{" "}
                  {snap.medium.co2.toFixed(2)} · DOC {snap.medium.doc.toFixed(2)} · N {snap.medium.nitrogen.toFixed(2)} · P{" "}
                  {snap.medium.phosphorus.toFixed(2)} · {snap.medium.volumeUl.toFixed(2)} µL · осмо {snap.medium.osmolarity.toFixed(2)} · био{" "}
                  {(snap.medium.biomassPg / 1000).toFixed(1)} нг
                </p>
              ) : null}
              {snap && snap.events.length > 0 ? (
                <p className="mt-1 truncate text-xs text-muted">{snap.events[snap.events.length - 1]!.text}</p>
              ) : null}
              </div>
            </div>
            <div className="flex shrink-0 flex-col items-end gap-1">
              <div className="flex gap-1">
              {show3d ? (
                <IconButton label={topOpen ? "Свернуть панель" : "Развернуть панель"} pressed={!topOpen} tone="live" onClick={() => setTopOpen((v) => !v)}>
                  {topOpen ? <ChevronUp className="size-4" /> : <ChevronDown className="size-4" />}
                </IconButton>
              ) : null}
              <IconButton
                label={snap?.paused ? "Пуск" : "Пауза"}
                pressed={snap?.paused ?? false}
                onClick={() => {
                  worldRef.current?.togglePause();
                  sync();
                }}
              >
                {snap?.paused ? <Play className="size-4" /> : <Pause className="size-4" />}
              </IconButton>
              <div
                role="group"
                aria-label="Вид"
                className="flex h-11 overflow-hidden rounded-xl bg-ink-2/80 text-xs font-medium"
              >
                <button
                  type="button"
                  aria-pressed={view === "2d"}
                  onClick={() => chooseView("2d")}
                  className={`px-3 ${view === "2d" ? "bg-biolume text-biolume-ink" : "text-mist"}`}
                >
                  2D
                </button>
                <button
                  type="button"
                  aria-pressed={view === "3d"}
                  aria-disabled={!glOk}
                  disabled={!glOk}
                  title={glOk ? "Трёхмерный вид" : "3D недоступен: нужен WebGL2"}
                  onClick={() => chooseView("3d")}
                  className={`px-3 ${view === "3d" ? "bg-biolume text-biolume-ink" : glOk ? "text-mist" : "text-muted opacity-50"}`}
                >
                  3D
                </button>
              </div>
              </div>
              {!glOk ? <p className="text-right text-[11px] text-muted">3D: нужен WebGL2</p> : null}
              <div className="flex gap-1">
                <IconButton
                  label="Дальше"
                  onClick={() => {
                    if (view3dRef.current) {
                      view3dRef.current.zoomBy(1 / 1.18);
                      return;
                    }
                    const canvas = canvasRef.current;
                    if (!canvas) return;
                    zoomCenter(canvas, 1 / 1.18, insetsRef.current);
                    setCam(getCamera());
                  }}
                >
                  <Minus className="size-4" />
                </IconButton>
                <button
                  type="button"
                  aria-label="Вернуть обзор"
                  onClick={() => {
                    if (view3dRef.current) {
                      view3dRef.current.home();
                      return;
                    }
                    resetCamera();
                    setCam(getCamera());
                  }}
                  className="flex h-11 min-w-11 items-center justify-center rounded-xl bg-ink-2/80 px-2 text-xs font-medium text-mist"
                >
                  {show3d || cam.zoom < 1.05 ? "обзор" : `×${cam.zoom.toFixed(1)}`}
                </button>
                <IconButton
                  label="Ближе"
                  onClick={() => {
                    if (view3dRef.current) {
                      view3dRef.current.zoomBy(1.18);
                      return;
                    }
                    const canvas = canvasRef.current;
                    if (!canvas) return;
                    zoomCenter(canvas, 1.18, insetsRef.current);
                    setCam(getCamera());
                  }}
                >
                  <Plus className="size-4" />
                </IconButton>
                {snap?.selected || snap?.highlightLineage ? (
                  <IconButton
                    label={(show3d ? v3?.follow : cam.follow) ? "Отпустить" : "Следить"}
                    pressed={show3d ? (v3?.follow ?? false) : cam.follow}
                    tone="live"
                    onClick={() => {
                      if (view3dRef.current) {
                        view3dRef.current.setFollow(!view3dRef.current.state().follow);
                        setV3(view3dRef.current.state());
                        return;
                      }
                      setFollowEnabled(!getCamera().follow);
                      setCam(getCamera());
                    }}
                  >
                    <LocateFixed className="size-4" />
                  </IconButton>
                ) : null}
              </div>
            </div>
          </div>
          <div className={`mt-2 flex items-center gap-1 overflow-x-auto pb-0.5 ${fold ? "hidden" : ""}`}>
            <span className="shrink-0 pr-1 text-xs text-muted">время</span>
            {SPEEDS.map((speed) => (
              <button
                key={speed}
                type="button"
                aria-pressed={snap?.speed === speed && !snap.paused}
                aria-label={speed === 1 ? "Настоящее время" : `Ускорить время в ${speed} раз`}
                onClick={() => {
                  worldRef.current?.setSpeed(speed);
                  sync();
                }}
                className={`h-11 shrink-0 rounded-xl px-3 text-sm font-medium tabular-nums ${
                  snap?.speed === speed && !snap.paused ? "bg-biolume text-biolume-ink" : "bg-ink-2/80 text-mist"
                }`}
              >
                ×{speed}
              </button>
            ))}
          </div>
          <p className={`mt-1 text-xs text-muted ${fold ? "hidden" : ""}`}>×1 — как течёт время. ×100 — сутки за несколько секунд.</p>
          {show3d && v3 && view3dRef.current ? (
            <Suspense fallback={null}>
              <View3DBar
                view={view3dRef.current}
                state={v3}
                layer={layer}
                quality={qualityChoice}
                expanded={barOpen}
                onExpanded={setBarOpen}
                onLayer={(n) => {
                  setLayer(n);
                  view3dRef.current?.setFieldLayer(n);
                }}
                onQuality={(c) => {
                  setQualityChoice(c);
                  saveQualityChoice(c);
                  view3dRef.current?.setQuality(c as "auto" | "low" | "medium" | "high");
                  if (view3dRef.current) setV3(view3dRef.current.state());
                }}
                onChange={() => {
                  if (view3dRef.current) setV3(view3dRef.current.state());
                }}
              />
            </Suspense>
          ) : null}
          {snap && snap.mode !== "laboratory" ? (
            <div className={`mt-2 flex items-center gap-1 overflow-x-auto ${fold ? "hidden" : ""}`}>
              <span className="shrink-0 pr-1 text-xs text-muted">ход</span>
              {(
                [
                  ["full", "Полный"],
                  ["balanced", "Ровный"],
                  ["fast", "Быстрый"],
                ] as const
              ).map(([mode, label]) => (
                <button
                  key={mode}
                  type="button"
                  aria-pressed={snap.pace.mode === mode}
                  onClick={() => {
                    worldRef.current?.setPerformanceMode(mode);
                    sync();
                  }}
                  className={`h-9 shrink-0 rounded-full px-3 text-xs ${
                    snap.pace.mode === mode ? "bg-biolume text-biolume-ink" : "bg-ink-2/80 text-mist"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          ) : null}
          {snap?.pace.mode === "fast" && !fold ? (
            <p className="mt-1 text-xs text-muted">Быстрый ход рисует реже и держит ровный шаг. Лаборатория его не берёт.</p>
          ) : null}
          {snap && snap.history.length > 1 && !fold ? (
            <div className="mt-2 hidden max-w-xs sm:block">
              <Trend history={snap.history} />
            </div>
          ) : null}
        </div>

        <div className="flex-1" />

        <div
          ref={botRef}
          className={`pointer-events-auto flex flex-col gap-2 ${show3d ? "p-2" : "p-3"} ${
            envOpen || speciesOpen || genesOpen ? "max-h-[74%]" : "max-h-1/2"
          }`}
        >
          <div className="flex min-h-0 flex-col gap-2 overflow-y-auto">
          {counts && counts.total === 0 ? (
            <p className="rounded-2xl border border-line bg-ink-2/80 px-3 py-2 text-sm text-mist backdrop-blur-md">
              Капля пуста. Посейте жизнь или начните заново.
            </p>
          ) : null}

          {hint ? (
            <div className="rounded-2xl border border-line bg-ink-2/80 p-4 backdrop-blur-md">
              <p className="font-display text-xl leading-tight">Одна капля. Целый мир.</p>
              <p className="mt-2 text-sm leading-relaxed text-muted">
                Свет и минералы кормят зелёных, они роняют нектар. Планктон цветёт у луча — его пьёт сито. Пастухи
                ходят стаями, медузы заманивают и жалят, паразиты садятся на крупных. Споры уносят потомство, соседи
                скрещиваются, а чужой ген иногда переходит через ДНК, мостик, фаг или пузырёк — кнопка «Гены».
              </p>
              <button
                type="button"
                className="mt-3 h-11 rounded-full bg-biolume px-4 text-sm font-medium text-biolume-ink"
                onClick={() => {
                  localStorage.setItem("kaplya-hint", "1");
                  setHint(false);
                }}
              >
                Смотреть
              </button>
            </div>
          ) : null}

          {news ? (
            <div className="rounded-2xl border border-line bg-ink-2/80 p-4 backdrop-blur-md">
              <p className="font-display text-xl leading-tight">Капля стала гуще</p>
              <p className="mt-2 text-sm leading-relaxed text-muted">
                Новые корма — планктон, нектар и споры. Новые формы — сито, медуза, стая, сосун, симбионт, засада и
                паразит. Рядом живущие скрещиваются, споры ложатся в осадок, в мороз и засуху клетка уходит в цисту.
              </p>
              <button
                type="button"
                className="mt-3 h-11 rounded-full bg-biolume px-4 text-sm font-medium text-biolume-ink"
                onClick={() => {
                  localStorage.setItem("kaplya-news", "1");
                  setNews(false);
                }}
              >
                Дальше
              </button>
            </div>
          ) : null}

          {snap?.selected ? (
            <Sheet3D active={show3d} resetKey={snap.selected.id} title={snap.selected.name}>
            <Inspector
              selected={snap.selected}
              onFeed={() => {
                worldRef.current?.feedSelected();
                sync();
              }}
              onSplit={() => {
                worldRef.current?.splitSelected();
                sync();
              }}
              onMutate={() => {
                worldRef.current?.mutateSelected();
                sync();
              }}
              onCross={() => {
                const world = worldRef.current;
                const id = snap.selected?.id;
                if (!world || id == null || snap.selected?.dormant) return;
                world.mateId = id;
                setTool("cross");
                sync();
              }}
              onShed={() => {
                worldRef.current?.shedSelected();
                setGenesOpen(true);
                sync();
              }}
              onRemove={() => {
                worldRef.current?.removeSelected();
                sync();
              }}
              onClose={() => {
                if (worldRef.current) worldRef.current.selectedId = null;
                sync();
              }}
              onKin={() => {
                const world = worldRef.current;
                const org = snap.selected;
                if (!world || !org) return;
                const on = world.highlightLineage !== org.lineageId;
                world.highlightLineage = on ? org.lineageId : null;
                setFollowEnabled(on);
                setCam(getCamera());
                setSpeciesOpen(true);
                sync();
              }}
            />
            </Sheet3D>
          ) : null}

          {genesOpen && snap ? <GeneStudy hgt={snap.hgt} /> : null}

          {speciesOpen && snap ? (
            <div className="max-h-80 overflow-y-auto rounded-2xl border border-line bg-ink-2/80 p-3 backdrop-blur-md">
              <p className="text-xs uppercase tracking-wide text-muted">Живые виды</p>
              {snap.lineages.length === 0 ? (
                <p className="mt-2 text-sm text-muted">Пока никого.</p>
              ) : (
                <ul className="mt-2 flex flex-col gap-1">
                  {snap.lineages.map((line) => (
                    <li key={line.id}>
                      <button
                        type="button"
                        onClick={() => {
                          const world = worldRef.current;
                          if (!world) return;
                          const next = world.highlightLineage === line.id ? null : line.id;
                          world.highlightLineage = next;
                          world.selectedId = null;
                          setFollowEnabled(next != null);
                          setCam(getCamera());
                          sync();
                        }}
                        className={`flex h-11 w-full items-center gap-2 rounded-xl px-2 text-left text-sm ${
                          snap.highlightLineage === line.id ? "bg-line" : ""
                        }`}
                      >
                        <span
                          className="size-2.5 shrink-0 rounded-full"
                          style={{ background: `hsl(${line.hue} 70% 58%)` }}
                        />
                        <span className="min-w-0 flex-1 truncate">
                          {line.name}
                          <span className="text-muted">
                            {" "}
                            · {ROLE_LABEL[line.role]}
                            {line.parentName ? ` · от ${line.parentName}` : ""}
                          </span>
                        </span>
                        <span className="tabular-nums text-muted">{line.count}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              <div className="mt-3 border-t border-line pt-2">
                <p className="text-xs uppercase tracking-wide text-muted">Родословная</p>
                {snap.pedigree.length === 0 ? (
                  <p className="mt-2 text-sm text-muted">Выберите вид или клетку — увидите, от кого пошёл род.</p>
                ) : (
                  <ul className="mt-2 flex flex-col">
                    {snap.pedigree.map((node) => (
                      <li key={`${node.kind}-${node.id}`}>
                        <button
                          type="button"
                          onClick={() => {
                            const world = worldRef.current;
                            if (!world || node.alive <= 0) return;
                            const next = world.highlightLineage === node.id ? null : node.id;
                            world.highlightLineage = next;
                            world.selectedId = null;
                            setFollowEnabled(next != null);
                            setCam(getCamera());
                            sync();
                          }}
                          className={`flex h-10 w-full items-center gap-2 rounded-lg pr-2 text-left text-sm ${
                            node.kind === "focus" ? "bg-line" : ""
                          } ${node.alive <= 0 ? "text-muted" : ""}`}
                          style={{ paddingLeft: 8 + node.depth * 14 }}
                        >
                          <span
                            className="size-2 shrink-0 rounded-full"
                            style={{ background: `hsl(${node.hue} 70% 58%)`, opacity: node.alive > 0 ? 1 : 0.45 }}
                          />
                          <span className="min-w-0 flex-1 truncate">
                            {node.name}
                            <span className="text-muted">
                              {" "}
                              · {ROLE_LABEL[node.role]}
                              {node.kind === "sibling" ? " · ветвь" : node.kind === "child" ? " · потомок" : ""}
                            </span>
                          </span>
                          <span className="tabular-nums text-muted">{node.alive > 0 ? node.alive : "исчез"}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              {snap.events.length > 0 ? (
                <div className="mt-3 border-t border-line pt-2">
                  <p className="text-xs uppercase tracking-wide text-muted">Хроника</p>
                  <ul className="mt-1 flex flex-col gap-1">
                    {[...snap.events].reverse().map((event) => (
                      <li key={event.id} className="text-sm text-mist">
                        {event.text}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </div>
          ) : null}

          {envOpen && snap ? (
            <div className="rounded-2xl border border-line bg-ink-2/80 p-3 backdrop-blur-md">
              <p className="text-sm">
                Снаружи {SEASON_LABEL[snap.season]}, {WEATHER_LABEL[snap.weather]}
                {" · "}
                капля ×{(snap.volume * snap.volume).toFixed(1)}
              </p>
              <p className="mt-1 text-xs leading-relaxed text-muted">
                Дождь настежь разливает каплю почти в десять раз: вода пресная, жизнь редеет, потом капля снова
                сжимается и соли густеют. Клетки пьют растворённую пищу и оставляют осадок. Снег и мороз прячут
                их в цисты; споры в иле пережидают и прорастают, когда теплеет. Пыль мутит воду и приносит чужих.
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  type="button"
                  aria-pressed={snap.mode === "sandbox"}
                  onClick={() => {
                    const raw = stashRef.current;
                    const pond = worldRef.current;
                    if (pond && raw) {
                      pond.applyCapture(raw);
                      pond.paused = false;
                      stashRef.current = null;
                      runnerRef.current.tookPond = false;
                      runnerRef.current.stop();
                      setLabNote("Капля снова как была.");
                    }
                    pond?.setMode("sandbox");
                    sync();
                  }}
                  className={`h-11 rounded-full px-3 text-sm ${snap.mode === "sandbox" ? "bg-biolume text-biolume-ink" : "bg-line text-mist"}`}
                >
                  Песочница
                </button>
                <button
                  type="button"
                  aria-pressed={snap.mode === "laboratory"}
                  onClick={() => {
                    worldRef.current?.setMode("laboratory");
                    sync();
                  }}
                  className={`h-11 rounded-full px-3 text-sm ${snap.mode === "laboratory" ? "bg-biolume text-biolume-ink" : "bg-line text-mist"}`}
                >
                  Лаборатория
                </button>
              </div>
              <p className="mt-1 text-xs text-muted">
                {snap.mode === "laboratory"
                  ? "Закрытая капля: без воздуха, дождя и подсева. Опыт ниже фиксирует зерно и не пишет науку в кнопки."
                  : "Открытая лужа. Погода меняет воду, воздух обменивается газом, изредка приходят гости."}
              </p>
              {snap.mode === "laboratory" ? (
                <LabPanel
                  view={dashboard(runnerRef.current, worldRef.current)}
                  message={labNote}
                  onPreset={(id) => {
                    const answer = runnerRef.current.selectPreset(id);
                    setLabNote(answer.ok ? "" : (answer.reason ?? ""));
                    sync();
                  }}
                  onSeed={(seed) => {
                    const answer = runnerRef.current.setSeed(seed);
                    setLabNote(answer.ok ? "" : (answer.reason ?? ""));
                    sync();
                  }}
                  onParam={(id, value) => {
                    const answer = runnerRef.current.setParameter(id, value);
                    setLabNote(answer.ok ? "" : (answer.reason ?? ""));
                    sync();
                  }}
                  onStart={() => {
                    const world = worldRef.current;
                    const runner = runnerRef.current;
                    if (!world) return;
                    if (!runner.definition) runner.selectPreset("evaporation");
                    if (runner.definition?.engine === "world" && !stashRef.current) stashRef.current = JSON.stringify(world.capture());
                    if (runner.definition?.id === "headline") runner.stepsPerFrame = 1;
                    const answer = runner.start(world);
                    setLabNote(answer.ok ? (runner.definition?.id === "headline" ? "Сутки и тысяча клеток. Это длинный прогон." : "") : (answer.reason ?? ""));
                    sync();
                  }}
                  onPause={() => {
                    runnerRef.current.pause();
                    sync();
                  }}
                  onStep={() => {
                    const world = worldRef.current;
                    const runner = runnerRef.current;
                    if (!world) return;
                    if (runner.status === "idle") {
                      if (!runner.definition) runner.selectPreset("evaporation");
                      if (runner.definition?.engine === "world" && !stashRef.current) stashRef.current = JSON.stringify(world.capture());
                      runner.start(world);
                    }
                    runner.step(world);
                    sync();
                  }}
                  onStop={() => {
                    runnerRef.current.stop();
                    sync();
                  }}
                  onSpeed={(steps) => {
                    runnerRef.current.stepsPerFrame = steps;
                    sync();
                  }}
                  onSeries={(id) => {
                    runnerRef.current.seriesId = id;
                    sync();
                  }}
                  onExport={(kind) => {
                    const result = runnerRef.current.result;
                    if (!result) {
                      setLabNote("Сначала дождитесь результата.");
                      return;
                    }
                    const blob = new Blob([kind === "json" ? toJSON(result) : toCSV(result)], {
                      type: kind === "json" ? "application/json" : "text/csv",
                    });
                    const url = URL.createObjectURL(blob);
                    const link = document.createElement("a");
                    link.href = url;
                    link.download = kind === "json" ? "kaplya-experiment.json" : "kaplya-experiment.csv";
                    link.click();
                    URL.revokeObjectURL(url);
                  }}
                  onRestore={() => {
                    const raw = stashRef.current;
                    const pond = worldRef.current;
                    if (pond && raw) {
                      pond.applyCapture(raw);
                      pond.paused = false;
                    }
                    stashRef.current = null;
                    runnerRef.current.tookPond = false;
                    runnerRef.current.stop();
                    setLabNote("Капля снова как была.");
                    sync();
                  }}
                  onSweep={() => {
                    const base = runnerRef.current.definition?.engine === "physics" ? runnerRef.current.definition : presetById("evaporation");
                    if (!base) return;
                    const sweep = parameterSweep(base, { parameterId: "atmosphere.relativeHumidity", values: [0.3, 0.8], replicates: 1 });
                    if (!sweep.ok) {
                      setLabNote(sweep.reason ?? "");
                      return;
                    }
                    const dry = sweep.results[0]?.aggregate.volume?.mean;
                    const wet = sweep.results[1]?.aggregate.volume?.mean;
                    setLabNote(`Влажность 30% оставила ${dry?.toPrecision(3) ?? "?"} мкл, 80% — ${wet?.toPrecision(3) ?? "?"} мкл.`);
                  }}
                  audit={audit}
                  onAudit={() => {
                    const report = runAudit();
                    const sens = report.checks.find((check) => check.id === "sensitivity.rank");
                    const fine = report.checks.find((check) => check.id === "sensitivity.onePercent");
                    const held = report.checks.find((check) => check.id === "calibration.holdout");
                    const swing = Number(sens?.evidence.swing ?? 0);
                    setAudit({
                      rows: report.scorecard.map((row) => ({ domain: row.domain, verdict: row.verdict })),
                      warnings: report.checks
                        .filter((check) => check.verdict === "WARNING" || check.verdict === "FAIL" || check.verdict === "NOT_TESTED")
                        .slice(0, 8)
                        .map((check) => `${check.verdict} · ${check.name}`),
                      assumptions: report.assumptions.map((item) => `${item.id} · ${item.description}`),
                      limitations: report.limitations.map((item) => `${item.id} · ${item.description}`),
                      sensitivity: sens
                        ? `Чувствительность ±10%: сильнее всего ${String(sens.evidence.top)} (${swing.toPrecision(2)}). ±1% температура — ${String(fine?.evidence.influence ?? "нет")}.`
                        : "",
                      calibration: held?.detail ?? "",
                    });
                    setLabNote(report.failed > 0 ? "В карте есть ошибки. Это не ярлык точности." : "Карта собрана. Статус — приближение.");
                  }}
                />
              ) : null}
              <p className="mt-1 text-xs text-muted tabular-nums">
                Сообщество: Шеннон {snap.ecology.shannon.toFixed(2)} · Симпсон {snap.ecology.simpson.toFixed(2)} · ровность{" "}
                {snap.ecology.evenness.toFixed(2)} · виды {snap.ecology.richness}
                {" · "}
                свет {(snap.ecology.trophic.phototroph / 1000).toFixed(1)} · гетеро {(snap.ecology.trophic.heterotroph / 1000).toFixed(1)} ·
                хищн. {(snap.ecology.trophic.predator / 1000).toFixed(1)} · разложение {(snap.ecology.trophic.decomposer / 1000).toFixed(1)} нг
                {snap.ecology.attached > 0 ? ` · на стенке ${snap.ecology.attached}` : ""}
              </p>
              <p className="mt-1 text-xs text-muted tabular-nums">
                Гены: разнообразие {snap.genetics.diversity.toFixed(2)} · гетерозиготность {snap.genetics.heterozygosity.toFixed(2)} · Ne{" "}
                {snap.genetics.effectiveN.toFixed(0)} · сродство к O₂ {snap.genetics.oxygenAffinity.toFixed(2)}
                {snap.genetics.migrations > 0 ? ` · переходы ${snap.genetics.migrations}` : ""}
                {snap.genetics.dormantLines > 0 ? ` · спят ${snap.genetics.dormantLines}` : ""}
                {snap.genetics.extinct > 0 ? ` · исчезло ${snap.genetics.extinct}` : ""}
              </p>
              <p className="mt-1 text-xs text-muted tabular-nums">
                Плёнка {(snap.microbial.attachedBiomass / 1000).toFixed(1)} нг · свободно {(snap.microbial.freeBiomass / 1000).toFixed(1)} нг ·
                EPS {snap.microbial.eps.toFixed(3)} · сигнал {snap.microbial.signal.toFixed(3)}
                {snap.microbial.patches > 0 ? ` · пятен ${snap.microbial.patches}` : ""}
                {snap.microbial.quorum > 0 ? ` · кворум ${snap.microbial.quorum}` : ""}
                {snap.microbial.phages > 0 ? ` · фаги ${snap.microbial.phages}` : ""}
                {snap.microbial.infected > 0 ? ` · заражено ${snap.microbial.infected}` : ""}
                {snap.microbial.dormant > 0 ? ` · спят ${snap.microbial.dormant}` : ""}
              </p>
              <p className="mt-1 text-xs text-muted tabular-nums">
                Капля: {snap.physics.phaseLabel} · край {snap.physics.surfaceC.toFixed(1)}° · вода {snap.physics.bulkC.toFixed(1)}° ·
                угол {snap.physics.contactAngle.toFixed(0)}° · натяжение {snap.physics.tension.toFixed(0)}
                {snap.physics.drying ? " · сушь" : ""}
                {snap.physics.incline > 1 ? ` · наклон ${snap.physics.incline.toFixed(0)}°` : ""}
              </p>
              <div className="mt-2 flex flex-wrap gap-1">
                <span className="mr-1 self-center text-xs text-muted">поле</span>
                {(
                  [
                    ["oxygen", "O₂"],
                    ["co2", "CO₂"],
                    ["ph", "pH"],
                    ["doc", "DOC"],
                    ...(["phosphate", "ammonium", "nitrate", "salt", "glucose", "antibiotic", "copper"] as const).map((v) => [v, substanceByView(v)?.display.menu ?? v] as const),
                    ["nutrient", "N/P"],
                    ["flow", "ток"],
                    ["eps", "EPS"],
                    ["signal", "сигнал"],
                    ["phage", "фаги"],
                    ["temp", "тепло"],
                    ["evap", "пар"],
                    ["tension", "γ"],
                    ["deposit", "край"],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={snap.fieldView === id}
                    onClick={() => {
                      worldRef.current?.setFieldView(snap.fieldView === id ? null : id);
                      sync();
                    }}
                    className={`h-9 rounded-full px-2.5 text-xs ${snap.fieldView === id ? "bg-biolume text-biolume-ink" : "bg-line text-mist"}`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <div className="mt-2 flex flex-wrap gap-1">
                <button
                  type="button"
                  onClick={() => {
                    worldRef.current?.beginDrying();
                    sync();
                  }}
                  className="h-9 rounded-full bg-line px-2.5 text-xs text-mist"
                >
                  Сушь
                </button>
                <button
                  type="button"
                  onClick={() => {
                    worldRef.current?.pourFresh();
                    sync();
                  }}
                  className="h-9 rounded-full bg-line px-2.5 text-xs text-mist"
                >
                  Вода
                </button>
                <button
                  type="button"
                  onClick={() => {
                    worldRef.current?.nudge("airflow");
                    sync();
                  }}
                  className="h-9 rounded-full bg-line px-2.5 text-xs text-mist"
                >
                  Ветер
                </button>
                <button
                  type="button"
                  onClick={() => {
                    worldRef.current?.nudge("tilt");
                    sync();
                  }}
                  className="h-9 rounded-full bg-line px-2.5 text-xs text-mist"
                >
                  Наклон
                </button>
              </div>
              <div className="mt-3 grid grid-cols-3 gap-x-3 gap-y-2">
                <Meter label="Минералы" value={snap.mineralRich} tone="#f0d78a" />
                <Meter label="Органика" value={snap.organic} tone="#7dce6a" />
                <Meter label="Соль" value={snap.salt} tone="#d7f4ff" />
                <Meter label="Муть" value={snap.silt} tone="#c4a46a" />
                <Meter label="Осадок" value={snap.sediment} tone="#a67c52" />
                <Meter label="Занос" value={snap.influx} tone="#7ec8ff" />
                <Meter label="Разлив" value={snap.flood} tone="#6ec4e0" />
              </div>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                <Field
                  label="Открытость"
                  value={wordExposure(snap.exposure)}
                  min={0}
                  max={1}
                  step={0.01}
                  current={snap.exposure}
                  onChange={(v) => {
                    if (worldRef.current) worldRef.current.exposure = v;
                    sync();
                  }}
                />
                <Field
                  label="Свет"
                  value={wordLight(snap.lightPower)}
                  min={0.2}
                  max={1.35}
                  step={0.01}
                  current={snap.lightPower}
                  onChange={(v) => {
                    const world = worldRef.current;
                    if (!world) return;
                    world.lightPower = v;
                    world.holdSky("light");
                    sync();
                  }}
                />
                <Field
                  label="Тепло"
                  value={wordTemp(snap.temp)}
                  min={0.5}
                  max={1.55}
                  step={0.01}
                  current={snap.temp}
                  onChange={(v) => {
                    const world = worldRef.current;
                    if (!world) return;
                    world.temp = v;
                    world.holdSky("temp");
                    sync();
                  }}
                />
                <Field
                  label="Мутации"
                  value={wordMut(snap.mutation)}
                  min={0.35}
                  max={2.3}
                  step={0.01}
                  current={snap.mutation}
                  onChange={(v) => {
                    if (worldRef.current) worldRef.current.mutation = v;
                    sync();
                  }}
                />
                <Field
                  label="Химия"
                  value={wordChem(snap.chemistry)}
                  min={-1}
                  max={1}
                  step={0.01}
                  current={snap.chemistry}
                  onChange={(v) => {
                    const world = worldRef.current;
                    if (!world) return;
                    world.chemistry = v;
                    world.holdSky("chem");
                    sync();
                  }}
                />
                <Field
                  label="Объём"
                  value={wordVol(snap.volume)}
                  min={0.72}
                  max={DROP_RADIUS_MAX}
                  step={0.01}
                  current={snap.volume}
                  onChange={(v) => {
                    const world = worldRef.current;
                    if (!world) return;
                    world.volume = v;
                    world.holdSky("vol");
                    sync();
                  }}
                />
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  type="button"
                  aria-pressed={snap.orbit}
                  onClick={() => {
                    if (worldRef.current) worldRef.current.orbit = !worldRef.current.orbit;
                    sync();
                  }}
                  className={`inline-flex h-11 items-center gap-2 rounded-full px-3 text-sm ${
                    snap.orbit ? "bg-biolume text-biolume-ink" : "bg-line text-mist"
                  }`}
                >
                  <Orbit className="size-4" />
                  Свет по кругу
                </button>
                <button
                  type="button"
                  onClick={() => {
                    worldRef.current?.stir();
                    sync();
                  }}
                  className="inline-flex h-11 items-center gap-2 rounded-full bg-line px-3 text-sm text-mist"
                >
                  <Wind className="size-4" />
                  Встряхнуть
                </button>
                {confirmReset ? (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        worldRef.current?.reset();
                        setConfirmReset(false);
                        sync();
                      }}
                      className="h-11 rounded-full bg-coral px-3 text-sm font-medium text-ink"
                    >
                      Смыть
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmReset(false)}
                      className="h-11 rounded-full bg-line px-3 text-sm text-mist"
                    >
                      Оставить
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmReset(true)}
                    className="inline-flex h-11 items-center gap-2 rounded-full bg-line px-3 text-sm text-mist"
                  >
                    <RotateCcw className="size-4" />
                    Заново
                  </button>
                )}
              </div>
            </div>
          ) : null}

          {tool === "pipette" ? (
            <div className="flex flex-col gap-2">
              <div className="flex gap-2 overflow-x-auto">
                {pipetteSubstances().map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    aria-pressed={pipetteId === item.id}
                    onClick={() => setPipetteId(item.id)}
                    title={`${item.name}, ${item.unit}`}
                    className={`h-11 shrink-0 rounded-full px-3 text-sm ${
                      pipetteId === item.id ? "bg-biolume text-biolume-ink" : "bg-ink-2/80 text-mist"
                    }`}
                  >
                    {item.formula}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-2">
                {(["малая", "средняя", "большая"] as const).map((label, i) => (
                  <button
                    key={label}
                    type="button"
                    aria-pressed={pipetteDose === i}
                    onClick={() => setPipetteDose(i)}
                    className={`h-9 rounded-full px-3 text-xs ${pipetteDose === i ? "bg-biolume text-biolume-ink" : "bg-ink-2/80 text-mist"}`}
                  >
                    {label} · +{PIPETTE_DOSES[i]}
                  </button>
                ))}
              </div>
              <p className="text-xs text-muted">
                {substanceOf(pipetteId)?.name} ({substanceOf(pipetteId)?.formula}). Доза — прибавка к средней по капле концентрации ({substanceOf(pipetteId)?.unit}). Это условная единица, не молярность.
              </p>
            </div>
          ) : null}

          {tool === "seed" ? (
            <div className="flex gap-2 overflow-x-auto">
              {PRESET_LIST.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={preset === item.id}
                  onClick={() => setPreset(item.id)}
                  className={`h-11 shrink-0 rounded-full px-3 text-sm ${
                    preset === item.id ? "bg-biolume text-biolume-ink" : "bg-ink-2/80 text-mist"
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          ) : null}

          <p className={`text-sm text-muted ${show3d && snap?.selected ? "hidden" : ""}`}>
            {cam.follow
              ? snap?.selected
                ? "Камера держит выбранную клетку. Имя рода стоит над ней."
                : "Камера держит подсвеченный род. Нажмите «Следить» ещё раз, чтобы отпустить."
              : tool === "cross" && snap?.mateId
                ? "Первая клетка отмечена розовым. Коснитесь второй — родится гибрид."
                : active.hint}
          </p>
          </div>

          <div className="flex shrink-0 gap-2 overflow-x-auto">
            {TOOLS.map((item) => {
              const Icon = item.icon;
              const on = tool === item.id;
              const danger = item.id === "toxin" && on;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={on}
                  onClick={() => {
                    if (item.id !== "cross") {
                      const world = worldRef.current;
                      if (world) world.mateId = null;
                    }
                    setTool(item.id);
                    sync();
                  }}
                  className={`flex h-14 w-16 shrink-0 flex-col items-center justify-center gap-1 rounded-2xl text-xs ${
                    danger ? "bg-coral text-ink" : on ? "bg-biolume text-biolume-ink" : "bg-ink-2/80 text-mist"
                  }`}
                >
                  <Icon className="size-4" />
                  {item.label}
                </button>
              );
            })}
            <button
              type="button"
              aria-pressed={envOpen}
              onClick={() => setEnvOpen((v) => !v)}
              className={`flex h-14 w-16 shrink-0 flex-col items-center justify-center gap-1 rounded-2xl text-xs ${
                envOpen ? "bg-biolume text-biolume-ink" : "bg-ink-2/80 text-mist"
              }`}
            >
              <SlidersHorizontal className="size-4" />
              Среда
            </button>
            <button
              type="button"
              aria-pressed={genesOpen}
              onClick={() => setGenesOpen((v) => !v)}
              className={`flex h-14 w-16 shrink-0 flex-col items-center justify-center gap-1 rounded-2xl text-xs ${
                genesOpen ? "bg-biolume text-biolume-ink" : "bg-ink-2/80 text-mist"
              }`}
            >
              <Share2 className="size-4" />
              Гены
            </button>
            <button
              type="button"
              aria-pressed={speciesOpen}
              onClick={() => setSpeciesOpen((v) => !v)}
              className={`flex h-14 w-16 shrink-0 flex-col items-center justify-center gap-1 rounded-2xl text-xs ${
                speciesOpen ? "bg-biolume text-biolume-ink" : "bg-ink-2/80 text-mist"
              }`}
            >
              <Dna className="size-4" />
              Виды
            </button>
          </div>
        </div>
      </div>
    </main>
  );
}

function GeneStudy({ hgt }: { hgt: Snapshot["hgt"] }) {
  const rows = [
    {
      title: "Трансформация",
      n: hgt.transform,
      text: "Голая ДНК из погибших. Её берёт клетка в стрессе — голод, яд, жар. Похожий геном встраивается, чужой режется.",
    },
    {
      title: "Конъюгация",
      n: hgt.conjugate,
      text: "Прямой мостик между живыми. Полезный ген уходит и к дальним родственникам — ему не нужна полная похожесть.",
    },
    {
      title: "Трансдукция",
      n: hgt.transduce,
      text: "При разрыве клетки фаг случайно уносит обломок и заражает только похожих.",
    },
    {
      title: "Везикулы",
      n: hgt.vesicle,
      text: "Живая клетка отпочковывает пузырёк с геном. Путь редкий и менее разборчивый.",
    },
    {
      title: "С хозяина",
      n: hgt.parasite,
      text: "Паразит на теле хозяина иногда списывает его ген — перенос при тесном соседстве.",
    },
  ];
  return (
    <div className="rounded-2xl border border-line bg-ink-2/80 p-3 backdrop-blur-md">
      <p className="font-display text-lg leading-tight">Горизонтальный перенос</p>
      <p className="mt-1 text-sm leading-relaxed text-muted">
        Ген идёт не только от родителя к потомку. В воде видны спирали ДНК, шестигранные фаги, пузырьки и ниточки мостиков.
      </p>
      <ul className="mt-2 flex flex-col gap-2">
        {rows.map((row) => (
          <li key={row.title} className="text-sm">
            <div className="flex items-baseline justify-between gap-3">
              <span>{row.title}</span>
              <span className="tabular-nums text-muted">{row.n}</span>
            </div>
            <p className="text-xs leading-relaxed text-muted">{row.text}</p>
          </li>
        ))}
      </ul>
      <p className="mt-2 text-xs leading-relaxed text-muted">
        Сейчас в капле: ДНК {hgt.dna}, фаги {hgt.phage}, везикулы {hgt.vesicles}. Яд поднимает компетентность, жар рвёт
        голую ДНК, ползунок «Мутации» учащает все пути. Выберите клетку и нажмите «Отдать ДНК», чтобы пустить её гены в
        воду.
      </p>
    </div>
  );
}

function Legend({ className, label, value }: { className: string; label: string; value: number }) {
  return (
    <span className="inline-flex items-center gap-1">
      <span className={`size-2 rounded-full ${className}`} />
      <span className="tabular-nums">
        {value}
        <span className="ml-1 hidden md:inline">{label}</span>
      </span>
    </span>
  );
}

function IconButton({
  children,
  label,
  pressed,
  onClick,
  tone = "alert",
}: {
  children: ReactNode;
  label: string;
  pressed?: boolean;
  onClick: () => void;
  tone?: "alert" | "live";
}) {
  const onClass = tone === "live" ? "bg-biolume text-biolume-ink" : "bg-coral text-ink";
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={pressed}
      title={label}
      onClick={onClick}
      className={`flex size-11 items-center justify-center rounded-xl ${
        pressed ? onClass : "bg-ink-2/80 text-mist"
      }`}
    >
      {children}
    </button>
  );
}

function Meter({ label, value, tone }: { label: string; value: number; tone: string }) {
  const pct = Math.round(Math.max(0, Math.min(1, value)) * 100);
  return (
    <div className="min-w-0">
      <div className="flex items-center justify-between gap-2 text-[11px] text-muted">
        <span className="truncate">{label}</span>
        <span className="tabular-nums">{pct}</span>
      </div>
      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-line">
        <div className="h-full rounded-full" style={{ width: `${pct}%`, background: tone }} />
      </div>
    </div>
  );
}

function Field({
  label,
  value,
  min,
  max,
  step,
  current,
  onChange,
}: {
  label: string;
  value: string;
  min: number;
  max: number;
  step: number;
  current: number;
  onChange: (v: number) => void;
}) {
  return (
    <label className="block text-sm">
      <span className="flex items-center justify-between gap-3">
        <span>{label}</span>
        <span className="text-muted">{value}</span>
      </span>
      <input
        className="kaplya-range mt-2"
        type="range"
        min={min}
        max={max}
        step={step}
        value={current}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </label>
  );
}

function Inspector({
  selected,
  onFeed,
  onSplit,
  onMutate,
  onCross,
  onShed,
  onRemove,
  onClose,
  onKin,
}: {
  selected: NonNullable<Snapshot["selected"]>;
  onFeed: () => void;
  onSplit: () => void;
  onMutate: () => void;
  onCross: () => void;
  onShed: () => void;
  onRemove: () => void;
  onClose: () => void;
  onKin: () => void;
}) {
  return (
    <section className="rounded-2xl border border-line bg-ink-2/80 p-3 backdrop-blur-md">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="size-3 shrink-0 rounded-full" style={{ background: `hsl(${selected.hue} 70% 58%)` }} />
            <h2 className="truncate font-display text-xl leading-tight">{selected.name}</h2>
          </div>
          <p className="mt-1 text-sm text-muted">
            {ROLE_LABEL[selected.role]} · поколение {selected.generation} · потомков {selected.children}
            {selected.favored ? " · в отборе" : ""}
            {selected.dormant ? " · циста" : ""}
          </p>
          <p className="mt-1 text-xs text-muted">
            {selected.ancestry === "основатель" ? "Основатель рода" : `От ${selected.ancestry}`}
          </p>
          {selected.behaviors.length > 0 ? (
            <p className="mt-1 text-xs text-muted">{selected.behaviors.join(" · ")}</p>
          ) : null}
          <p className="mt-1 text-xs text-mist">{selected.physiology.strategy}. {selected.physiology.pathway}.</p>
          <p className="mt-1 text-xs text-muted">{selected.physiology.limits}</p>
          <p className="mt-1 text-xs text-muted">{selected.physiology.reserves}</p>
          <p className="mt-1 text-xs text-muted">{selected.physiology.damage}</p>
          <p className="mt-1 text-xs text-muted">{selected.physiology.memory}</p>
          <p className="mt-1 text-xs text-muted">{selected.physiology.spread}</p>
        </div>
        <button type="button" onClick={onClose} className="h-11 rounded-full px-3 text-sm text-muted" aria-label="Закрыть">
          Закрыть
        </button>
      </div>
      <div className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2">
        <Bar label="Энергия" value={selected.energy / 90} />
        <Bar label="Минералы" value={selected.minerals} />
        {selected.traits.map((trait) => (
          <Bar key={trait.key} label={trait.label} value={trait.value} />
        ))}
      </div>
      <div className="mt-3 flex gap-2 overflow-x-auto">
        <button type="button" onClick={onFeed} className="h-11 shrink-0 rounded-full bg-biolume px-3 text-sm font-medium text-biolume-ink">
          Накормить
        </button>
        <button type="button" onClick={onSplit} className="h-11 shrink-0 rounded-full bg-line px-3 text-sm text-mist">
          Разделить
        </button>
        <button type="button" onClick={onMutate} className="h-11 shrink-0 rounded-full bg-line px-3 text-sm text-mist">
          Мутировать
        </button>
        <button
          type="button"
          onClick={onCross}
          disabled={selected.dormant}
          className="h-11 shrink-0 rounded-full bg-line px-3 text-sm text-mist disabled:opacity-40"
        >
          Скрестить
        </button>
        <button type="button" onClick={onShed} className="h-11 shrink-0 rounded-full bg-line px-3 text-sm text-mist">
          Отдать ДНК
        </button>
        <button type="button" onClick={onKin} className="h-11 shrink-0 rounded-full bg-line px-3 text-sm text-mist">
          Род
        </button>
        <button type="button" onClick={onRemove} className="h-11 shrink-0 rounded-full bg-line px-3 text-sm text-coral">
          Убрать
        </button>
      </div>
    </section>
  );
}

function Bar({ label, value }: { label: string; value: number }) {
  const width = `${Math.round(Math.max(0, Math.min(1, value)) * 100)}%`;
  return (
    <div>
      <div className="flex justify-between text-xs text-muted">
        <span>{label}</span>
      </div>
      <div className="mt-1 h-1.5 rounded-full bg-line">
        <div className="h-full rounded-full bg-biolume" style={{ width }} />
      </div>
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
