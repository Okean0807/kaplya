import { lazy, Suspense, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Volume2, VolumeX, X } from "lucide-react";
import { PRESETS, ROLE_LABEL, SPEEDS, World, type Genome, type Snapshot } from "@/sim/world";
import type { DropletGeometry } from "@/sim/physics/droplet";
import type { SubstrateId } from "@/sim/physics/surface";
import { type AuditCard } from "@/components/lab-panel";
import { dashboard, ExperimentRunner, parameterSweep, toCSV, toJSON } from "@/sim/lab/runner";
import { presetById } from "@/sim/lab/presets";
import { runAudit } from "@/sim/validate/audit";
import {
  bindCanvas,
  clientToWorld,
  focusOnWorld,
  getCamera,
  panByScreen,
  panByScreenSmooth,
  resetCamera,
  setCursorPreview2D,
  setFollowEnabled,
  setMicroscope2D,
  setReticle2D,
  zoomAt,
  zoomCenter,
  type Insets,
} from "@/sim/render";
import {
  loadQualityChoice,
  loadViewMode,
  saveQualityChoice,
  saveViewMode,
  webgl2Available,
} from "@/view3d/support";
import type { MicroscopeMode } from "@/view3d/microscope";
import type { View3D, View3DState } from "@/view3d/scene";
import { Sheet3D } from "@/components/sheet3d";
import { PIPETTE_DOSES, type SubstanceId } from "@/sim/chemistry/substances";
import { UM_PER_WORLD } from "@/sim/physics/units";
import { MICROSCOPE_ZOOM_2D, panDeltaFromKeys } from "@/ui/camera-math";
import { radiusScaleForVolumeUl } from "@/ui/droplet-presets";
import {
  applyEnvironmentProfile,
  applySubstrate,
  detectPondSubmode,
  environmentProfileOf,
  isVolumeHeld,
  setVolumeHold,
  type EnvironmentProfileId,
  type PondSubmode,
} from "@/ui/environment-profiles";
import {
  eventFeedEqual,
  readWorldEventFeed,
  type EventCategory,
  type EventFeedItem,
  type EventFeedMode,
} from "@/ui/events";
import { readCellDetails, type CellDetails } from "@/ui/inspect";
import {
  UI_INTERACTION_MIN_MS,
  UI_POLL_MS,
  cameraHudEqual,
  createThrottleGate,
  type ThrottleGate,
} from "@/ui/throttle";
import {
  buildCursorPreview2D,
  pipetteDispersionRadiusWorld,
  resolveEscapeAction,
  type PipetteDeliveryMode,
} from "@/ui/tool-preview";
import {
  applyCocktail,
  applyReagent,
  clampDose,
  deliveriesOf,
  doseChips,
  formatDose,
  reagentById,
  reagentTone,
  type Cocktail,
} from "@/ui/reagents";
import { ReagentRack, type RackChoice } from "@/components/drawers/reagent-rack";
import { RecordsPanel } from "@/components/drawers/records-panel";
import { BookmarksPanel } from "@/components/hud/bookmarks-panel";
import { LensBar } from "@/components/hud/lens-bar";
import { useLivingDrop } from "@/components/use-living-drop";
import { DropletSizePanel } from "@/components/drawers/droplet-size-panel";
import { EnvironmentDrawer } from "@/components/drawers/environment-drawer";
import { CameraHud } from "@/components/hud/camera-hud";
import { EventFeedDrawer } from "@/components/hud/event-feed";
import { ScenarioBanner, ScenarioPanel } from "@/components/hud/scenario-panel";
import { ImportConfirmModal, SharePanel } from "@/components/hud/share-panel";
import { SettingsPanel } from "@/components/hud/settings-panel";
import { ScienceContext } from "@/components/science-context";
import { loadScience, saveScience } from "@/ui/plain-language";
import { ShortcutsModal } from "@/components/hud/shortcuts-modal";
import { TourOverlay } from "@/components/hud/tour-overlay";
import { buildExperimentCardData } from "@/ui/experiment-card";
import {
  scenarioOf,
  scenarioProgressEqual,
  startScenario,
  tickScenario,
  type ScenarioProgress,
  type ScenarioRun,
} from "@/ui/scenarios";
import {
  buildSharePayload,
  encodeShareCode,
  extractShareCodeFromSearch,
  parseShareCode,
  SHARE_QUERY_PARAM,
  type SharePayload,
} from "@/ui/share-config";
import { saveTourRecord, shouldAutoStartTour } from "@/ui/tour";
import { ToolDock } from "@/components/hud/tool-dock";
import { TopHud } from "@/components/hud/top-hud";
import { CellInspector } from "@/components/microscope/cell-inspector";
import { MicroscopeOverlay } from "@/components/microscope/microscope-overlay";
import { PRESET_LIST, type DrawerId, type EnvTab, type Tool } from "@/components/hud/types";

const View3DBar = lazy(() => import("@/components/view3d-bar"));
const Bench3D = lazy(() => import("@/components/bench3d"));
const CellLabDialog = lazy(() => import("@/components/cell-lab/cell-lab-dialog"));

function clearExpQueryParam() {
  if (typeof window === "undefined") return;
  const url = new URL(window.location.href);
  if (!url.searchParams.has(SHARE_QUERY_PARAM)) return;
  url.searchParams.delete(SHARE_QUERY_PARAM);
  const nextUrl = `${url.pathname}${url.search}${url.hash}`;
  window.history.replaceState(null, "", nextUrl);
}

/** `?bench=1` shows the benchmark page instead of the app, so the user's save is never read or written. */
export function DropletApp() {
  const [bench] = useState(
    () =>
      typeof window !== "undefined" &&
      new URLSearchParams(window.location.search).get("bench") === "1",
  );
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
  const panDrag = useRef<{ x: number; y: number; fromSpace: boolean } | null>(null);
  const spaceHeldRef = useRef(false);
  const spaceDraggedRef = useRef(false);
  const keysRef = useRef({ up: false, down: false, left: false, right: false });
  const panRafRef = useRef(0);
  const host3dRef = useRef<HTMLDivElement>(null);
  const view3dRef = useRef<View3D | null>(null);
  const stop2dRef = useRef<(() => void) | null>(null);
  const disposedRef = useRef(false);
  const applyRef = useRef<(p: { x: number; y: number }, fromMove: boolean) => void>(() => {});

  const [snap, setSnap] = useState<Snapshot | null>(null);
  const [cellDetails, setCellDetails] = useState<CellDetails | null>(null);
  const [dropletGeom, setDropletGeom] = useState<DropletGeometry | null>(null);
  const [eventMode, setEventMode] = useState<EventFeedMode>("chronicle");
  const [eventCategory, setEventCategory] = useState<EventCategory>("all");
  const [eventFeed, setEventFeed] = useState<EventFeedItem[]>([]);
  const eventFilterRef = useRef<{ mode: EventFeedMode; category: EventCategory }>({
    mode: "chronicle",
    category: "all",
  });

  const [tool, setTool] = useState<Tool>("watch");
  const [preset, setPreset] = useState("algae");
  const [pipetteId, setPipetteId] = useState<SubstanceId>("phosphate");
  const [pipetteDose, setPipetteDose] = useState(1);
  const [pipetteMode, setPipetteMode] = useState<PipetteDeliveryMode>("spread");
  const [rack, setRack] = useState<RackChoice | null>(null);
  const [rackNote, setRackNote] = useState("");
  const [lensOpen, setLensOpen] = useState(false);
  const [hint, setHint] = useState(true);
  const [news, setNews] = useState(false);
  const [activeDrawer, setActiveDrawer] = useState<DrawerId>(null);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [tourOpen, setTourOpen] = useState(false);
  const [science, setScience] = useState(false);
  const [envTab, setEnvTab] = useState<EnvTab>("medium");
  const [cam, setCam] = useState({ zoom: 1, follow: false, umPerPixel: 0 });
  const [view, setView] = useState<"2d" | "3d">("2d");
  const [show3d, setShow3d] = useState(false);
  const [glOk, setGlOk] = useState(true);
  const [v3, setV3] = useState<View3DState | null>(null);
  const [qualityChoice, setQualityChoice] = useState("auto");
  const [layer, setLayer] = useState(2);
  const [topOpen, setTopOpen] = useState(true);
  const [barOpen, setBarOpen] = useState(false);
  const [microscopeOn, setMicroscopeOn] = useState(false);
  const [opticalMode, setOpticalMode] = useState<MicroscopeMode>("bright");
  const [reticleOn, setReticleOn] = useState(true);
  const [volumeHeld, setVolumeHeld] = useState(false);
  const [pondSubmode, setPondSubmode] = useState<PondSubmode>("open");
  const [activeProfileId, setActiveProfileId] = useState<EnvironmentProfileId | null>(null);
  const [scenarioRun, setScenarioRun] = useState<ScenarioRun | null>(null);
  const [scenarioProgress, setScenarioProgress] = useState<ScenarioProgress | null>(null);
  const [worldSeed, setWorldSeed] = useState(1);
  const [includeShareSeed, setIncludeShareSeed] = useState(false);
  const [shareSeedInput, setShareSeedInput] = useState(1);
  const [pendingImport, setPendingImport] = useState<{
    payload: SharePayload;
    warnings: string[];
    fromUrl: boolean;
  } | null>(null);
  const [importNotice, setImportNotice] = useState<string | null>(null);

  const microscopeRef = useRef(false);
  const opticalModeRef = useRef<MicroscopeMode>("bright");
  const reticleRef = useRef(true);
  const toggleMicroscopeRef = useRef<() => void>(() => {});
  const pipetteIdRef = useRef<SubstanceId>("phosphate");
  const pipetteDoseRef = useRef(1);
  const pipetteModeRef = useRef<PipetteDeliveryMode>("spread");
  const rackRef = useRef<RackChoice | null>(null);
  const presetIdRef = useRef("algae");
  const activeDrawerRef = useRef<DrawerId>(null);
  const shortcutsOpenRef = useRef(false);
  const tourOpenRef = useRef(false);
  const pendingImportRef = useRef<{
    payload: SharePayload;
    warnings: string[];
    fromUrl: boolean;
  } | null>(null);
  const scenarioRunRef = useRef<ScenarioRun | null>(null);
  const scenarioProgressRef = useRef<ScenarioProgress | null>(null);
  const show3dRef = useRef(false);
  const lastHoverWorldRef = useRef<{ x: number; y: number } | null>(null);
  const refreshCursorPreviewRef = useRef<() => void>(() => {});
  const escapeRef = useRef<() => void>(() => {});
  const [labCell, setLabCell] = useState<CellDetails | null>(null);
  const uiGateRef = useRef<ThrottleGate | null>(null);
  const camGateRef = useRef<ThrottleGate | null>(null);
  const labBusy = () => runnerRef.current.tookPond || stashRef.current != null;
  const living = useLivingDrop({
    worldRef,
    isBusy: labBusy,
    profileId: activeProfileId,
    recordsOpen: activeDrawer === "records",
  });
  const livingTick = living.tick;

  toolRef.current = tool;
  presetRef.current = PRESET_LIST.find((p) => p.id === preset)?.gene ?? PRESETS.algae;
  eventFilterRef.current = { mode: eventMode, category: eventCategory };
  microscopeRef.current = microscopeOn;
  opticalModeRef.current = opticalMode;
  reticleRef.current = reticleOn;
  pipetteIdRef.current = pipetteId;
  pipetteDoseRef.current = pipetteDose;
  pipetteModeRef.current = pipetteMode;
  rackRef.current = rack;
  presetIdRef.current = preset;
  activeDrawerRef.current = activeDrawer;
  shortcutsOpenRef.current = shortcutsOpen;
  tourOpenRef.current = tourOpen;
  pendingImportRef.current = pendingImport;
  scenarioRunRef.current = scenarioRun;
  scenarioProgressRef.current = scenarioProgress;
  show3dRef.current = show3d;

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
  }, [
    hint,
    news,
    activeDrawer,
    shortcutsOpen,
    envTab,
    tool,
    pipetteMode,
    rack?.id,
    rackNote,
    snap?.selected?.id,
    view,
    snap?.fieldView,
    topOpen,
    barOpen,
    show3d,
    microscopeOn,
    v3?.recording,
    eventMode,
    eventCategory,
    activeProfileId,
    pondSubmode,
    volumeHeld,
    Boolean(scenarioRun),
    Boolean(importNotice),
  ]);

  // 30-second tour: once per TOUR_VERSION, only after first-run hint, news and import dialog are closed.
  useEffect(() => {
    if (hint || news || pendingImport != null) return;
    if (shouldAutoStartTour(window.localStorage, true)) setTourOpen(true);
  }, [hint, news, pendingImport]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    disposedRef.current = false;
    const world = new World();
    world.restore();
    worldRef.current = world;
    const uiGate = (uiGateRef.current ??= createThrottleGate(UI_INTERACTION_MIN_MS));
    const camGate = (camGateRef.current ??= createThrottleGate(UI_INTERACTION_MIN_MS));
    const syncWorldLocal = (force = true) => {
      if (!uiGate.shouldRun(performance.now(), force)) return;
      setSnap(world.snapshot());
      setCellDetails(readCellDetails(world, world.selectedId));
      setDropletGeom(world.droplet);
      setVolumeHeld(isVolumeHeld(world));
      setPondSubmode(detectPondSubmode(world));
      const nextFeed = readWorldEventFeed(world, eventFilterRef.current);
      setEventFeed((prev) => (eventFeedEqual(prev, nextFeed) ? prev : nextFeed));
    };

    const gl = webgl2Available();
    setGlOk(gl);
    setQualityChoice(loadQualityChoice());
    setScience(loadScience(window.localStorage));
    if (gl && loadViewMode() === "3d") setView("3d");
    if (window.innerWidth < 640) setTopOpen(false);
    if (localStorage.getItem("kaplya-hint") === "1") setHint(false);
    if (
      localStorage.getItem("kaplya-hint") === "1" &&
      localStorage.getItem("kaplya-news") !== "1"
    ) {
      setNews(true);
    }
    const expCode = extractShareCodeFromSearch(window.location.search);
    if (expCode) {
      const res = parseShareCode(expCode);
      if (res.ok) {
        setPendingImport({ payload: res.payload, warnings: res.warnings, fromUrl: true });
      } else {
        setImportNotice(res.message);
        clearExpQueryParam();
      }
    }

    const runner = runnerRef.current;
    stop2dRef.current = bindCanvas(canvas, world, () => insetsRef.current);
    const readCam = (force = false) => {
      if (!camGate.shouldRun(performance.now(), force)) return;
      const next = getCamera();
      const nextHud = {
        zoom: next.zoom,
        follow: next.follow,
        umPerPixel: next.umPerPixel,
      };
      setCam((prev) => (cameraHudEqual(prev, nextHud) ? prev : nextHud));
    };
    syncWorldLocal(true);
    readCam(true);

    const poll = window.setInterval(() => {
      if (runner.status === "running") runner.advance(world, runner.stepsPerFrame);
      if (scenarioRunRef.current && !world.paused) {
        const activeRun = scenarioRunRef.current;
        const sc = scenarioOf(activeRun.scenarioId);
        if (sc) {
          const ticked = tickScenario(world, sc, activeRun);
          if (
            ticked.run !== activeRun ||
            !scenarioProgressEqual(scenarioProgressRef.current, ticked.progress)
          ) {
            scenarioRunRef.current = ticked.run;
            scenarioProgressRef.current = ticked.progress;
            setScenarioRun(ticked.run);
            setScenarioProgress(ticked.progress);
          }
        }
      }
      syncWorldLocal(true);
      livingTick.current();
      readCam(true);
      const v = view3dRef.current;
      if (v) {
        const st = v.state();
        const key = (x: View3DState) =>
          JSON.stringify({
            ...x,
            fps: Math.round(x.fps),
            distance: 0,
            magnification: Math.round(x.magnification * 20),
            umPerPixel: Math.round(x.umPerPixel * 100),
            drawCalls: 0,
            triangles: 0,
            nearCells: 0,
            flagella: 0,
            tracers: 0,
            recordSeconds: Math.round(x.recordSeconds),
          });
        setV3((prev) => (prev && key(prev) === key(st) ? prev : st));
      }
    }, UI_POLL_MS);

    const save = window.setInterval(() => {
      if (stashRef.current) return;
      world.persist();
    }, 4000);

    let lastPanTime = 0;
    const stepKeyPan = (now: number) => {
      const k = keysRef.current;
      if (!k.up && !k.down && !k.left && !k.right) {
        panRafRef.current = 0;
        lastPanTime = 0;
        return;
      }
      const dt = lastPanTime ? Math.min(0.05, Math.max(0.001, (now - lastPanTime) / 1000)) : 1 / 60;
      lastPanTime = now;
      const { dx, dy } = panDeltaFromKeys(k, dt);
      if (dx !== 0 || dy !== 0) {
        if (view3dRef.current) {
          view3dRef.current.panByScreen(dx, dy);
        } else {
          panByScreenSmooth(canvas, dx, dy);
          readCam(false);
        }
      }
      panRafRef.current = requestAnimationFrame(stepKeyPan);
    };

    const startKeyPanLoop = () => {
      if (panRafRef.current === 0) {
        lastPanTime = 0;
        panRafRef.current = requestAnimationFrame(stepKeyPan);
      }
    };

    const isEditable = (target: EventTarget | null) =>
      target instanceof HTMLInputElement ||
      target instanceof HTMLSelectElement ||
      target instanceof HTMLTextAreaElement ||
      (target instanceof HTMLElement && target.isContentEditable);

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (e.target instanceof HTMLElement && isEditable(e.target)) e.target.blur();
        e.preventDefault();
        escapeRef.current();
        return;
      }
      if (isEditable(e.target) || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === "?" || (e.shiftKey && e.code === "Slash")) {
        e.preventDefault();
        setShortcutsOpen((prev) => !prev);
        return;
      }
      if (e.key === "Shift") {
        view3dRef.current?.setPanModifier({ shift: true });
        return;
      }
      if (e.code === "Space") {
        e.preventDefault();
        if (e.repeat) return;
        spaceHeldRef.current = true;
        spaceDraggedRef.current = false;
        view3dRef.current?.setPanModifier({ space: true });
        return;
      }
      if (e.code === "ArrowUp" || e.code === "KeyW") {
        e.preventDefault();
        keysRef.current.up = true;
        startKeyPanLoop();
        return;
      }
      if (e.code === "ArrowDown" || e.code === "KeyS") {
        e.preventDefault();
        keysRef.current.down = true;
        startKeyPanLoop();
        return;
      }
      if (e.code === "ArrowLeft" || e.code === "KeyA") {
        e.preventDefault();
        keysRef.current.left = true;
        startKeyPanLoop();
        return;
      }
      if (e.code === "ArrowRight" || e.code === "KeyD") {
        e.preventDefault();
        keysRef.current.right = true;
        startKeyPanLoop();
        return;
      }
      let handled = true;
      if (e.key >= "1" && e.key <= "6") {
        const speed = SPEEDS[Number(e.key) - 1];
        if (speed) world.setSpeed(speed);
      } else if ((e.key === "+" || e.key === "=") && canvas) {
        e.preventDefault();
        if (view3dRef.current) {
          view3dRef.current.zoomBy(1.18);
          setV3(view3dRef.current.state());
        } else zoomCenter(canvas, 1.18, insetsRef.current);
      } else if ((e.key === "-" || e.key === "_") && canvas) {
        e.preventDefault();
        if (view3dRef.current) {
          view3dRef.current.zoomBy(1 / 1.18);
          setV3(view3dRef.current.state());
        } else zoomCenter(canvas, 1 / 1.18, insetsRef.current);
      } else if (e.key === "0") {
        if (view3dRef.current) {
          view3dRef.current.home();
          setV3(view3dRef.current.state());
        } else resetCamera();
      } else if (
        e.code === "KeyM" ||
        e.key === "m" ||
        e.key === "M" ||
        e.key === "ь" ||
        e.key === "Ь"
      ) {
        e.preventDefault();
        toggleMicroscopeRef.current();
        return;
      } else if (
        (e.code === "KeyF" || e.key === "f") &&
        (world.selectedId != null || world.highlightLineage != null)
      ) {
        if (view3dRef.current) {
          view3dRef.current.setFollow(!view3dRef.current.state().follow);
          setV3(view3dRef.current.state());
        } else setFollowEnabled(!getCamera().follow);
      } else {
        handled = false;
      }
      if (!handled) return;
      syncWorldLocal(true);
      readCam(true);
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === "Shift") {
        view3dRef.current?.setPanModifier({ shift: false });
        return;
      }
      if (e.code === "Space") {
        if (!spaceHeldRef.current) return;
        e.preventDefault();
        const usedPan = spaceDraggedRef.current;
        spaceHeldRef.current = false;
        spaceDraggedRef.current = false;
        view3dRef.current?.setPanModifier({ space: false });
        if (!usedPan && !isEditable(e.target)) {
          world.togglePause();
          syncWorldLocal(true);
        }
        return;
      }
      if (e.code === "ArrowUp" || e.code === "KeyW") keysRef.current.up = false;
      else if (e.code === "ArrowDown" || e.code === "KeyS") keysRef.current.down = false;
      else if (e.code === "ArrowLeft" || e.code === "KeyA") keysRef.current.left = false;
      else if (e.code === "ArrowRight" || e.code === "KeyD") keysRef.current.right = false;
    };

    const onBlur = () => {
      spaceHeldRef.current = false;
      spaceDraggedRef.current = false;
      keysRef.current = { up: false, down: false, left: false, right: false };
      view3dRef.current?.setPanModifier({ space: false, shift: false });
    };

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const dy =
        e.deltaMode === 1
          ? e.deltaY * 16
          : e.deltaMode === 2
            ? e.deltaY * canvas.clientHeight
            : e.deltaY;
      zoomAt(canvas, e.clientX, e.clientY, Math.exp(-dy * 0.00115), insetsRef.current);
      readCam(false);
    };

    canvas.addEventListener("wheel", onWheel, { passive: false });
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onBlur);
    return () => {
      disposedRef.current = true;
      stop2dRef.current?.();
      stop2dRef.current = null;
      if (panRafRef.current) cancelAnimationFrame(panRafRef.current);
      window.clearInterval(poll);
      window.clearInterval(save);
      world.persist();
      canvas.removeEventListener("wheel", onWheel);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
    };
  }, [livingTick]);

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
          onDoubleClickCell: (p) => {
            world.selectAt(p.x, p.y);
            uiGateRef.current?.mark(performance.now());
            setSnap(world.snapshot());
            setCellDetails(readCellDetails(world, world.selectedId));
            setDropletGeom(world.droplet);
            const nextFeed = readWorldEventFeed(world, eventFilterRef.current);
            setEventFeed((prev) => (eventFeedEqual(prev, nextFeed) ? prev : nextFeed));
          },
          getDosePreview: () => {
            if (toolRef.current !== "pipette") return null;
            const load = pipetteLoad();
            const spread = pipetteDispersionRadiusWorld(world.geometry.footprintRadiusWorld);
            return {
              mode: load.mode,
              tone: load.tone,
              radiusUm: spread * UM_PER_WORLD * (load.reagent?.cells ? 1.5 : 1),
            };
          },
          getInsets: () => insetsRef.current,
          quality: loadQualityChoice() as "auto" | "low" | "medium" | "high",
        });
        mounted.setMicroscope(microscopeRef.current ? opticalModeRef.current : "sky");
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
        if (!disposedRef.current) {
          stop2dRef.current = bindCanvas(canvas, world, () => insetsRef.current);
        }
      }
    };
  }, [view]);

  /** What the pipette holds now: a reagent from the rack or a substance of the simple panel. */
  function pipetteLoad() {
    const choice = rackRef.current;
    const item = choice ? reagentById(choice.id) : undefined;
    const wanted = pipetteModeRef.current;
    if (!choice || !item) {
      const plain = reagentById(pipetteIdRef.current);
      return { item: undefined, mode: wanted, dose: 0, reagent: null, tone: plain ? reagentTone(plain) : "#8ce0ff" };
    }
    const mode = deliveriesOf(item).includes(wanted) ? wanted : "spread";
    const dose = clampDose(item, mode, choice.dose);
    const tone = reagentTone(item);
    const reagent = {
      label: item.label,
      dose: formatDose(item, dose),
      tone,
      cells: item.kind.type !== "substance",
    };
    return { item, mode, dose, reagent, tone };
  }

  function chooseReagent(next: RackChoice) {
    setRack(next);
    setRackNote("");
    if (toolRef.current !== "pipette") setTool("pipette");
  }

  function dispenseReagent(next: RackChoice, at?: { x: number; y: number }) {
    const world = worldRef.current;
    const item = reagentById(next.id);
    if (!world || !item) return;
    const wanted = pipetteModeRef.current;
    const mode = deliveriesOf(item).includes(wanted) ? wanted : "spread";
    const got = applyReagent(world, item, next.dose, mode, {
      x: at?.x ?? 0,
      y: at?.y ?? 0,
      zUm: view === "3d" ? world.geometry.heightUm * 0.8 : undefined,
    });
    setRackNote(
      got > 0
        ? `Внесено: ${item.label}, ${formatDose(item, got)}`
        : item.kind.type === "phage"
          ? "Фагам некого заражать: рядом нет живых клеток."
          : item.kind.type === "cells"
            ? "Клетки не поместились: капля полна или точка вне воды."
            : "Точка вне капли: ничего не внесено.",
    );
    sync();
  }

  function pourCocktail(cocktail: Cocktail) {
    const world = worldRef.current;
    if (!world) return;
    const parts = applyCocktail(world, cocktail);
    setRackNote(parts.length > 0 ? `${cocktail.label}: ${parts.join(", ")}` : `${cocktail.label}: капля ничего не приняла.`);
    sync();
  }

  function showCell(cellId: number) {
    const world = worldRef.current;
    const cell = world?.find(cellId);
    if (!world || !cell || cell.dead) return;
    world.selectedId = cellId;
    setActiveDrawer(null);
    setMicroscopeActive(true);
    sync();
  }

  function restoreBookmark(id: number) {
    const back = living.restore(id);
    if (!back) return;
    handleStopScenario();
    setActiveProfileId(back.profileId as EnvironmentProfileId | null);
    sync();
  }

  function chooseView(next: "2d" | "3d") {
    if (next === "3d" && !glOk) return;
    saveViewMode(next);
    setView(next);
  }

  function syncCam(force = true) {
    const camGate = (camGateRef.current ??= createThrottleGate(UI_INTERACTION_MIN_MS));
    if (!camGate.shouldRun(performance.now(), force)) return;
    const next = getCamera();
    const nextHud = { zoom: next.zoom, follow: next.follow, umPerPixel: next.umPerPixel };
    setCam((prev) => (cameraHudEqual(prev, nextHud) ? prev : nextHud));
  }

  function applyFollow(on: boolean) {
    if (view3dRef.current) {
      view3dRef.current.setFollow(on);
      setV3(view3dRef.current.state());
      return;
    }
    setFollowEnabled(on);
    syncCam();
  }

  function applyOptical(nextOn: boolean, nextMode: MicroscopeMode, nextReticle: boolean) {
    const activeMode: MicroscopeMode = nextOn ? nextMode : "sky";
    setMicroscope2D(activeMode);
    setReticle2D(nextOn && nextReticle);
    if (view3dRef.current) {
      view3dRef.current.setMicroscope(activeMode);
      setV3(view3dRef.current.state());
    }
  }

  function focusMicroscopeTarget() {
    const world = worldRef.current;
    if (!world) return;
    if (view3dRef.current) {
      if (world.selectedId != null) {
        view3dRef.current.focusSelected(true);
      } else if (view3dRef.current.state().distance > 5) {
        view3dRef.current.zoomBy(2.2);
      }
      setV3(view3dRef.current.state());
      return;
    }
    const cell = world.selectedId != null ? world.find(world.selectedId) : null;
    if (cell && !cell.dead) {
      focusOnWorld(cell.x, cell.y, Math.max(getCamera().targetZoom, MICROSCOPE_ZOOM_2D), true);
      syncCam();
      return;
    }
    const canvas = canvasRef.current;
    if (canvas && getCamera().targetZoom < MICROSCOPE_ZOOM_2D * 0.5) {
      zoomCenter(canvas, 2.5, insetsRef.current);
      syncCam();
    }
  }

  function setMicroscopeActive(nextOn: boolean) {
    setMicroscopeOn(nextOn);
    microscopeRef.current = nextOn;
    applyOptical(nextOn, opticalModeRef.current, reticleRef.current);
    if (nextOn) focusMicroscopeTarget();
  }

  toggleMicroscopeRef.current = () => {
    setMicroscopeActive(!microscopeRef.current);
  };

  refreshCursorPreviewRef.current = () => {
    const world = worldRef.current;
    const hover = lastHoverWorldRef.current;
    if (!world || !hover || show3dRef.current) {
      setCursorPreview2D(null);
      return;
    }
    const activePreset = PRESET_LIST.find((item) => item.id === presetIdRef.current);
    const load = pipetteLoad();
    const mateOrg = world.mateId != null ? world.find(world.mateId) : null;
    const mateName = mateOrg ? world.lineages.get(mateOrg.lineage)?.name : undefined;
    setCursorPreview2D(
      buildCursorPreview2D({
        tool: toolRef.current,
        x: hover.x,
        y: hover.y,
        footprintRadiusWorld: world.geometry.footprintRadiusWorld,
        membraneRadius0: world.membraneRadius(0),
        pipetteId: pipetteIdRef.current,
        pipetteDoseIndex: pipetteDoseRef.current,
        pipetteMode: load.mode,
        reagent: load.reagent,
        presetLabel: activePreset?.label ?? "Штамм",
        presetGene: activePreset?.gene ?? PRESETS.algae,
        mate: mateOrg && !mateOrg.dead ? { x: mateOrg.x, y: mateOrg.y, name: mateName } : null,
      }),
    );
  };

  useEffect(() => {
    refreshCursorPreviewRef.current();
  }, [tool, pipetteId, pipetteDose, pipetteMode, rack, preset, snap?.mateId, show3d]);

  escapeRef.current = () => {
    if (pendingImportRef.current) {
      if (pendingImportRef.current.fromUrl) clearExpQueryParam();
      setPendingImport(null);
      return;
    }
    if (tourOpenRef.current) {
      saveTourRecord(window.localStorage, "skipped");
      setTourOpen(false);
      return;
    }
    const world = worldRef.current;
    const action = resolveEscapeAction({
      shortcutsOpen: shortcutsOpenRef.current,
      activeDrawer: activeDrawerRef.current,
      microscopeOn: microscopeRef.current,
      tool: toolRef.current,
      hasMate: world?.mateId != null,
      hasSelection: world?.selectedId != null,
    });
    if (action === "close-shortcuts") {
      setShortcutsOpen(false);
    } else if (action === "close-drawer") {
      setActiveDrawer(null);
    } else if (action === "exit-microscope") {
      setMicroscopeActive(false);
    } else if (action === "reset-tool") {
      if (world) world.mateId = null;
      setTool("watch");
      toolRef.current = "watch";
      setCursorPreview2D(null);
      sync();
    } else if (action === "clear-selection" && world) {
      world.selectedId = null;
      world.mateId = null;
      sync();
    }
  };

  function sync(force = true) {
    const world = worldRef.current;
    if (!world) return;
    const uiGate = (uiGateRef.current ??= createThrottleGate(UI_INTERACTION_MIN_MS));
    if (!uiGate.shouldRun(performance.now(), force)) return;
    setSnap(world.snapshot());
    setCellDetails(readCellDetails(world, world.selectedId));
    setDropletGeom(world.droplet);
    setVolumeHeld(isVolumeHeld(world));
    setPondSubmode(detectPondSubmode(world));
    const nextFeed = readWorldEventFeed(world, eventFilterRef.current);
    setEventFeed((prev) => (eventFeedEqual(prev, nextFeed) ? prev : nextFeed));
    refreshCursorPreviewRef.current();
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
    else if (current === "pipette" && rackRef.current) {
      dispenseReagent(rackRef.current, p);
      return;
    } else if (current === "pipette") {
      // 3D taps land on the free surface or the substrate: the tip reaches the upper part of the drop there
      const dose = PIPETTE_DOSES[pipetteDoseRef.current] ?? PIPETTE_DOSES[1] ?? 0.08;
      const amount = dose * world.geometry.volumeUl;
      if (pipetteModeRef.current === "uniform") {
        if (world.contains(p.x, p.y, 0)) {
          world.addSubstanceUniform(pipetteIdRef.current, amount);
        }
      } else if (pipetteModeRef.current === "surface") {
        if (world.contains(p.x, p.y, 0)) world.addSubstanceSurface(pipetteIdRef.current, amount);
      } else {
        world.addSubstance(
          pipetteIdRef.current,
          amount,
          p.x,
          p.y,
          view === "3d" ? world.geometry.heightUm * 0.8 : undefined,
        );
      }
    } else if (current === "seed") world.sow(presetRef.current, p.x, p.y);
    else if (current === "favor") world.favorAt(p.x, p.y);
    else if (current === "cross") world.crossAt(p.x, p.y);
    else world.selectAt(p.x, p.y);
    sync(!fromMove);
  }
  applyRef.current = apply;

  function onPointerDown(e: React.PointerEvent<HTMLCanvasElement>) {
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    e.currentTarget.setPointerCapture(e.pointerId);
    if (pointers.current.size >= 2) {
      dragRef.current = null;
      watchDrag.current = null;
      panDrag.current = null;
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
    if (e.button === 1 || e.button === 2 || (e.button === 0 && spaceHeldRef.current)) {
      const fromSpace = e.button === 0 && spaceHeldRef.current;
      if (fromSpace) spaceDraggedRef.current = true;
      panDrag.current = { x: e.clientX, y: e.clientY, fromSpace };
      watchDrag.current = null;
      dragRef.current = null;
      return;
    }
    if (e.button !== 0) return;
    const camNow = getCamera();
    if (toolRef.current === "watch" && (camNow.zoom > 1.005 || camNow.targetZoom > 1.005)) {
      watchDrag.current = { x: e.clientX, y: e.clientY, moved: false };
      panDrag.current = null;
      dragRef.current = "watch";
      return;
    }
    panDrag.current = null;
    watchDrag.current = null;
    dragRef.current = toolRef.current;
    apply(p, false);
  }

  function onPointerMove(e: React.PointerEvent<HTMLCanvasElement>) {
    if (!show3dRef.current && e.pointerType !== "touch") {
      const hover = point(e);
      if (hover) {
        lastHoverWorldRef.current = hover;
        refreshCursorPreviewRef.current();
      }
    }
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
      if (factor > 1.01 || factor < 0.99) {
        zoomAt(canvas, mx, my, factor, insetsRef.current);
      }
      const pdx = mx - pinchRef.current.x;
      const pdy = my - pinchRef.current.y;
      if (pdx * pdx + pdy * pdy > 9) panByScreen(canvas, pdx, pdy);
      pinchRef.current = { dist, x: mx, y: my };
      syncCam(false);
      return;
    }
    if (panDrag.current && canvas) {
      const dx = e.clientX - panDrag.current.x;
      const dy = e.clientY - panDrag.current.y;
      if (panDrag.current.fromSpace && dx * dx + dy * dy > 9) {
        spaceDraggedRef.current = true;
      }
      panByScreen(canvas, dx, dy);
      panDrag.current.x = e.clientX;
      panDrag.current.y = e.clientY;
      syncCam(false);
      return;
    }
    if (watchDrag.current && canvas) {
      const dx = e.clientX - watchDrag.current.x;
      const dy = e.clientY - watchDrag.current.y;
      if (!watchDrag.current.moved && dx * dx + dy * dy < 16) return;
      watchDrag.current.moved = true;
      panByScreen(canvas, dx, dy);
      watchDrag.current.x = e.clientX;
      watchDrag.current.y = e.clientY;
      syncCam(false);
      return;
    }
    if (!dragRef.current) return;
    const p = point(e);
    if (!p) return;
    apply(p, true);
  }

  function endPointer(e: React.PointerEvent<HTMLCanvasElement>, selectIfTap: boolean) {
    const wasWatch = watchDrag.current;
    const hadContinuousBrush =
      dragRef.current === "light" || dragRef.current === "nutrient" || dragRef.current === "toxin";
    const hadPinch = pointers.current.size >= 2 && pinchRef.current != null;
    const hadCamGesture = Boolean(
      panDrag.current || (wasWatch && wasWatch.moved) || pinchRef.current,
    );
    if (selectIfTap && wasWatch && !wasWatch.moved) {
      const p = point(e);
      const world = worldRef.current;
      if (p && world) {
        world.selectAt(p.x, p.y);
        sync();
      }
    }
    pointers.current.delete(e.pointerId);
    if (pointers.current.size < 2) pinchRef.current = null;
    if (pointers.current.size === 0) {
      dragRef.current = null;
      watchDrag.current = null;
      panDrag.current = null;
      if (hadContinuousBrush) sync(true);
      if (hadCamGesture) syncCam(true);
    } else if (hadPinch && pointers.current.size < 2) {
      syncCam(true);
    }
  }

  function onDoubleClick2D(e: React.MouseEvent<HTMLCanvasElement>) {
    if (toolRef.current !== "watch") return;
    const canvas = canvasRef.current;
    const world = worldRef.current;
    if (!canvas || !world) return;
    const p = clientToWorld(canvas, e.clientX, e.clientY);
    world.selectAt(p.x, p.y);
    const cell = world.selectedId != null ? world.find(world.selectedId) : undefined;
    if (cell && !cell.dead) {
      focusOnWorld(cell.x, cell.y, Math.max(getCamera().targetZoom, 5), true);
      syncCam();
    }
    sync();
  }

  function updateVolumeUl(nextUl: number, conserve: boolean) {
    const world = worldRef.current;
    if (!world) return;
    const scale = radiusScaleForVolumeUl(nextUl, world.droplet.contactAngle);
    world.adoptVolume(scale, conserve);
    world.holdSky("vol");
    sync();
  }

  function handleChangeSubstrate(nextId: SubstrateId) {
    const world = worldRef.current;
    if (!world) return;
    applySubstrate(world, nextId);
    sync(true);
  }

  function handleToggleVolumeHold(hold: boolean) {
    const world = worldRef.current;
    if (!world) return;
    setVolumeHold(world, hold);
    sync(true);
  }

  function handlePondSubmode(nextSubmode: PondSubmode) {
    setPondSubmode(nextSubmode);
    const world = worldRef.current;
    if (!world || activeProfileId !== "pond" || world.mode !== "sandbox") return;
    world.flux = {
      ...world.flux,
      gasExchange: true,
      rainInput: 0,
      dustInput: 0,
      nutrientInput: nextSubmode === "open" ? 1 : 0,
      organismInput: 0,
    };
    world.simulationAssist = nextSubmode === "open";
    world.exposure = nextSubmode === "closed" ? 0.08 : environmentProfileOf("pond").exposure;
    sync(true);
  }

  function handleStopScenario() {
    scenarioRunRef.current = null;
    scenarioProgressRef.current = null;
    setScenarioRun(null);
    setScenarioProgress(null);
  }

  function handleStartScenario(scenarioId: string, seed?: number) {
    const world = worldRef.current;
    const sc = scenarioOf(scenarioId);
    if (!world || !sc) return;
    if (runnerRef.current.status !== "idle" || stashRef.current) {
      runnerRef.current.stop();
      runnerRef.current.tookPond = false;
      stashRef.current = null;
      setLabNote("");
    }
    const run = startScenario(world, sc, seed);
    if (typeof run.seed === "number") {
      setWorldSeed(run.seed);
      setShareSeedInput(run.seed);
    }
    const { run: syncedRun, progress } = tickScenario(world, sc, run);
    scenarioRunRef.current = syncedRun;
    scenarioProgressRef.current = progress;
    setScenarioRun(syncedRun);
    setScenarioProgress(progress);
    setActiveProfileId(sc.profile);
    const profile = environmentProfileOf(sc.profile);
    if (profile.supportsPondSubmode) {
      setPondSubmode(sc.pondSubmode ?? profile.defaultPondSubmode ?? "open");
    }
    if (view3dRef.current) {
      view3dRef.current.setPreset(profile.recommendedCamera3D);
      view3dRef.current.home();
      setV3(view3dRef.current.state());
    } else {
      resetCamera();
      syncCam(true);
    }
    sync(true);
  }

  function handleApplyProfile(
    profileId: EnvironmentProfileId,
    opts: { resetCommunity: boolean; pondSubmode?: PondSubmode },
  ) {
    const world = worldRef.current;
    if (!world) return;
    handleStopScenario();
    if (runnerRef.current.status !== "idle" || stashRef.current) {
      runnerRef.current.stop();
      runnerRef.current.tookPond = false;
      stashRef.current = null;
      setLabNote("");
    }
    const res = applyEnvironmentProfile(world, profileId, opts);
    setActiveProfileId(profileId);
    if (res.pondSubmode) setPondSubmode(res.pondSubmode);

    const profile = environmentProfileOf(profileId);
    if (view3dRef.current) {
      view3dRef.current.setPreset(profile.recommendedCamera3D);
      view3dRef.current.home();
      setV3(view3dRef.current.state());
    } else {
      resetCamera();
      syncCam(true);
    }
    sync(true);
  }

  function handleModeChange(nextMode: "sandbox" | "laboratory") {
    const pond = worldRef.current;
    if (!pond) return;
    if (nextMode === "sandbox") {
      const raw = stashRef.current;
      if (raw) {
        pond.applyCapture(raw);
        pond.paused = false;
        stashRef.current = null;
        runnerRef.current.tookPond = false;
        runnerRef.current.stop();
        setLabNote("Капля снова как была.");
      }
    } else {
      handleStopScenario();
      setActiveProfileId(null);
    }
    pond.setMode(nextMode);
    sync();
  }

  function handleApplyImportedConfig(payload: SharePayload) {
    const world = worldRef.current;
    if (!world) return;
    clearExpQueryParam();
    if (payload.kind === "profile") {
      if (typeof payload.seed === "number") {
        world.reseed(payload.seed);
        setWorldSeed(payload.seed);
        setShareSeedInput(payload.seed);
      }
      handleApplyProfile(payload.ref as EnvironmentProfileId, {
        resetCommunity: true,
        pondSubmode: payload.pondSubmode,
      });
      if (payload.substrate && payload.substrate !== world.substrate) {
        applySubstrate(world, payload.substrate);
      }
      if (typeof payload.volumeUl === "number") {
        updateVolumeUl(payload.volumeUl, true);
      }
      if (typeof payload.volumeHeld === "boolean") {
        setVolumeHold(world, payload.volumeHeld);
      }
    } else if (payload.kind === "scenario") {
      handleStartScenario(payload.ref, payload.seed);
      if (typeof payload.seed === "number") {
        setWorldSeed(payload.seed);
        setShareSeedInput(payload.seed);
      }
    } else if (payload.kind === "preset") {
      handleStopScenario();
      setActiveProfileId(null);
      if (runnerRef.current.status !== "idle" || stashRef.current) {
        runnerRef.current.stop();
        runnerRef.current.tookPond = false;
        stashRef.current = null;
        setLabNote("");
      }
      runnerRef.current.selectPreset(payload.ref);
      if (typeof payload.seed === "number") {
        runnerRef.current.setSeed(payload.seed);
        setWorldSeed(payload.seed);
        setShareSeedInput(payload.seed);
      }
      world.setMode("laboratory");
      setActiveDrawer("env");
      setEnvTab("lab");
    }
    setPendingImport(null);
    setImportNotice(null);
    sync(true);
  }

  const counts = snap?.counts;
  const follow = show3d ? (v3?.follow ?? false) : cam.follow;
  const zoomValue = show3d ? (v3?.magnification ?? 1) : cam.zoom;
  const umPerPixel = show3d ? (v3?.umPerPixel ?? 0) : cam.umPerPixel;
  const canFollow = Boolean(snap?.selected || snap?.highlightLineage);

  return (
    <ScienceContext.Provider value={science}>
    <main
      data-optics={microscopeOn ? opticalMode : "sky"}
      className="fixed inset-0 select-none overflow-hidden bg-ink text-mist"
    >
      <div ref={host3dRef} className={show3d ? "absolute inset-0" : "hidden"} />
      <canvas
        ref={canvasRef}
        className={show3d ? "hidden" : "absolute inset-0 h-full w-full touch-none"}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={(e) => endPointer(e, true)}
        onPointerCancel={(e) => endPointer(e, false)}
        onPointerLeave={() => {
          lastHoverWorldRef.current = null;
          setCursorPreview2D(null);
        }}
        onDoubleClick={onDoubleClick2D}
        onContextMenu={(e) => e.preventDefault()}
        aria-hidden="true"
      />

      <div className="pointer-events-none absolute inset-0 flex flex-col">
        <TopHud
          containerRef={topRef}
          snap={snap}
          topOpen={topOpen}
          onToggleOpen={() => setTopOpen((v) => !v)}
          onTogglePause={() => {
            worldRef.current?.togglePause();
            sync();
          }}
          onSetSpeed={(speed) => {
            worldRef.current?.setSpeed(speed);
            sync();
          }}
          onSetPerfMode={(mode) => {
            worldRef.current?.setPerformanceMode(mode);
            sync();
          }}
          view={view}
          glOk={glOk}
          onChooseView={chooseView}
          microscopeOn={microscopeOn}
          onToggleMicroscope={() => setMicroscopeActive(!microscopeOn)}
          shortcutsOpen={shortcutsOpen}
          onToggleShortcuts={() => setShortcutsOpen((prev) => !prev)}
          eventItems={eventFeed}
          eventsOpen={activeDrawer === "events"}
          onToggleEvents={() => setActiveDrawer((prev) => (prev === "events" ? null : "events"))}
          activeProfileLabel={
            activeProfileId ? environmentProfileOf(activeProfileId).shortLabel : null
          }
          volumeHeld={volumeHeld}
          view3dSlot={
            show3d && v3 && view3dRef.current ? (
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
                    if (!view3dRef.current) return;
                    const st = view3dRef.current.state();
                    setV3(st);
                    if (st.microscope !== "sky") {
                      setOpticalMode(st.microscope);
                      opticalModeRef.current = st.microscope;
                      setMicroscopeOn(true);
                      microscopeRef.current = true;
                      setMicroscope2D(st.microscope);
                      setReticle2D(reticleRef.current);
                    } else if (microscopeRef.current) {
                      setOpticalMode("sky");
                      opticalModeRef.current = "sky";
                      setMicroscope2D("sky");
                    }
                  }}
                />
              </Suspense>
            ) : null
          }
          trendSlot={
            snap && snap.history.length > 1 ? (
              <div className="hidden max-w-xs sm:block">
                <Trend history={snap.history} />
              </div>
            ) : null
          }
        />

        <div className="relative flex-1">
          <MicroscopeOverlay
            open={microscopeOn}
            show3d={show3d}
            opticalMode={opticalMode}
            reticleOn={reticleOn}
            cellScale={v3?.cellScale}
            zoomValue={zoomValue}
            umPerPixel={umPerPixel}
            targetName={cellDetails?.name ?? snap?.selected?.name ?? null}
            follow={follow}
            onOpticalMode={(nextMode) => {
              setOpticalMode(nextMode);
              opticalModeRef.current = nextMode;
              applyOptical(true, nextMode, reticleRef.current);
            }}
            onToggleReticle={() => {
              const nextRet = !reticleRef.current;
              setReticleOn(nextRet);
              reticleRef.current = nextRet;
              applyOptical(microscopeRef.current, opticalModeRef.current, nextRet);
            }}
            onCellScale={(scale) => {
              view3dRef.current?.setCellScale(scale);
              if (view3dRef.current) setV3(view3dRef.current.state());
            }}
            onToggleFollow={() => applyFollow(!follow)}
            onFocusTarget={focusMicroscopeTarget}
            onClose={() => setMicroscopeActive(false)}
          />
        </div>

        <div className="pointer-events-none flex flex-wrap items-end justify-between gap-2 px-3 pb-1">
          <div className={`flex min-w-0 items-end gap-1 ${lensOpen ? "w-full sm:w-auto" : ""}`}>
            <LensBar
              view={snap?.fieldView ?? null}
              open={lensOpen}
              onOpen={setLensOpen}
              onView={(next) => {
                worldRef.current?.setFieldView(next);
                sync();
              }}
            />
            <button
              type="button"
              aria-pressed={living.soundOn}
              aria-label={living.soundOn ? "Выключить звук капли" : "Включить звук капли"}
              title={living.soundOn ? "Выключить звук капли" : "Включить звук капли"}
              onClick={living.toggleSound}
              className={`pointer-events-auto flex size-9 shrink-0 items-center justify-center rounded-xl border border-line/70 ${
                living.soundOn ? "bg-biolume text-biolume-ink" : "bg-ink-2/90 text-mist"
              }`}
            >
              {living.soundOn ? <Volume2 className="size-4" /> : <VolumeX className="size-4" />}
            </button>
          </div>
          <div className="ml-auto shrink-0">
          <CameraHud
            show3d={show3d}
            preset3d={v3?.preset ?? "top"}
            zoomValue={zoomValue}
            umPerPixel={umPerPixel}
            canFollow={canFollow}
            follow={follow}
            onPreset3D={(preset3d) => {
              if (!view3dRef.current) return;
              view3dRef.current.setPreset(preset3d);
              setV3(view3dRef.current.state());
            }}
            onZoomIn={() => {
              if (view3dRef.current) {
                view3dRef.current.zoomBy(1.18);
                setV3(view3dRef.current.state());
                return;
              }
              const canvas = canvasRef.current;
              if (!canvas) return;
              zoomCenter(canvas, 1.18, insetsRef.current);
              syncCam();
            }}
            onZoomOut={() => {
              if (view3dRef.current) {
                view3dRef.current.zoomBy(1 / 1.18);
                setV3(view3dRef.current.state());
                return;
              }
              const canvas = canvasRef.current;
              if (!canvas) return;
              zoomCenter(canvas, 1 / 1.18, insetsRef.current);
              syncCam();
            }}
            onResetZoom={() => {
              if (view3dRef.current) {
                view3dRef.current.home();
                setV3(view3dRef.current.state());
                return;
              }
              resetCamera();
              syncCam();
            }}
            onToggleFollow={() => {
              if (view3dRef.current) {
                view3dRef.current.setFollow(!view3dRef.current.state().follow);
                setV3(view3dRef.current.state());
                return;
              }
              setFollowEnabled(!getCamera().follow);
              syncCam();
            }}
          />
          </div>
        </div>

        <div
          ref={botRef}
          className={`pointer-events-auto flex flex-col gap-2 ${show3d ? "p-2" : "p-3"} ${
            activeDrawer != null ? "max-h-[72%]" : "max-h-1/2"
          }`}
        >
          <div className="flex min-h-0 flex-col gap-2 overflow-y-auto">
            {counts && counts.total === 0 ? (
              <p className="rounded-2xl border border-line bg-ink-2/85 px-3 py-2 text-sm text-mist backdrop-blur-md">
                Капля пуста. Посейте жизнь или начните заново.
              </p>
            ) : null}

            {hint ? (
              <div className="rounded-2xl border border-line bg-ink-2/85 p-4 backdrop-blur-md">
                <p className="font-display text-xl leading-tight">Одна капля. Целый мир.</p>
                <p className="mt-2 text-sm leading-relaxed text-muted">
                  Свет и минералы кормят зелёных, они роняют нектар. Планктон цветёт у луча — его
                  пьёт сито. Пастухи ходят стаями, медузы заманивают и жалят, паразиты садятся на
                  крупных. Споры уносят потомство, соседи скрещиваются, а чужой ген иногда переходит
                  через ДНК, мостик, фаг или пузырёк — кнопка «Гены».
                </p>
                <button
                  type="button"
                  className="mt-3 h-10 rounded-full bg-biolume px-4 text-sm font-medium text-biolume-ink"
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
              <div className="rounded-2xl border border-line bg-ink-2/85 p-4 backdrop-blur-md">
                <p className="font-display text-xl leading-tight">Капля стала гуще</p>
                <p className="mt-2 text-sm leading-relaxed text-muted">
                  Новые корма — планктон, нектар и споры. Новые формы — сито, медуза, стая, сосун,
                  симбионт, засада и паразит. Рядом живущие скрещиваются, споры ложатся в осадок, в
                  мороз и засуху клетка уходит в цисту.
                </p>
                <button
                  type="button"
                  className="mt-3 h-10 rounded-full bg-biolume px-4 text-sm font-medium text-biolume-ink"
                  onClick={() => {
                    localStorage.setItem("kaplya-news", "1");
                    setNews(false);
                  }}
                >
                  Дальше
                </button>
              </div>
            ) : null}

            {importNotice ? (
              <div
                role="status"
                className="flex items-center justify-between gap-2 rounded-2xl border border-coral/45 bg-ink-2/90 px-3 py-2 text-xs text-coral backdrop-blur-md"
              >
                <span>{importNotice}</span>
                <button
                  type="button"
                  onClick={() => setImportNotice(null)}
                  aria-label="Скрыть уведомление"
                  className="flex size-7 shrink-0 items-center justify-center rounded-full border border-line bg-ink text-muted hover:text-mist"
                >
                  <X className="size-3.5" />
                </button>
              </div>
            ) : null}

            {scenarioRun && scenarioProgress && activeDrawer !== "scenarios" ? (
              <ScenarioBanner
                run={scenarioRun}
                progress={scenarioProgress}
                onOpenPanel={() => setActiveDrawer("scenarios")}
                onRestart={() => handleStartScenario(scenarioRun.scenarioId, scenarioRun.seed)}
                onStop={handleStopScenario}
              />
            ) : null}

            {cellDetails ? (
              <Sheet3D
                resetKey={cellDetails.id}
                title={`${cellDetails.name} · ${cellDetails.roleLabel}`}
              >
                <CellInspector
                  details={cellDetails}
                  microscopeOn={microscopeOn}
                  follow={follow}
                  matePending={snap?.mateId === cellDetails.id}
                  highlightedLineage={snap?.highlightLineage === cellDetails.lineageId}
                  onEnterMicroscope={() => setMicroscopeActive(!microscopeOn)}
                  onOpenLab={() => setLabCell(cellDetails)}
                  onToggleFollow={() => applyFollow(!follow)}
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
                    if (!world || cellDetails.dormant) return;
                    world.mateId = cellDetails.id;
                    setTool("cross");
                    sync();
                  }}
                  onShed={() => {
                    worldRef.current?.shedSelected();
                    setActiveDrawer("genes");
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
                    if (!world) return;
                    const on = world.highlightLineage !== cellDetails.lineageId;
                    world.highlightLineage = on ? cellDetails.lineageId : null;
                    applyFollow(on);
                    setActiveDrawer("species");
                    sync();
                  }}
                />
              </Sheet3D>
            ) : null}

            {activeDrawer === "events" ? (
              <EventFeedDrawer
                items={eventFeed}
                mode={eventMode}
                category={eventCategory}
                onMode={(nextMode) => {
                  setEventMode(nextMode);
                  const w = worldRef.current;
                  if (w) {
                    const nextFeed = readWorldEventFeed(w, {
                      mode: nextMode,
                      category: eventCategory,
                    });
                    setEventFeed((prev) => (eventFeedEqual(prev, nextFeed) ? prev : nextFeed));
                  }
                }}
                onCategory={(nextCategory) => {
                  setEventCategory(nextCategory);
                  const w = worldRef.current;
                  if (w) {
                    const nextFeed = readWorldEventFeed(w, {
                      mode: eventMode,
                      category: nextCategory,
                    });
                    setEventFeed((prev) => (eventFeedEqual(prev, nextFeed) ? prev : nextFeed));
                  }
                }}
                onClose={() => setActiveDrawer(null)}
              >
                <BookmarksPanel
                  items={living.bookmarks}
                  auto={living.autoMark}
                  blocked={labBusy() ? "Идёт опыт лаборатории: сначала верните каплю." : ""}
                  note={living.note}
                  onAuto={living.setAutoMark}
                  onSave={living.save}
                  onRestore={restoreBookmark}
                  onRemove={living.remove}
                />
              </EventFeedDrawer>
            ) : null}

            {activeDrawer === "reagents" && snap ? (
              <ReagentRack
                choice={rack}
                mode={pipetteMode}
                readout={`pH ${snap.medium.pH.toFixed(1)} · O₂ ${snap.medium.oxygen.toFixed(2)} · ${snap.counts.total} кл.`}
                note={rackNote}
                onChoose={chooseReagent}
                onMode={(next) => {
                  setPipetteMode(next);
                  const item = rack ? reagentById(rack.id) : undefined;
                  if (item) setRack({ id: item.id, dose: doseChips(item, next)[1] });
                }}
                onDispense={(next) => dispenseReagent(next)}
                onCocktail={pourCocktail}
                onClose={() => setActiveDrawer(null)}
              />
            ) : null}

            {activeDrawer === "records" ? (
              <RecordsPanel
                rows={living.records}
                onShow={showCell}
                onClose={() => setActiveDrawer(null)}
              />
            ) : null}

            {activeDrawer === "droplet" && dropletGeom ? (
              <DropletSizePanel
                droplet={dropletGeom}
                substrate={snap?.physics.substrate ?? "glass"}
                volumeHeld={volumeHeld}
                onChangeVolumeUl={updateVolumeUl}
                onChangeSubstrate={handleChangeSubstrate}
                onToggleVolumeHold={handleToggleVolumeHold}
                onClose={() => setActiveDrawer(null)}
              />
            ) : null}

            {activeDrawer === "scenarios" ? (
              <ScenarioPanel
                activeRun={scenarioRun}
                activeProgress={scenarioProgress}
                onStart={(id) => handleStartScenario(id)}
                onStop={handleStopScenario}
                onClose={() => setActiveDrawer(null)}
              />
            ) : null}

            {activeDrawer === "share" && snap && dropletGeom
              ? (() => {
                  const activeSc = scenarioRun ? scenarioOf(scenarioRun.scenarioId) : undefined;
                  const activePresetDef =
                    snap.mode === "laboratory" ? runnerRef.current.definition : null;
                  const shareKind = activeSc ? "scenario" : activePresetDef ? "preset" : "profile";
                  const shareRef = activeSc
                    ? activeSc.id
                    : activePresetDef
                      ? activePresetDef.id
                      : (activeProfileId ?? "glass-slide");
                  const sharePayload = buildSharePayload({
                    kind: shareKind,
                    ref: shareRef,
                    substrate: snap.physics.substrate,
                    volumeUl: dropletGeom.volumeUl,
                    pondSubmode: shareRef === "pond" ? pondSubmode : undefined,
                    volumeHeld,
                    seed: includeShareSeed ? shareSeedInput : undefined,
                  });
                  const shareCode = encodeShareCode(sharePayload);
                  const card = buildExperimentCardData({
                    snap,
                    droplet: dropletGeom,
                    sharePayload,
                    shareCode,
                    activeProfileId,
                    activeScenarioTitle: activeSc?.title ?? null,
                    scenarioProgress,
                    activePresetName: activePresetDef?.name ?? null,
                    volumeHeld,
                  });
                  return (
                    <SharePanel
                      card={card}
                      payload={sharePayload}
                      includeSeed={includeShareSeed}
                      seedInput={shareSeedInput}
                      onIncludeSeedChange={(next) => {
                        setIncludeShareSeed(next);
                        if (next) setShareSeedInput(worldSeed);
                      }}
                      onSeedChange={(next) => {
                        setShareSeedInput(next);
                      }}
                      onRequestImport={(payload, warnings) =>
                        setPendingImport({ payload, warnings, fromUrl: false })
                      }
                      onClose={() => setActiveDrawer(null)}
                    />
                  );
                })()
              : null}

            {activeDrawer === "genes" && snap ? (
              <GeneStudy hgt={snap.hgt} onClose={() => setActiveDrawer(null)} />
            ) : null}

            {activeDrawer === "species" && snap ? (
              <div className="max-h-80 overflow-y-auto rounded-2xl border border-line bg-ink-2/90 p-3 backdrop-blur-md">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs uppercase tracking-wide text-muted">Живые виды</p>
                  <button
                    type="button"
                    onClick={() => setActiveDrawer(null)}
                    aria-label="Закрыть виды"
                    className="flex size-8 items-center justify-center rounded-full bg-line/70 text-muted hover:text-mist"
                  >
                    <X className="size-4" />
                  </button>
                </div>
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
                            applyFollow(next != null);
                            sync();
                          }}
                          className={`flex h-10 w-full items-center gap-2 rounded-xl px-2 text-left text-sm ${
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
                    <p className="mt-2 text-sm text-muted">
                      Выберите вид или клетку — увидите, от кого пошёл род.
                    </p>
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
                              applyFollow(next != null);
                              sync();
                            }}
                            className={`flex h-10 w-full items-center gap-2 rounded-lg pr-2 text-left text-sm ${
                              node.kind === "focus" ? "bg-line" : ""
                            } ${node.alive <= 0 ? "text-muted" : ""}`}
                            style={{ paddingLeft: 8 + node.depth * 14 }}
                          >
                            <span
                              className="size-2 shrink-0 rounded-full"
                              style={{
                                background: `hsl(${node.hue} 70% 58%)`,
                                opacity: node.alive > 0 ? 1 : 0.45,
                              }}
                            />
                            <span className="min-w-0 flex-1 truncate">
                              {node.name}
                              <span className="text-muted">
                                {" "}
                                · {ROLE_LABEL[node.role]}
                                {node.kind === "sibling"
                                  ? " · ветвь"
                                  : node.kind === "child"
                                    ? " · потомок"
                                    : ""}
                              </span>
                            </span>
                            <span className="tabular-nums text-muted">
                              {node.alive > 0 ? node.alive : "исчез"}
                            </span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            ) : null}

            {activeDrawer === "env" && snap && dropletGeom ? (
              <EnvironmentDrawer
                snap={snap}
                droplet={dropletGeom}
                activeTab={envTab}
                onTab={setEnvTab}
                onClose={() => setActiveDrawer(null)}
                labView={dashboard(runnerRef.current, worldRef.current)}
                labNote={labNote}
                audit={audit}
                activeProfileId={activeProfileId}
                pondSubmode={pondSubmode}
                volumeHeld={volumeHeld}
                onModeChange={handleModeChange}
                onApplyProfile={handleApplyProfile}
                onPondSubmode={handlePondSubmode}
                onChangeSubstrate={handleChangeSubstrate}
                onToggleVolumeHold={handleToggleVolumeHold}
                onLabPreset={(id) => {
                  const answer = runnerRef.current.selectPreset(id);
                  setLabNote(answer.ok ? "" : (answer.reason ?? ""));
                  sync();
                }}
                onLabSeed={(seed) => {
                  const answer = runnerRef.current.setSeed(seed);
                  if (answer.ok && Number.isFinite(seed)) {
                    const normSeed = seed >>> 0;
                    setWorldSeed(normSeed);
                    setShareSeedInput(normSeed);
                  }
                  setLabNote(answer.ok ? "" : (answer.reason ?? ""));
                  sync();
                }}
                onLabParam={(id, value) => {
                  const answer = runnerRef.current.setParameter(id, value);
                  setLabNote(answer.ok ? "" : (answer.reason ?? ""));
                  sync();
                }}
                onLabStart={() => {
                  const world = worldRef.current;
                  const runner = runnerRef.current;
                  if (!world) return;
                  if (!runner.definition) runner.selectPreset("evaporation");
                  if (runner.definition?.engine === "world" && !stashRef.current) {
                    stashRef.current = JSON.stringify(world.capture());
                  }
                  if (runner.definition?.id === "headline") runner.stepsPerFrame = 1;
                  const answer = runner.start(world);
                  setLabNote(
                    answer.ok
                      ? runner.definition?.id === "headline"
                        ? "Сутки и тысяча клеток. Это длинный прогон."
                        : ""
                      : (answer.reason ?? ""),
                  );
                  sync();
                }}
                onLabPause={() => {
                  runnerRef.current.pause();
                  sync();
                }}
                onLabStep={() => {
                  const world = worldRef.current;
                  const runner = runnerRef.current;
                  if (!world) return;
                  if (runner.status === "idle") {
                    if (!runner.definition) runner.selectPreset("evaporation");
                    if (runner.definition?.engine === "world" && !stashRef.current) {
                      stashRef.current = JSON.stringify(world.capture());
                    }
                    runner.start(world);
                  }
                  runner.step(world);
                  sync();
                }}
                onLabStop={() => {
                  runnerRef.current.stop();
                  sync();
                }}
                onLabSpeed={(steps) => {
                  runnerRef.current.stepsPerFrame = steps;
                  sync();
                }}
                onLabSeries={(id) => {
                  runnerRef.current.seriesId = id;
                  sync();
                }}
                onLabExport={(kind) => {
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
                  link.download =
                    kind === "json" ? "kaplya-experiment.json" : "kaplya-experiment.csv";
                  link.click();
                  URL.revokeObjectURL(url);
                }}
                onLabRestore={() => {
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
                onLabSweep={() => {
                  const base =
                    runnerRef.current.definition?.engine === "physics"
                      ? runnerRef.current.definition
                      : presetById("evaporation");
                  if (!base) return;
                  const sweep = parameterSweep(base, {
                    parameterId: "atmosphere.relativeHumidity",
                    values: [0.3, 0.8],
                    replicates: 1,
                  });
                  if (!sweep.ok) {
                    setLabNote(sweep.reason ?? "");
                    return;
                  }
                  const dry = sweep.results[0]?.aggregate.volume?.mean;
                  const wet = sweep.results[1]?.aggregate.volume?.mean;
                  setLabNote(
                    `Влажность 30% оставила ${dry?.toPrecision(3) ?? "?"} мкл, 80% — ${wet?.toPrecision(3) ?? "?"} мкл.`,
                  );
                }}
                onLabAudit={() => {
                  const report = runAudit();
                  const sens = report.checks.find((check) => check.id === "sensitivity.rank");
                  const fine = report.checks.find((check) => check.id === "sensitivity.onePercent");
                  const held = report.checks.find((check) => check.id === "calibration.holdout");
                  const swing = Number(sens?.evidence.swing ?? 0);
                  setAudit({
                    rows: report.scorecard.map((row) => ({
                      domain: row.domain,
                      verdict: row.verdict,
                    })),
                    warnings: report.checks
                      .filter(
                        (check) =>
                          check.verdict === "WARNING" ||
                          check.verdict === "FAIL" ||
                          check.verdict === "NOT_TESTED",
                      )
                      .slice(0, 8)
                      .map((check) => `${check.verdict} · ${check.name}`),
                    assumptions: report.assumptions.map(
                      (item) => `${item.id} · ${item.description}`,
                    ),
                    limitations: report.limitations.map(
                      (item) => `${item.id} · ${item.description}`,
                    ),
                    sensitivity: sens
                      ? `Чувствительность ±10%: сильнее всего ${String(sens.evidence.top)} (${swing.toPrecision(2)}). ±1% температура — ${String(fine?.evidence.influence ?? "нет")}.`
                      : "",
                    calibration: held?.detail ?? "",
                  });
                  setLabNote(
                    report.failed > 0
                      ? "В карте есть ошибки. Это не ярлык точности."
                      : "Карта собрана. Статус — приближение.",
                  );
                }}
                onFieldView={(id) => {
                  worldRef.current?.setFieldView(snap.fieldView === id ? null : id);
                  sync();
                }}
                onBeginDrying={() => {
                  worldRef.current?.beginDrying();
                  sync();
                }}
                onPourFresh={() => {
                  worldRef.current?.pourFresh();
                  sync();
                }}
                onNudge={(kind) => {
                  worldRef.current?.nudge(kind);
                  sync();
                }}
                onExposure={(v) => {
                  if (worldRef.current) worldRef.current.exposure = v;
                  sync();
                }}
                onLight={(v) => {
                  const world = worldRef.current;
                  if (!world) return;
                  world.lightPower = v;
                  world.holdSky("light");
                  sync();
                }}
                onTemp={(v) => {
                  const world = worldRef.current;
                  if (!world) return;
                  world.temp = v;
                  world.holdSky("temp");
                  sync();
                }}
                onMutation={(v) => {
                  if (worldRef.current) worldRef.current.mutation = v;
                  sync();
                }}
                onChemistry={(v) => {
                  const world = worldRef.current;
                  if (!world) return;
                  world.chemistry = v;
                  world.holdSky("chem");
                  sync();
                }}
                onChangeVolumeUl={updateVolumeUl}
                onToggleOrbit={() => {
                  if (worldRef.current) {
                    worldRef.current.orbit = !worldRef.current.orbit;
                  }
                  sync();
                }}
                onStir={() => {
                  worldRef.current?.stir();
                  sync();
                }}
                onResetWorld={() => {
                  worldRef.current?.reset();
                  handleStopScenario();
                  setActiveProfileId(null);
                  sync();
                }}
              />
            ) : null}
          </div>

          <ToolDock
            tool={tool}
            onSelectTool={(nextTool) => {
              if (nextTool !== "cross") {
                const world = worldRef.current;
                if (world) world.mateId = null;
              }
              // the dock button takes the simple pipette; the rack loads its own
              if (nextTool === "pipette" && activeDrawer !== "reagents") setRack(null);
              setTool(nextTool);
              sync();
            }}
            activeDrawer={activeDrawer}
            onToggleDrawer={(id) => setActiveDrawer((prev) => (prev === id ? null : id))}
            pipetteId={pipetteId}
            onPipetteId={setPipetteId}
            pipetteDose={pipetteDose}
            onPipetteDose={setPipetteDose}
            pipetteMode={pipetteMode}
            onPipetteMode={setPipetteMode}
            preset={preset}
            onPreset={setPreset}
            follow={follow}
            show3d={show3d}
            snap={snap}
            eventCount={eventFeed.length}
            scenarioActive={scenarioRun != null}
            rackLabel={(() => {
              const item = rack ? reagentById(rack.id) : undefined;
              if (!rack || !item) return null;
              const mode = deliveriesOf(item).includes(pipetteMode) ? pipetteMode : "spread";
              return `${item.label}, ${formatDose(item, clampDose(item, mode, rack.dose))}`;
            })()}
          />
        </div>
      </div>

      {labCell && worldRef.current ? (
        <Suspense fallback={null}>
          <CellLabDialog
            world={worldRef.current}
            initial={labCell}
            isBusy={() => labBusy() || (scenarioRunRef.current != null && !scenarioRunRef.current.settled)}
            onDropChanged={sync}
            onClose={() => setLabCell(null)}
          />
        </Suspense>
      ) : null}

      <ShortcutsModal
        open={shortcutsOpen}
        onClose={() => setShortcutsOpen(false)}
        settings={
          <SettingsPanel
            science={science}
            onScience={(on) => {
              setScience(on);
              saveScience(window.localStorage, on);
            }}
            soundOn={living.soundOn}
            onToggleSound={living.toggleSound}
            snap={snap}
            onSetPerfMode={(mode) => {
              worldRef.current?.setPerformanceMode(mode);
              sync();
            }}
          />
        }
        onStartTour={() => {
          setShortcutsOpen(false);
          setTourOpen(true);
        }}
      />
      <TourOverlay
        open={tourOpen}
        onFinish={() => {
          saveTourRecord(window.localStorage, "done");
          setTourOpen(false);
        }}
        onSkip={() => {
          saveTourRecord(window.localStorage, "skipped");
          setTourOpen(false);
        }}
      />
      {pendingImport ? (
        <ImportConfirmModal
          payload={pendingImport.payload}
          warnings={pendingImport.warnings}
          onApply={() => handleApplyImportedConfig(pendingImport.payload)}
          onCancel={() => {
            if (pendingImport.fromUrl) clearExpQueryParam();
            setPendingImport(null);
          }}
        />
      ) : null}
    </main>
    </ScienceContext.Provider>
  );
}

function GeneStudy({ hgt, onClose }: { hgt: Snapshot["hgt"]; onClose: () => void }) {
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
    <div className="rounded-2xl border border-line bg-ink-2/90 p-3 backdrop-blur-md">
      <div className="flex items-center justify-between gap-2">
        <p className="font-display text-lg leading-tight">Горизонтальный перенос</p>
        <button
          type="button"
          onClick={onClose}
          aria-label="Закрыть перенос генов"
          className="flex size-8 items-center justify-center rounded-full bg-line/70 text-muted hover:text-mist"
        >
          <X className="size-4" />
        </button>
      </div>
      <p className="mt-1 text-sm leading-relaxed text-muted">
        Ген идёт не только от родителя к потомку. В воде видны спирали ДНК, шестигранные фаги,
        пузырьки и ниточки мостиков.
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
        Сейчас в капле: ДНК {hgt.dna}, фаги {hgt.phage}, везикулы {hgt.vesicles}. Яд поднимает
        компетентность, жар рвёт голую ДНК, ползунок «Мутации» учащает все пути. Выберите клетку и
        нажмите «Отдать ДНК», чтобы пустить её гены в воду.
      </p>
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
