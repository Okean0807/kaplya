import { num } from "@/ui/num";
import { useCallback, lazy, Suspense, useEffect, useLayoutEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { PRESETS, SPEEDS, World, type Genome, type Snapshot } from "@/sim/world";
import type { DropletGeometry } from "@/sim/physics/droplet";
import type { AtlasEntry } from "@/ui/atlas";
import type { SubstrateId } from "@/sim/physics/surface";
import { type AuditCard } from "@/components/lab-panel";
import { dashboard, ExperimentRunner, parameterSweep, toCSV, toJSON } from "@/sim/lab/runner";
import { presetById } from "@/sim/lab/presets";
import { runAudit } from "@/sim/validate/audit";
import {
  bindCanvas,
  clientToWorld,
  placeOf,
  placeOfSpeck,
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
  REAGENTS,
  reagentById,
  reagentTone,
  type Cocktail,
} from "@/ui/reagents";
import { BloodSubstances } from "@/components/drawers/blood-panel";
import { ReagentRack, type RackChoice } from "@/components/drawers/reagent-rack";
import { GeneStudy } from "@/components/drawers/gene-study";
import { XrayBar, type XrayGone } from "@/components/hud/xray-bar";
import type { PartId } from "@/ui/xray-parts";
import { XrayThingPanel } from "@/components/hud/xray-thing-panel";
import { useXrayList } from "@/components/use-xray-list";
import { useXrayThing } from "@/components/use-xray-thing";
import { useObjectPick } from "@/components/use-object-pick";
import { CellArt } from "@/components/hud/inspect-card";
import { ObjectCard, ObjectPicker } from "@/components/hud/object-picker";
import { hitsAt, type Hit } from "@/ui/hit-list";
import { cellOfLines, rankCell, rankThing, stepCell, stepThing, xrayTap, type Thing } from "@/ui/xray-target";
import { XrayPanel } from "@/components/hud/xray-panel";
import { CX, CY } from "@/sim/world/shared";
import { cellToOpen, nearestCell, deathReason, reasonText, watchCell, type XrayLoss, type XrayWatch } from "@/ui/xray";
import { SpeciesDrawer } from "@/components/drawers/species-drawer";
import { RecordsPanel } from "@/components/drawers/records-panel";
import { BookmarksPanel } from "@/components/hud/bookmarks-panel";
import { LayersPanel } from "@/components/hud/layers-panel";
import { useLivingDrop } from "@/components/use-living-drop";
import { DropletSizePanel } from "@/components/drawers/droplet-size-panel";
import { startBlood, type BloodScenarioId } from "@/ui/blood";
import type { TraitChoice } from "@/sim/blood/traits";
import type { DiseaseId } from "@/sim/blood/clinic";
import { keepingPace, togglePauseWhole, HOME_PROFILE, kindOf, kindOfProfile } from "@/ui/world-switch";
import { EASY_BLOOD_PACE, livePace, paceOf, setPace, tapPace } from "@/ui/live-clock";
import { bloodFamilies, bloodLineageName, readBloodLook } from "@/ui/blood-look";
import { EnvironmentDrawer } from "@/components/drawers/environment-drawer";
import { CameraHud } from "@/components/hud/camera-hud";
import { EventFeedDrawer } from "@/components/hud/event-feed";
import { ScenarioBanner, ScenarioPanel } from "@/components/hud/scenario-panel";
import { ImportConfirmModal, SharePanel } from "@/components/hud/share-panel";
import { SettingsPanel } from "@/components/hud/settings-panel";
import { LifePill } from "@/components/hud/life-pill";
import { LangSwitch } from "@/components/lang-switch";
import { tr } from "@/i18n/lang";
import { usePageLang } from "@/i18n/use-lang";
import { fpsMeter, loadMeter, loadMeterDetail, saveMeter, saveMeterDetail } from "@/ui/fps-meter";
import { carryHintDone, carryHintDue, cellHand, cellUnder } from "@/ui/cell-hand";
import { ScienceContext } from "@/components/science-context";
import {
  acidityName,
  cocktailText,
  deliveryName,
  loadScience,
  reagentDose,
  reagentName,
  saveScience,
} from "@/ui/plain-language";
import { plainText } from "@/ui/plain-text";
import type { SectionEntry } from "@/ui/sections";
import { SAVE_KEY } from "@/sim/world/shared";
import { softSave } from "@/ui/soft-save";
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
import { SectionTabs, ToolDock } from "@/components/hud/tool-dock";
import { TopHud, type HudMenu } from "@/components/hud/top-hud";
import { Bubble } from "@/components/easy/bubble";
import { DropPulse } from "@/components/easy/drop-pulse";
import { PauseCue } from "@/components/easy/pause-cue";
import { needsTime, PAUSE_CUE_MS } from "@/ui/pause-cue";
import { bloodRow } from "@/ui/blood-row";
import { BloodChronicle, BloodHud } from "@/components/blood/blood-hud";
import { threatRefusal, woundRefusal } from "@/ui/blood-threats";
import { buildCase, type Duty, dutyCase, readCase, startCase } from "@/ui/duty-case";
import { EasyAtlas } from "@/components/easy/easy-atlas";
import { BloodDock, ToolHint, WaterDock, type FanId } from "@/components/easy/easy-dock";
import { DoingNow, FlowsButton } from "@/components/life-flows";
import { evaporationNow, type EvapMode, liveEvaporation, loadEvaporation, saveEvaporation } from "@/ui/evaporation";
import { liveSky, loadGentle, saveGentle } from "@/ui/gentle-sky";
import { lifeFlows, loadFlows, saveFlows } from "@/ui/life-flows";
import { EasyCellCard } from "@/components/easy/easy-cell-card";
import { EasyXrayBar, EasyXrayParts } from "@/components/easy/easy-xray";
import { ModeSwitch, WorldSwitch } from "@/components/easy/switches";
import type { AboutId } from "@/components/about/about-links";
import { AboutWindow } from "@/components/about/about-window";
import { VERSION } from "@/ui/version";
import { TopArc } from "@/components/easy/top-arc";
import { WorldChoice } from "@/components/easy/world-choice";
import { easyCell, introOf, loadMode, saveMode, saveWorld, worldChosen, type UiMode, type WorldKind } from "@/ui/easy";
import { EmoteDirector } from "@/ui/cell-emotes";
import { liveAgeless, loadAgeless, saveAgeless } from "@/ui/ageless";
import { diary } from "@/ui/cell-diary";
import { CellStory } from "@/components/hud/cell-story";
import { FavoritesDock, StarButton } from "@/components/hud/favorites";
import { WaterColors } from "@/components/water-colors";
import { dropFx, MAX_KIN } from "@/ui/drop-fx";
import { isAway } from "@/ui/lens-2d";
import { actWithTool, threatOf, applyElement, cueOf, splashAt, splashOf, strokeDue, ToyHand, touchWithToy, weatherOf, type EasyTool, type ElementId, type Stroke } from "@/ui/easy-tools";
import { easyXrayTitle, easyPartText } from "@/ui/easy-xray";
import { cloneBar, cutDeath, cutState, litPiece, operate, operatePiece, piecesOf, withLost, type Act, type Cut } from "@/ui/surgery";
import { loadKept, saveKept, type KeptWorld } from "@/ui/kept-worlds";
import { installLakePaint } from "@/ui/lake-paint";
import { putInLake } from "@/ui/lake";
import { safeStorage } from "@/ui/safe-storage";
import { CellCard } from "@/components/microscope/cell-card";
import { MicroscopeOverlay } from "@/components/microscope/microscope-overlay";
import { PRESET_LIST, TOOLS, type DrawerId, type EnvTab, type Tool } from "@/components/hud/types";

const View3DBar = lazy(() => import("@/components/view3d-bar"));
const Bench3D = lazy(() => import("@/components/bench3d"));
const AtlasViewer = lazy(() => import("@/components/atlas/atlas-viewer"));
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
/** The drop is also saved whenever the page is hidden, so this only matters when the browser dies. */
const SAVE_MS = 10_000;
/** Polls between two drawings of the page while nothing on it changes. */
const CALM_POLLS = 5;

export function DropletApp() {
  usePageLang();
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
  /** Feedback or a legal text over the drop. */
  const [about, setAbout] = useState<AboutId | null>(null);
  const [audit, setAudit] = useState<AuditCard | null>(null);
  const topRef = useRef<HTMLDivElement>(null);
  const botRef = useRef<HTMLDivElement>(null);
  const xrayBarRef = useRef<HTMLDivElement>(null);
  const lensBarRef = useRef<HTMLDivElement | null>(null);
  const insetsRef = useRef<Insets>({ top: 108, bottom: 168 });
  const easyRef = useRef(true);
  const pillRef = useRef<HTMLDivElement>(null);
  /** What the panels leave of the screen. In «Наука» the drop starts under the counter; blood is drawn as large as in «Чайник». */
  const viewInsets = () => {
    const over = xrayRef.current
      ? (xrayBarRef.current?.offsetHeight ?? 0)
      : (microscopeRef.current ? (lensBarRef.current?.offsetHeight ?? 0) : 0) + (easyRef.current ? 0 : (pillRef.current?.offsetHeight ?? 0));
    const blood = worldRef.current?.blood != null;
    let top = insetsRef.current.top + over;
    // a narrow upright screen: the drop starts under the row of the blood (with one row of badges) and its plate of oxygen, see blood-row.ts
    if (blood && !xrayRef.current && !microscopeRef.current && window.innerHeight > window.innerWidth && window.innerWidth < 900) {
      top = Math.max(top, insetsRef.current.top + bloodRow({ easy: easyRef.current, oxygen: (worldRef.current?.blood?.groups?.before ?? 0) > 0, aside: easyToolRef.current !== null && !dutyRef.current, height: window.innerHeight }));
    }
    return { ...insetsRef.current, top, tight: easyRef.current || blood };
  };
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
  const [pipetteMode, setPipetteMode] = useState<PipetteDeliveryMode>("spread");
  const [rack, setRack] = useState<RackChoice | null>(null);
  const [rackNote, setRackNote] = useState("");
  const [hudMenu, setHudMenu] = useState<HudMenu>(null);
  const hudMenuRef = useRef<HudMenu>(null);
  const pipetteLoadRef = useRef(pipetteLoad);
  const [hint, setHint] = useState(true);
  const [news, setNews] = useState(false);
  const [activeDrawer, setActiveDrawer] = useState<DrawerId>(null);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [tourOpen, setTourOpen] = useState(false);
  const [mode, setMode] = useState<UiMode>("easy");
  const kind: WorldKind = worldRef.current ? kindOf(worldRef.current) : "water";
  const intro = introOf(kind, mode, { hint, news });
  const easy = mode === "easy";
  /** Scientific words and exact units: a choice inside «Наука», never used by «Чайник». */
  const [terms, setTerms] = useState(false);
  const science = terms && !easy;
  /** «Чайник»: the tool in the hand, the open fan, «Заглянуть» waiting for a cell. */
  const [easyTool, setEasyTool] = useState<EasyTool | null>(null);
  const [fan, setFan] = useState<FanId | null>(null);
  const [atlasOpen, setAtlasOpen] = useState(false);
  /** «Потоки жизни»: each mode keeps its own choice. */
  const [flowsOn, setFlowsOn] = useState(true);
  const [flowsOpen, setFlowsOpen] = useState(false);
  /** The table «Цвет воды». */
  const [waterOpen, setWaterOpen] = useState(false);
  const closeWaterColors = useCallback(() => setWaterOpen(false), []);
  useEffect(() => {
    lifeFlows.on = loadFlows(safeStorage, mode);
    lifeFlows.formulas = mode === "science";
    setFlowsOn(lifeFlows.on);
    setFlowsOpen(false);
  }, [mode]);
  const toggleFlows = () => {
    lifeFlows.on = !lifeFlows.on;
    saveFlows(safeStorage, mode, lifeFlows.on);
    setFlowsOn(lifeFlows.on);
  };
  /** «Мягкая погода» of «Чайник»; null until the choice is read, so that a sky chosen to be live is not touched. */
  const [gentle, setGentle] = useState<boolean | null>(null);
  useEffect(() => setGentle(loadGentle(safeStorage)), []);
  const chooseSky = (on: boolean) => {
    saveGentle(safeStorage, on);
    setGentle(on);
  };
  /** The speed of drying, in both screens; null until the choice is read. */
  const [evap, setEvap] = useState<EvapMode | null>(null);
  useEffect(() => setEvap(loadEvaporation(safeStorage)), []);
  /** «★ не стареет», on until the person turns it off. */
  const [ageless, setAgeless] = useState(true);
  useEffect(() => {
    setAgeless(loadAgeless(safeStorage));
    liveAgeless.held = (w) => diary.bodies(w);
  }, []);
  const chooseAgeless = (on: boolean) => {
    saveAgeless(safeStorage, on);
    setAgeless(on);
  };
  const chooseEvap = (mode: EvapMode) => {
    saveEvaporation(safeStorage, mode);
    setEvap(mode);
  };
  const easyToolRef = useRef<EasyTool | null>(null);
  const strokeRef = useRef<Stroke | null>(null);
  const toyHand = useRef(new ToyHand());
  const toyRuns = useRef(false);
  useEffect(() => {
    // both views: a lifted finger, or a second one that starts a pinch, lets the toy go
    const hand = toyHand.current;
    const up = () => hand.release();
    const second = (e: PointerEvent) => {
      if (!e.isPrimary) hand.release();
    };
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    window.addEventListener("blur", up);
    window.addEventListener("pointerdown", second);
    return () => {
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      window.removeEventListener("blur", up);
      window.removeEventListener("pointerdown", second);
    };
  }, []);
  const [worldsOpen, setWorldsOpen] = useState(false);
  const keptRef = useRef<Partial<Record<WorldKind, KeptWorld>>>({});
  const [envTab, setEnvTab] = useState<EnvTab>("medium");
  const [cam, setCam] = useState({ zoom: 1, follow: false, umPerPixel: 0 });
  const [view, setView] = useState<"2d" | "3d">("2d");
  const [show3d, setShow3d] = useState(false);
  const [glOk, setGlOk] = useState(true);
  const [v3, setV3] = useState<View3DState | null>(null);
  const [qualityChoice, setQualityChoice] = useState("auto");
  const [layer, setLayer] = useState(2);
  const [barOpen, setBarOpen] = useState(false);
  const [microscopeOn, setMicroscopeOn] = useState(false);
  const [xrayOn, setXrayOn] = useState(false);
  const [xrayLoss, setXrayLoss] = useState<XrayLoss | null>(null);
  const [xrayPart, setXrayPart] = useState<PartId | null>(null);
  const [xrayPiece, setXrayPiece] = useState<number | null>(null);
  const [xrayCut, setXrayCut] = useState<Cut | null>(null);
  /** How many pieces a part had when a person began to take them: a part that is all gone is not drawn, but still counted. */
  const [xrayWhole, setXrayWhole] = useState<Record<string, number>>({});
  const xrayThing = useXrayThing(worldRef);
  const xrayRef = useRef(false);
  const xrayWatchRef = useRef<XrayWatch | null>(null);
  /** The X-ray switched 3D on by itself, so closing it brings 2D back. */
  const xrayFrom2dRef = useRef(false);
  const openedThingRef = useRef<Thing | null>(null);
  const openThingRef = useRef<(thing: Thing) => void>(() => undefined);
  const xrayTickRef = useRef<() => void>(() => undefined);
  const setXrayRef = useRef<(on: boolean) => void>(() => undefined);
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
  const tapRef = useRef<(hits: Hit[], twice: boolean) => void>(() => {});
  const lastHoverWorldRef = useRef<{ x: number; y: number } | null>(null);
  const refreshCursorPreviewRef = useRef<() => void>(() => {});
  const escapeRef = useRef<() => void>(() => {});
  const [labCell, setLabCell] = useState<CellDetails | null>(null);
  const [sample, setSample] = useState<AtlasEntry | null>(null);
  const uiGateRef = useRef<ThrottleGate | null>(null);
  const camGateRef = useRef<ThrottleGate | null>(null);
  const labBusy = () => runnerRef.current.tookPond || stashRef.current != null;
  /** An experiment, a protocol or a scenario owns the drop. */
  const dropBusy = () => labBusy() || (scenarioRunRef.current != null && !scenarioRunRef.current.settled);
  const living = useLivingDrop({
    worldRef,
    isBusy: labBusy,
    profileId: activeProfileId,
    recordsOpen: activeDrawer === "records",
  });
  const livingTick = living.tick;
  const emotesRef = useRef(new EmoteDirector());
  const [meterOn, setMeterOn] = useState(true);
  const [detailOn, setDetailOn] = useState(false);
  useEffect(() => {
    setMeterOn(loadMeter());
    setDetailOn(loadMeterDetail());
  }, []);
  const getWorld = useCallback(() => worldRef.current, []);
  /** A finger on a cell: it is a tap until it moves. `dx`, `dy`: from the finger to the middle of the cell. */
  const grabDrag = useRef<{ id: number; x: number; y: number; dx: number; dy: number; moved: boolean } | null>(null);
  const mayGrabRef = useRef<() => boolean>(() => false);
  const grabRef = useRef<(id: number, x: number, y: number, zUm?: number) => void>(() => undefined);
  const letGoRef = useRef<() => void>(() => undefined);

  easyRef.current = easy;
  livePace.blood = easy ? EASY_BLOOD_PACE : 1;
  liveSky.gentle = easy && gentle === true;
  // a scenario is told for the water of the model
  const told = scenarioRun !== null && !scenarioRun.settled;
  liveEvaporation.mode = evap && (told ? "normal" : evap);
  liveAgeless.on = ageless && !told;
  const evaporation = { mode: evap ?? "slow", now: evaporationNow(worldRef.current, evap ?? "slow", told), onMode: chooseEvap };
  /** «Дежурный врач»: the case on the screen, if any. It runs at the speed of the model, so that there is time to look. */
  const [duty, setDuty] = useState<Duty | null>(null);
  const dutyRef = useRef(duty);
  dutyRef.current = duty;
  // the flat view draws the bodies of a tight drop larger than life (`bodyScale` in render.ts); the marks go with them
  dropFx.bodyScale = () => (easyRef.current || worldRef.current?.blood ? 1 + 0.75 * Math.min(1, Math.max(0, (3 - getCamera().zoom) / 2)) : 1);
  if (duty) livePace.blood = 1;
  /** A word for the chronicle line, such as why one more portion was refused. */
  const [notice, setNotice] = useState<{ text: string; at: number } | null>(null);
  /** When a touch last asked for the time of a drop that stands; 0 when there is nothing to say. */
  const [pauseAsked, setPauseAsked] = useState(0);
  const pauseCue = pauseAsked > 0 && snap?.paused === true;
  useEffect(() => {
    if (!pauseAsked) return;
    const timer = window.setTimeout(() => setPauseAsked(0), PAUSE_CUE_MS);
    return () => window.clearTimeout(timer);
  }, [pauseAsked]);
  const askForTime = () => setPauseAsked(worldRef.current?.paused ? performance.now() : 0);
  const changeDuty = useCallback((next: Duty | null | ((d: Duty | null) => Duty | null)) => setDuty(next), []);
  const markActed = () => setDuty((d) => (d && !d.s.acted ? { ...d, s: { ...d.s, acted: true } } : d));
  easyToolRef.current = easyTool;
  toolRef.current = tool;
  presetRef.current = PRESET_LIST.find((p) => p.id === preset)?.gene ?? PRESETS.algae;
  eventFilterRef.current = { mode: eventMode, category: eventCategory };
  microscopeRef.current = microscopeOn;
  opticalModeRef.current = opticalMode;
  reticleRef.current = reticleOn;
  pipetteModeRef.current = pipetteMode;
  rackRef.current = rack;
  presetIdRef.current = preset;
  activeDrawerRef.current = activeDrawer;
  shortcutsOpenRef.current = shortcutsOpen;
  hudMenuRef.current = hudMenu;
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
    mode,
    xrayOn,
    intro,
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
    if (easy || worldsOpen || intro || pendingImport != null) return;
    if (shouldAutoStartTour(safeStorage, true)) setTourOpen(true);
  }, [easy, worldsOpen, intro, pendingImport]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    disposedRef.current = false;
    installLakePaint();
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
    setTerms(loadScience(safeStorage));
    const startMode = loadMode(safeStorage);
    setMode(startMode);
    if (startMode === "easy") settleForEasy(world);
    for (const kind of ["water", "blood", "lake"] as const) {
      void loadKept(kind).then((kept) => {
        if (kept) keptRef.current[kind] ??= kept;
      });
    }
    if (gl && loadViewMode() === "3d") setView("3d");
    if (safeStorage.getItem("kaplya-hint") === "1") setHint(false);
    if (
      safeStorage.getItem("kaplya-hint") === "1" &&
      safeStorage.getItem("kaplya-news") !== "1"
    ) {
      setNews(true);
    }
    const expCode = extractShareCodeFromSearch(window.location.search);
    if (!expCode && !worldChosen(safeStorage)) setWorldsOpen(true);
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
    stop2dRef.current = bindCanvas(canvas, world, viewInsets);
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

    let shownKey = "";
    let calmPolls = 0;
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
      // «Чайник» without an open cell shows nothing of the drop but the buttons, and each of those asks for its own
      // `sync`: the whole page is drawn anew about once a second, and at once when one of these changes
      const quiet = easyRef.current && world.selectedId === null && !xrayRef.current && !scenarioRunRef.current && runner.status !== "running";
      const seen = `${world.paused}|${paceOf(world.speed)}|${world.mateId}|${world.highlightLineage}|${world.weather}|${world.blood !== null}|${world.living() >= world.birthCap}`;
      if (!quiet || seen !== shownKey || ++calmPolls >= CALM_POLLS) {
        shownKey = seen;
        calmPolls = 0;
        syncWorldLocal(true);
      }
      livingTick.current();
      if (diary.busy) lifeFlows.watch(world);
      diary.look(world);
      dropFx.mark(diary.marked(), performance.now(), diary.descendants(MAX_KIN));
      if (easyRef.current && !xrayRef.current && !world.paused) for (const e of emotesRef.current.look(world, performance.now())) dropFx.emote(e.cell, e.kind, performance.now());
      xrayTickRef.current();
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
      // the picture that is running writes it piece by piece, so the save does not stop the drop
      softSave.begin(world, (text) => {
        if (stashRef.current) return;
        try {
          localStorage.setItem(SAVE_KEY, text);
        } catch {
          /* quota or private mode */
        }
      });
    }, SAVE_MS);
    const onHide = () => {
      if (document.visibilityState !== "hidden" || stashRef.current) return;
      softSave.cancel();
      world.persist();
    };
    document.addEventListener("visibilitychange", onHide);
    // buttons and sliders may write into the drop directly: they must meet it between two steps, not inside one
    const wholeStep = (e: Event) => {
      if (!(e as KeyboardEvent).repeat) world.finishStep();
    };
    const touches = ["click", "input", "change", "keydown"] as const;
    for (const kind of touches) window.addEventListener(kind, wholeStep, true);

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
        if (speed) tapPace(world, speed);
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
        // the microscope is a panel of «Наука»
        if (!easyRef.current) toggleMicroscopeRef.current();
        return;
      } else if (e.code === "KeyX" && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        setXrayRef.current(!xrayRef.current);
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
          togglePauseWhole(world);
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
      document.removeEventListener("visibilitychange", onHide);
      for (const kind of touches) window.removeEventListener(kind, wholeStep, true);
      softSave.cancel();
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
          onTap: (hits, twice) => tapRef.current(hits, twice),
          getDosePreview: () => {
            if (toolRef.current !== "pipette") return null;
            const load = pipetteLoadRef.current();
            const spread = pipetteDispersionRadiusWorld(world.geometry.footprintRadiusWorld);
            return {
              mode: load.mode,
              tone: load.tone,
              radiusUm: spread * UM_PER_WORLD * (load.reagent?.cells ? 1.5 : 1),
            };
          },
          onPickPart: (part, piece) => {
            setXrayPart(part);
            setXrayPiece(piece);
          },
          onGrab: (id, x, y, zUm) => grabRef.current(id, x, y, zUm),
          onRelease: () => letGoRef.current(),
          mayGrab: () => mayGrabRef.current(),
          getInsets: viewInsets,
          quality: loadQualityChoice() as "auto" | "low" | "medium" | "high",
        });
        mounted.setMicroscope(microscopeRef.current ? opticalModeRef.current : "sky");
        view3dRef.current = mounted;
        if (xrayRef.current) mounted.setXray(true, openedThingRef.current);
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
          stop2dRef.current = bindCanvas(canvas, world, viewInsets);
        }
      }
    };
  }, [view]);

  /** What the pipette holds now. */
  function pipetteLoad() {
    const choice = rackRef.current;
    const item = choice ? reagentById(choice.id) : undefined;
    const wanted = pipetteModeRef.current;
    if (!choice || !item) return { item: undefined, mode: wanted, dose: 0, reagent: null, tone: "#8ce0ff" };
    const mode = deliveriesOf(item).includes(wanted) ? wanted : "spread";
    const dose = clampDose(item, mode, choice.dose);
    const tone = reagentTone(item);
    const reagent = {
      label: reagentName(item, science),
      dose: reagentDose(item, mode, dose, science),
      tone,
      cells: item.kind.type !== "substance",
    };
    return { item, mode, dose, reagent, tone };
  }

  pipetteLoadRef.current = pipetteLoad;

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
    if (got > 0 && at && mode === "spread") splashAt(dropFx, item.kind.type === "cells" ? "seed" : item.id, at.x, at.y, performance.now(), true);
    setRackNote(
      got > 0
        ? `Внесено: ${reagentName(item, science)}, ${reagentDose(item, mode, got, science)}`
        : item.kind.type === "phage"
          ? `${reagentName(item, science)}: некого заражать, рядом нет живых клеток.`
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
    const names = parts.map((label) => {
      const item = REAGENTS.find((r) => r.label === label);
      return item ? reagentName(item, science) : label;
    });
    const title = cocktailText(cocktail, science).label;
    setRackNote(names.length > 0 ? `${title}: ${names.join(", ")}` : `${title}: капля ничего не приняла.`);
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

  function openWaterColors() {
    setFan(null);
    setFlowsOpen(false);
    setActiveDrawer(null);
    // on a phone the card of a cell takes the room of the table
    if (worldRef.current && window.innerWidth < 640) worldRef.current.selectedId = null;
    setWaterOpen(true);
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
    xrayFrom2dRef.current = false;
    if (next === "2d") closeXray();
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

  function dropTool() {
    if (worldRef.current) worldRef.current.mateId = null;
    setTool("watch");
    toolRef.current = "watch";
    setEasyTool(null);
    setRack(null);
    setCursorPreview2D(null);
    sync();
  }

  /** A bubble of the dock was picked: the hand holds it until it is put away. */
  function holdEasy(next: EasyTool | null) {
    objects.clear();
    if (worldRef.current) worldRef.current.selectedId = null;
    if (!next) {
      dropTool();
      return;
    }
    // the transfusion in hand gives the drop its group; the donor starts as the same one, the person may change it
    const world = worldRef.current;
    const pick = next.kind === "clinic" && next.id === "transfusion" && !next.donor && world?.blood ? { ...next, donor: world.typeDrop() ?? undefined } : next;
    setEasyTool(pick);
    setTool("easy");
    applyFollow(false);
    sync();
  }

  function openFan(next: FanId | null) {
    setFan(next);
    // a fan with tools of its own replaces the tool; the weather can be changed with a flask in the hand
    if (next && next !== "weather") dropTool();
    if (next && worldRef.current) worldRef.current.selectedId = null;
    sync();
  }

  function applyEasy(world: World, p: { x: number; y: number }, stroke: boolean) {
    const held = easyToolRef.current;
    const now = performance.now();
    if (!held) return;
    if (!stroke && needsTime(held)) askForTime();
    if (toyHand.current.hold(held, p.x, p.y, now)) {
      driveToy(world);
      return;
    }
    if (stroke && !strokeDue(strokeRef.current, p.x, p.y, now)) return;
    strokeRef.current = { x: p.x, y: p.y, at: now };
    if (held.kind === "toy") {
      if (!touchWithToy(world, held, p, stroke, dropFx, now)) return;
      if (held.id === "laser" && world.blood) markActed();
      living.cue(cueOf(held));
      sync(!stroke);
      return;
    }
    const threat = threatOf(held);
    if (!actWithTool(world, held, { ...p, zUm: show3dRef.current ? world.geometry.heightUm * 0.8 : undefined }, stroke)) {
      const why = threat ? threatRefusal(world, threat) : held.kind === "clinic" && held.id === "wound" && !stroke ? woundRefusal(world, p.x, p.y) : held.kind === "clinic" && held.id === "pollen" && !stroke ? "Пыльцы в капле уже достаточно" : null;
      if (why) setNotice({ text: why, at: now });
      return;
    }
    if (held.kind === "clinic" && !threat && held.id !== "wound" && held.id !== "pollen") markActed();
    splashAt(dropFx, splashOf(held), p.x, p.y, now, !stroke);
    living.cue(cueOf(held));
    sync(!stroke);
  }

  /** The whirl, the magnet and the beam act on every frame until the finger is lifted. */
  function driveToy(world: World) {
    if (toyRuns.current) return;
    toyRuns.current = true;
    const run = () => {
      const held = easyToolRef.current;
      if (!held || worldRef.current !== world || !toyHand.current.frame(world, dropFx, performance.now())) {
        toyHand.current.release();
        toyRuns.current = false;
        sync();
        return;
      }
      living.cue(cueOf(held));
      sync(false);
      requestAnimationFrame(run);
    };
    run();
  }

  function callElement(id: ElementId) {
    const world = worldRef.current;
    if (!world) return;
    applyElement(world, id);
    askForTime();
    if (id === "rain") dropFx.rain(performance.now());
    if (id === "shake") dropFx.shake(performance.now());
    living.cue(id === "shake" ? "shake" : id === "rain" ? "drip" : "click");
    sync();
  }

  function openEntry(entry: SectionEntry) {
    setHudMenu(null);
    if (entry.tool) {
      if (entry.tool === tool) {
        dropTool();
        return;
      }
      if (entry.tool !== "cross" && worldRef.current) worldRef.current.mateId = null;
      setRack(null);
      setTool(entry.tool);
      setActiveDrawer(null);
      sync();
      return;
    }
    if (entry.envTab) setEnvTab(entry.envTab);
    setActiveDrawer(entry.drawer);
  }

  function resetZoom() {
    if (view3dRef.current) {
      view3dRef.current.home();
      setV3(view3dRef.current.state());
      return;
    }
    resetCamera();
    syncCam();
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
    // nothing chosen: the living cell nearest to the middle of the view, so that the lens never opens on empty water
    const chosen = world.find(world.selectedId);
    if (!chosen || chosen.dead) {
      const canvas = view3dRef.current ? null : canvasRef.current;
      const box = canvas?.getBoundingClientRect();
      const middle = canvas && box ? clientToWorld(canvas, box.left + box.width / 2, box.top + box.height / 2) : { x: CX, y: CY };
      // a sleeping cell is pale, so one that is awake is better
      world.selectedId = nearestCell({ orgs: world.orgs.filter((o) => !o.dormant) }, middle.x, middle.y) ?? nearestCell(world, middle.x, middle.y);
      sync();
    }
    if (view3dRef.current) {
      view3dRef.current.focusSelected(true);
      setV3(view3dRef.current.state());
      return;
    }
    const cell = world.find(world.selectedId);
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

  /** Section of the selected cell, or of the nearest one when nothing is selected. The drop is not paused. */
  function openXray(thing: Thing | null = null) {
    const world = worldRef.current;
    if (!world) return;
    if (thing && xrayThing.start(thing)) {
      openedThingRef.current = thing;
      if (!glOk) focusOnWorld(thing.item.x, thing.item.y, Math.max(getCamera().targetZoom, 5), false);
      showXray();
      return;
    }
    xrayThing.stop();
    openedThingRef.current = null;
    const chosen = watchCell(world, world.selectedId);
    if (!chosen) world.selectedId = cellToOpen(world, xrayLoss?.x ?? CX, xrayLoss?.y ?? CY);
    xrayWatchRef.current = chosen ?? watchCell(world, world.selectedId);
    const cell = world.find(world.selectedId);
    if (!glOk && cell) focusOnWorld(cell.x, cell.y, Math.max(getCamera().targetZoom, 5), true);
    showXray();
  }

  function showXray() {
    if (microscopeRef.current) setMicroscopeActive(false);
    xrayRef.current = true;
    setXrayOn(true);
    setXrayLoss(null);
    setHudMenu(null);
    setFan(null);
    objects.clear();
    if (toolRef.current !== "watch") dropTool();
    if (view3dRef.current) {
      view3dRef.current.setXray(true, openedThingRef.current);
      setV3(view3dRef.current.state());
    } else if (glOk) {
      xrayFrom2dRef.current = true;
      setView("3d");
    }
    sync();
  }

  openThingRef.current = openXray;

  const objects = useObjectPick(worldRef, { openCell: () => openXray(), openThing: openXray, changed: sync });
  /** A tap with an empty hand: with the X-ray open it moves the section to what was touched. */
  function tapObjects(hits: Hit[], twice: boolean) {
    const world = worldRef.current;
    if (world && easy && fan === "peek" && !xrayRef.current) {
      const best = xrayTap(hits, null);
      if (best?.type === "cell") world.selectedId = best.id;
      if (best) openXray(best.type === "thing" ? best.thing : null);
      return;
    }
    // the playful screen never asks «which one»: the best living thing under the finger is taken
    if (!world || !xrayRef.current) return objects.tap(easy ? hits.filter((h) => h.target.type !== "speck").slice(0, 1) : hits, twice);
    const next = xrayTap(hits, xrayThing.open ? null : world.selectedId);
    if (!next) return;
    if (next.type === "thing") openXray(next.thing);
    else {
      world.selectedId = next.id;
      openXray();
    }
  }

  tapRef.current = tapObjects;

  /** Objects under a point of the flat view. */
  function hits2D(clientX: number, clientY: number): Hit[] {
    const canvas = canvasRef.current;
    const world = worldRef.current;
    if (!canvas || !world) return [];
    const p = clientToWorld(canvas, clientX, clientY);
    return hitsAt(world, p.x, p.y, clientToWorld(canvas, clientX + 1, clientY).x - p.x, placeOf, (m) => placeOfSpeck(world, m));
  }

  function stepXray(dir: 1 | -1) {
    const world = worldRef.current;
    if (!world) return;
    if (xrayThing.open) openXray(stepThing(world, xrayThing.open.thing, dir));
    else {
      world.selectedId = stepCell(world, world.selectedId, dir);
      openXray();
    }
  }

  /** The next object after one that is gone: the cell it became, another of its kind, or a cell. */
  function nextInXray() {
    const world = worldRef.current;
    const opened = xrayThing.open;
    if (!world) return;
    const group = xrayThing.group();
    const cellId = opened?.gone?.cellId ?? null;
    if (cellId == null && group) openXray(xrayThing.find(group));
    else {
      world.selectedId = cellId;
      openXray();
    }
  }

  function closeXray() {
    if (!xrayRef.current) return;
    xrayThing.stop();
    openedThingRef.current = null;
    xrayRef.current = false;
    xrayWatchRef.current = null;
    setXrayOn(false);
    setXrayLoss(null);
    view3dRef.current?.setXray(false);
    if (xrayFrom2dRef.current) setView("2d");
    xrayFrom2dRef.current = false;
  }

  setXrayRef.current = (on) => (on ? openXray() : closeXray());

  xrayTickRef.current = () => {
    const world = worldRef.current;
    if (!world || !xrayRef.current) return;
    const end = xrayThing.tick(science, glOk);
    if (end === "reloaded") {
      closeXray();
      return;
    }
    if (end) view3dRef.current?.endXrayThing(end);
    if (xrayThing.isOpen()) return;
    const watch = xrayWatchRef.current;
    const now = watchCell(world, world.selectedId);
    if (now) {
      xrayWatchRef.current = now;
      if (xrayLoss) setXrayLoss(null);
      return;
    }
    // closed card or a loaded drop: nothing to show any more
    if (world.selectedId == null) {
      closeXray();
      return;
    }
    if (!watch || xrayLoss) return;
    const cause = deathReason(world, watch);
    setXrayLoss({ name: watch.name, reason: cutDeath(watch.cell) ?? (cause ? reasonText(cause, science) : null), x: watch.x, y: watch.y });
  };

  function setMicroscopeActive(nextOn: boolean) {
    if (nextOn) closeXray();
    setMicroscopeOn(nextOn);
    microscopeRef.current = nextOn;
    applyOptical(nextOn, opticalModeRef.current, reticleRef.current);
    if (nextOn) focusMicroscopeTarget();
  }

  /** The person closes the lens: the view goes back to the whole drop. */
  function toggleMicroscope(nextOn: boolean) {
    setMicroscopeActive(nextOn);
    if (nextOn) return;
    applyFollow(false);
    resetZoom();
  }

  toggleMicroscopeRef.current = () => {
    toggleMicroscope(!microscopeRef.current);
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
    const cursor = buildCursorPreview2D({
      tool: toolRef.current,
      x: hover.x,
      y: hover.y,
      footprintRadiusWorld: world.geometry.footprintRadiusWorld,
      membraneRadius0: world.membraneRadius(0),
      // the pipette is always loaded from the rack; these two are the fallback of the pure function
      pipetteId: "phosphate",
      pipetteDoseIndex: 1,
      pipetteMode: load.mode,
      reagent: load.reagent,
      presetLabel: activePreset?.label ?? "Штамм",
      presetGene: activePreset?.gene ?? PRESETS.algae,
      mate: mateOrg && !mateOrg.dead ? { x: mateOrg.x, y: mateOrg.y, name: mateName } : null,
    });
    if (cursor?.kind === "pipette" && !science) cursor.sublabel = deliveryName(load.mode).toLowerCase();
    if (cursor) {
      if (cursor.label) cursor.label = tr(cursor.label);
      if (cursor.sublabel) cursor.sublabel = tr(cursor.sublabel);
    }
    setCursorPreview2D(cursor);
  };

  const listed = useXrayList(xrayOn && !glOk, cellDetails, xrayThing.open?.thing ?? null, worldRef.current);
  const xrayParts = glOk ? (v3?.xrayParts ?? []) : listed.parts;
  const xrayPieces = glOk ? (v3?.xrayPieces ?? {}) : listed.pieces;
  useEffect(() => {
    setXrayPart(null);
    setXrayPiece(null);
    setXrayCut(null);
  }, [xrayOn, cellDetails?.id, xrayThing.open?.thing]);

  useEffect(() => {
    refreshCursorPreviewRef.current();
  }, [tool, pipetteMode, rack, preset, snap?.mateId, show3d, science]);

  escapeRef.current = () => {
    if (worldsOpen) {
      if (worldChosen(safeStorage)) setWorldsOpen(false);
      return;
    }
    if (easy && fan && toolRef.current === "watch") {
      setFan(null);
      return;
    }
    if (pendingImportRef.current) {
      if (pendingImportRef.current.fromUrl) clearExpQueryParam();
      setPendingImport(null);
      return;
    }
    if (tourOpenRef.current) {
      saveTourRecord(safeStorage, "skipped");
      setTourOpen(false);
      return;
    }
    if (hudMenuRef.current && !shortcutsOpenRef.current) {
      setHudMenu(null);
      return;
    }
    if (objects.busy && !activeDrawerRef.current && !xrayRef.current) {
      objects.clear();
      return;
    }
    const world = worldRef.current;
    const action = resolveEscapeAction({
      shortcutsOpen: shortcutsOpenRef.current,
      activeDrawer: activeDrawerRef.current,
      xrayOn: xrayRef.current,
      microscopeOn: microscopeRef.current,
      tool: toolRef.current,
      hasMate: world?.mateId != null,
      hasSelection: world?.selectedId != null,
    });
    if (action === "close-shortcuts") {
      setShortcutsOpen(false);
    } else if (action === "close-drawer") {
      setActiveDrawer(null);
    } else if (action === "exit-xray") {
      closeXray();
    } else if (action === "exit-microscope") {
      toggleMicroscope(false);
    } else if (action === "reset-tool") {
      dropTool();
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
    // the tools of «Чайник» know themselves in which drop they act
    if (current === "easy") {
      applyEasy(world, p, fromMove);
      return;
    }
    // the water tools do not act in a drop of plasma: nothing is poured, sown or lit there
    if (world.blood) return;
    if (!fromMove && current !== "watch") askForTime();
    if (current === "light") world.moveLight(p.x, p.y);
    else if (current === "nutrient") world.dropNutrients(p.x, p.y);
    else if (current === "toxin") world.dropToxin(p.x, p.y);
    else if (fromMove) return;
    else if (current === "pipette" && rackRef.current) {
      dispenseReagent(rackRef.current, p);
      return;
    } else if (current === "seed") world.sow(presetRef.current, p.x, p.y);
    else if (current === "favor") world.favorAt(p.x, p.y);
    else if (current === "cross") world.crossAt(p.x, p.y);
    sync(!fromMove);
  }
  applyRef.current = apply;

  /** With an empty hand in «Чайник» a cell can be picked up and carried. Never during a laboratory run or over a section. */
  const mayGrab = () => easy && toolRef.current === "watch" && fan !== "peek" && !xrayRef.current && !labBusy();
  mayGrabRef.current = mayGrab;

  /** Picks the cell up on the first call and carries it on the next ones. */
  function carry(id: number, x: number, y: number, zUm?: number) {
    const world = worldRef.current;
    if (!world) return;
    if (cellHand.id !== id) {
      if (!cellHand.take(world, id)) return;
      if (follow) applyFollow(false);
      // an open card shows the cell that is in the hand
      if (world.selectedId !== null) world.selectedId = id;
      living.cue("click");
      const keep = () => {
        // the drop goes on around the hand, so the cell is put back under the finger on every frame
        if (cellHand.id !== null && worldRef.current === world && cellHand.hold(world)) requestAnimationFrame(keep);
      };
      requestAnimationFrame(keep);
    }
    cellHand.to(x, y, zUm);
    cellHand.hold(world);
  }
  grabRef.current = carry;

  function letGo() {
    const world = worldRef.current;
    if (!world || cellHand.drop(world) === null) return;
    carryHintDone(safeStorage);
    living.cue("drip");
    sync();
  }
  letGoRef.current = letGo;

  function onPointerDown(e: React.PointerEvent<HTMLCanvasElement>) {
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    e.currentTarget.setPointerCapture(e.pointerId);
    if (pointers.current.size >= 2) {
      letGo();
      grabDrag.current = null;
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
    // on the body itself or beside a small one; the rest of the view still moves the picture
    const cell = mayGrab() ? worldRef.current?.find(cellUnder(hits2D(e.clientX, e.clientY))) : null;
    if (cell) {
      grabDrag.current = { id: cell.id, x: e.clientX, y: e.clientY, dx: cell.x - p.x, dy: cell.y - p.y, moved: false };
      panDrag.current = null;
      watchDrag.current = null;
      dragRef.current = "watch";
      return;
    }
    if (toolRef.current === "watch" && (camNow.zoom > 1.005 || camNow.targetZoom > 1.005)) {
      watchDrag.current = { x: e.clientX, y: e.clientY, moved: false };
      panDrag.current = null;
      dragRef.current = "watch";
      return;
    }
    panDrag.current = null;
    watchDrag.current = null;
    dragRef.current = toolRef.current;
    if (toolRef.current === "watch") tapObjects(hits2D(e.clientX, e.clientY), false);
    else apply(p, false);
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
    const held = grabDrag.current;
    if (held) {
      if (!held.moved && Math.hypot(e.clientX - held.x, e.clientY - held.y) < 6) return;
      held.moved = true;
      const p = point(e);
      if (p) carry(held.id, p.x + held.dx, p.y + held.dy);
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
    const held = grabDrag.current;
    grabDrag.current = null;
    if (held?.moved) letGo();
    else if (held && selectIfTap) tapObjects(hits2D(e.clientX, e.clientY), false);
    if (selectIfTap && wasWatch && !wasWatch.moved) {
      tapObjects(hits2D(e.clientX, e.clientY), false);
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
    // over a section the first tap has already moved it
    if (!xrayRef.current) objects.tap(hits2D(e.clientX, e.clientY), true);
  }

  function updateVolumeUl(nextUl: number, conserve: boolean) {
    const world = worldRef.current;
    if (!world || world.blood) return;
    const scale = radiusScaleForVolumeUl(nextUl, world.droplet.contactAngle);
    world.adoptVolume(scale, conserve);
    world.holdSky("vol");
    sync();
  }

  function handleChangeSubstrate(nextId: SubstrateId) {
    const world = worldRef.current;
    if (!world || world.blood) return;
    applySubstrate(world, nextId);
    sync(true);
  }

  function handleToggleVolumeHold(hold: boolean) {
    const world = worldRef.current;
    if (!world || world.blood) return;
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
    if (kindOf(world) !== kindOfProfile(sc.profile)) keepWorld();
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

  /** Crossing between water and blood starts a new drop, so the one that is left is saved first. */
  function keepWorld() {
    const world = worldRef.current;
    if (!world) return;
    const kind = kindOf(world);
    const kept = { raw: stashRef.current ?? JSON.stringify(world.capture()), profileId: activeProfileId };
    keptRef.current[kind] = kept;
    void saveKept(kind, kept);
  }

  /** One tap between the two worlds: the other drop comes back exactly as it was left. */
  function chooseWorld(kind: WorldKind) {
    const world = worldRef.current;
    saveWorld(safeStorage, kind);
    setWorldsOpen(false);
    askForTime();
    if (!world || kindOf(world) === kind) return;
    closeXray();
    objects.clear();
    dropTool();
    setFan(null);
    setActiveDrawer(null);
    const kept = keptRef.current[kind];
    leaveLab();
    keepingPace(world, () => {
      if (!kept) {
        handleApplyProfile(HOME_PROFILE[kind], { resetCommunity: true });
        return;
      }
      keepWorld();
      stashRef.current = null;
      if (world.applyCapture(kept.raw)) {
        if (world.blood) world.experimentHold = false;
        setActiveProfileId(kept.profileId as EnvironmentProfileId | null);
      } else applyEnvironmentProfile(world, HOME_PROFILE[kind], { resetCommunity: true });
    });
    dropFx.clear();
    world.selectedId = null;
    if (easy) settleForEasy(world);
    // the timer saves every few seconds: a reload right after the switch must find this drop, not the one that was left
    softSave.cancel();
    if (!stashRef.current) world.persist();
    resetZoom();
    sync(true);
  }

  /** The playful screen has no layers, no microscope and no lab protocol, so nothing of them stays on. */
  function settleForEasy(world: World) {
    if (world.fieldView != null) world.setFieldView(null);
    world.highlightLineage = null;
    if (world.mode === "laboratory" && !world.blood) world.setMode("sandbox");
  }

  function changeMode(next: UiMode) {
    saveMode(safeStorage, next);
    setMode(next);
    setHudMenu(null);
    setFan(null);
    setActiveDrawer(null);
    setTourOpen(false);
    objects.clear();
    dropTool();
    const world = worldRef.current;
    if (next === "easy" && world) {
      if (microscopeRef.current) setMicroscopeActive(false);
      if (world.mode === "laboratory" && !world.blood) handleModeChange("sandbox");
      settleForEasy(world);
      // the playful screen opens on the whole drop, not on the last thing under the lens
      applyFollow(false);
      resetZoom();
    }
    sync(true);
  }

  /** A lab run gives the drop back before another drop takes its place. */
  function leaveLab() {
    handleStopScenario();
    if (runnerRef.current.status !== "idle" || stashRef.current) {
      runnerRef.current.stop();
      runnerRef.current.tookPond = false;
      setLabNote("");
    }
    // the lab steps a drop that stands: the pause of the person is the one the drop had before
    if (stashRef.current && worldRef.current) worldRef.current.paused = (JSON.parse(stashRef.current) as { paused?: boolean }).paused === true;
  }

  function handleApplyProfile(
    profileId: EnvironmentProfileId,
    opts: { resetCommunity: boolean; pondSubmode?: PondSubmode },
  ) {
    const world = worldRef.current;
    if (!world) return;
    leaveLab();
    if (kindOf(world) !== kindOfProfile(profileId)) keepWorld();
    stashRef.current = null;
    // another drop does not start the time of a person who has stopped it
    const res = keepingPace(world, () => applyEnvironmentProfile(world, profileId, opts));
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

  function handleBloodScenario(id: BloodScenarioId) {
    const world = worldRef.current;
    if (!world) return;
    leaveLab();
    if (!world.blood) keepWorld();
    stashRef.current = null;
    keepingPace(world, () => startBlood(world, id));
    setActiveProfileId("plasma");
    sync(true);
  }

  /** A new smear of a body with these traits (A073–A076), with the threats of a preset on it. */
  function handleNewBody(traits: TraitChoice, threats: readonly DiseaseId[] = []) {
    const world = worldRef.current;
    if (!world?.blood) return;
    leaveLab();
    stashRef.current = null;
    closeXray();
    objects.clear();
    keepingPace(world, () => startBlood(world, "healthy", traits, threats));
    dropFx.clear();
    setActiveProfileId("plasma");
    sync(true);
  }

  /** A new unknown smear: the plasma on the screen is replaced by the drop of the case, which stands paused. */
  function startDutyCase() {
    const world = worldRef.current;
    if (!world?.blood) return;
    leaveLab();
    stashRef.current = null;
    // the number is the whole case: the next one follows the one on the screen
    const c = dutyCase(dutyRef.current ? dutyRef.current.c.seed + 1 : Date.now() % 10000);
    closeXray();
    objects.clear();
    holdEasy(null);
    setFan(null);
    world.applyCapture(buildCase(c));
    dropFx.clear();
    setActiveProfileId("plasma");
    setDuty({ c, s: startCase(readCase(world, c)), revealed: false, drop: world.blood! });
    sync(true);
  }

  function handleModeChange(nextMode: "sandbox" | "laboratory") {
    const pond = worldRef.current;
    if (!pond) return;
    if (nextMode === "sandbox") {
      const raw = stashRef.current;
      if (raw) {
        // the drop comes back with the pause it had before the lab took it
        pond.applyCapture(raw);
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
        // the drop of another world is put away before the new seed washes it out
      if (kindOf(world) !== kindOfProfile(payload.ref as EnvironmentProfileId)) keepWorld();
      world.reseed(payload.seed);
        setWorldSeed(payload.seed);
        setShareSeedInput(payload.seed);
      }
      handleApplyProfile(payload.ref as EnvironmentProfileId, {
        resetCommunity: true,
        pondSubmode: payload.pondSubmode,
      });
      if (!world.blood && payload.substrate && payload.substrate !== world.substrate) {
        applySubstrate(world, payload.substrate);
      }
      if (typeof payload.volumeUl === "number") {
        updateVolumeUl(payload.volumeUl, true);
      }
      if (!world.blood && typeof payload.volumeHeld === "boolean") {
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
  const toolLabel = (() => {
    const item = rack ? reagentById(rack.id) : undefined;
    const info = TOOLS.find((t) => t.id === tool);
    if (tool === "pipette" && rack && item) {
      const mode = deliveriesOf(item).includes(pipetteMode) ? pipetteMode : "spread";
      return `${reagentName(item, science)} · ${reagentDose(item, mode, clampDose(item, mode, rack.dose), science)}: коснитесь капли`;
    }
    if (tool === "cross" && snap?.mateId) return "Скрестить: теперь коснитесь второй клетки";
    return info ? `${info.label}: ${info.hint}` : "";
  })();

  const xrayTitle = easy && xrayOn ? easyXrayTitle(cellDetails, xrayThing.open, xrayLoss) : null;
  const xrayText = easy && xrayOn && xrayPart && worldRef.current ? easyPartText(worldRef.current, xrayPart, cellDetails, xrayThing.open?.facts ?? null) : null;
  /** The opened living cell on which the person may operate; the samples of the atlas and the things never come here. */
  const patient = easy && xrayOn && !xrayThing.open ? cellDetails : null;
  const pieces = (part: PartId) => (patient && worldRef.current ? piecesOf(worldRef.current, patient.id, part, xrayPieces[part] ?? xrayWhole[`${patient.id}:${part}`]) : null);
  const partPieces = xrayPart ? pieces(xrayPart) : null;
  /** The piece that is lit and that the button takes. */
  const piece = patient && xrayPart && partPieces && worldRef.current ? litPiece(worldRef.current, patient.id, xrayPart, partPieces.of, xrayPiece) : null;
  // a sample of the atlas lights the touched piece; in «Наука» a part is always shown as a whole
  const shownPiece = partPieces ? piece : easy ? xrayPiece : null;
  useEffect(() => {
    view3dRef.current?.setXrayPart(xrayPart, shownPiece);
  }, [xrayPart, shownPiece]);
  const cutPart = (part: PartId, act?: Act) => {
    if (!patient || !worldRef.current) return;
    const now = act ? pieces(part) : null;
    const cut = act && now ? operatePiece(worldRef.current, patient.id, part, act, piece, now.of) : operate(worldRef.current, patient.id, part);
    if (now) setXrayWhole((all) => ({ ...all, [`${patient.id}:${part}`]: now.of }));
    // the next piece along is lit after this one; viruses have no places to keep
    setXrayPiece(part === "viruses" ? null : piece);
    setXrayCut(cut);
    if (cut.ok) living.cue("pop");
    sync();
  };
  /** The test strip, the rhythm and the case of the plasma; both modes show it, only «Чайник» starts a case. */
  const bloodHud = (
    <BloodHud
      getWorld={getWorld}
      duty={duty}
      aside={easyTool !== null}
      onDuty={changeDuty}
      onBody={handleNewBody}
      onCase={easy ? startDutyCase : null}
      onEndCase={() => setDuty(null)}
      onRun={() => {
        if (!worldRef.current) return;
        togglePauseWhole(worldRef.current);
        sync(true);
      }}
    />
  );

  const dockShared = {
    fan,
    onFan: openFan,
    hint:
      easyTool || fan === "peek" ? (
        <div className="kaplya-panel pointer-events-auto flex max-w-full items-center gap-1 py-1 pl-4 pr-1 text-sm font-medium text-white" role="status">
          {easyTool ? <ToolHint tool={easyTool} blood={kind === "blood"} onSide={(alt) => easyTool.kind === "toy" && holdEasy({ ...easyTool, alt })} group={worldRef.current?.blood?.groups?.own ?? null} onDonor={(donor) => easyTool.kind === "clinic" && holdEasy({ ...easyTool, donor })} /> : "Нажмите на любую клетку"}
          <Bubble
            size="sm"
            tone="#24515f"
            icon="close"
            label="Убрать инструмент"
            onClick={() => {
              setFan(null);
              dropTool();
            }}
          />
        </div>
      ) : null,
    peek: {
      onNearest: () => openXray(),
      onAtlas: () => setAtlasOpen(true),
      atlasLabel: kind === "blood" ? "Атлас крови" : "Атлас",
    },
    onClick: () => living.cue("click"),
  };
  const cellTitle = cellDetails ? ((kind === "blood" && worldRef.current ? bloodLineageName(worldRef.current, cellDetails.lineageId, !easy) : null) ?? cellDetails.name) : "";
  const objectsOpen = objects.busy && !cellDetails && tool === "watch" && !xrayOn && activeDrawer == null;
  const wholeButton =
    easy && !xrayOn && isAway({ follow, zoom: zoomValue }) ? (
      <Bubble
        tone="#2b7f97"
        icon="whole"
        label="Вся капля"
        caption="Вся капля"
        onClick={() => {
          toyHand.current.release();
          applyFollow(false);
          resetZoom();
        }}
      />
    ) : null;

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
        {easy ? (
          <TopArc
            containerRef={topRef}
            snap={snap}
            world={kind}
            onWorld={chooseWorld}
            onMode={changeMode}
            onTogglePause={() => {
              if (worldRef.current) togglePauseWhole(worldRef.current);
              sync();
            }}
            onSetSpeed={(speed) => {
              if (worldRef.current) tapPace(worldRef.current, speed);
              sync();
            }}
            view={view}
            glOk={glOk}
            onChooseView={chooseView}
            soundOn={living.soundOn}
            onToggleSound={living.toggleSound}
            onWorlds={() => setWorldsOpen(true)}
            onHelp={() => setShortcutsOpen(true)}
            onFeedback={() => setAbout("feedback")}
            crowded={xrayOn}
            nudge={pauseCue}
          />
        ) : (
        <TopHud
          containerRef={topRef}
          switches={
            <>
              <WorldSwitch world={kind} onWorld={chooseWorld} />
              <ModeSwitch mode={mode} onMode={changeMode} />
              <span className="max-xl:hidden">
                <LangSwitch small />
              </span>
              <Bubble size="sm" tone="#24515f" icon={living.soundOn ? "soundOn" : "soundOff"} label={living.soundOn ? "Выключить звук" : "Включить звук"} pressed={living.soundOn} onClick={living.toggleSound} />
            </>
          }
          snap={snap}
          nudge={pauseCue}
          menu={hudMenu}
          onMenu={setHudMenu}
          onTogglePause={() => {
            if (worldRef.current) togglePauseWhole(worldRef.current);
            sync();
          }}
          onSetSpeed={(speed, half) => {
            if (worldRef.current) setPace(worldRef.current, speed, half);
            sync();
          }}
          view={view}
          glOk={glOk}
          onChooseView={chooseView}
          layersOn={microscopeOn || snap?.fieldView != null}
          xrayOn={xrayOn}
          microscopeOn={microscopeOn}
          onToggleXray={() => (xrayOn ? closeXray() : openXray())}
          shortcutsOpen={shortcutsOpen}
          onToggleShortcuts={() => {
            setHudMenu(null);
            setShortcutsOpen((prev) => !prev);
          }}
          onFeedback={() => setAbout("feedback")}
          layersSlot={
            <LayersPanel
              view={snap?.fieldView ?? null}
              flows={kind !== "blood" ? { on: flowsOn, toggle: toggleFlows } : null}
              onWaterColors={
                kind !== "blood"
                  ? () => {
                      setHudMenu(null);
                      openWaterColors();
                    }
                  : null
              }
              onView={(next) => {
                worldRef.current?.setFieldView(next);
                sync();
              }}
              microscopeOn={microscopeOn}
              onToggleMicroscope={() => {
                toggleMicroscope(!microscopeOn);
                setHudMenu(null);
              }}
              onResetZoom={resetZoom}
              glOk={glOk}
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
                      closeXray();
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
            />
          }
        />
        )}

        <div className={`relative flex-1 ${microscopeOn ? "min-h-fit" : "min-h-12"} ${activeDrawer != null ? "short:hidden" : ""}`}>
          {!xrayOn && hudMenu === null ? (
            <div
              ref={pillRef}
              className={`pointer-events-none z-10 flex flex-col items-center gap-1.5 px-2 ${microscopeOn ? "relative py-1 short:hidden" : `absolute inset-x-0 top-1.5 ${easy ? "short:items-end short:px-3" : "short:items-start"}`} ${detailOn && !microscopeOn ? (easy ? "max-sm:px-14" : "max-sm:pr-14") : ""}`}
            >
              {pauseCue ? (
                <PauseCue
                  onRun={() => {
                    if (worldRef.current?.paused) togglePauseWhole(worldRef.current);
                    setPauseAsked(0);
                    sync();
                  }}
                />
              ) : meterOn ? (
                <LifePill getWorld={getWorld} detail={detailOn} shelf={fan !== null} />
              ) : null}
            </div>
          ) : null}
          {easy && !xrayOn && !microscopeOn && hudMenu === null ? (
            <DropPulse
              getWorld={getWorld}
              busy={fan !== null}
              onOpen={() => {
                setFan(null);
                setWaterOpen(false);
              }}
              onWater={openWaterColors}
              below={kind === "blood" && fan === null ? bloodHud : null}
              compact={kind === "blood"}
            >
              {kind !== "blood" ? (
                <FlowsButton
                  on={flowsOn}
                  onToggle={toggleFlows}
                  open={flowsOpen && fan === null}
                  hidden={fan !== null}
                  onOpen={(next) => {
                    if (next) setFan(null);
                    setFlowsOpen(next);
                  }}
                />
              ) : null}
            </DropPulse>
          ) : null}
          {!xrayOn && !microscopeOn && hudMenu === null ? (
            <FavoritesDock
              getWorld={getWorld}
              selected={cellDetails?.id ?? null}
              busy={fan !== null}
              low={kind === "blood"}
              aside={cellDetails ? (easy ? "bottom" : "top") : undefined}
              ageless={ageless}
              onAgeless={chooseAgeless}
              onPick={(id) => {
                const world = worldRef.current;
                if (!world) return;
                world.selectedId = id;
                sync();
                applyFollow(true);
              }}
            />
          ) : null}
          {waterOpen && kind !== "blood" && !xrayOn && !microscopeOn && hudMenu === null && fan === null ? <WaterColors getWorld={getWorld} flat={!show3d} science={!easy} onClose={closeWaterColors} /> : null}
          {!easy && kind === "blood" && !xrayOn && !microscopeOn && hudMenu === null && activeDrawer == null ? <div className="pointer-events-none absolute left-2 top-10 z-10">{bloodHud}</div> : null}
          {kind === "blood" && !xrayOn && !microscopeOn && hudMenu === null && fan === null ? <BloodChronicle getWorld={getWorld} blind={duty !== null && !duty.revealed} notice={notice} /> : null}
          {xrayOn && xrayTitle ? (
            <div ref={xrayBarRef} className="px-1.5 pt-1.5 sm:px-3">
              <EasyXrayBar {...xrayTitle} onNext={nextInXray} onStep={stepXray} onClose={closeXray} />
            </div>
          ) : null}
          {xrayOn && !easy ? (
            <div ref={xrayBarRef} className="px-1.5 sm:px-3">
              <XrayBar
                cell={cellDetails}
                gone={xrayLoss satisfies XrayGone | null}
                kind={v3?.xrayKind ?? "rod"}
                thing={xrayThing.open}
                counts={xrayThing.counts}
                rank={worldRef.current ? (xrayThing.open ? rankThing(worldRef.current, xrayThing.open.thing) : rankCell(worldRef.current, cellDetails?.id ?? null)) : null}
                onPick={(g) => (g === "cell" ? openXray() : openXray(xrayThing.find(g)))}
                onNext={nextInXray}
                onStep={stepXray}
                onStand={!glOk && cellDetails ? () => setLabCell(cellDetails) : undefined}
                onClose={closeXray}
              />
            </div>
          ) : null}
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
            onClose={() => toggleMicroscope(false)}
            barRef={lensBarRef}
            insets={viewInsets()}
          />
        </div>

        <div className={`pointer-events-none flex shrink-0 justify-end px-3 pb-1 ${activeDrawer != null || microscopeOn ? "short:hidden" : ""} ${cellDetails || xrayThing.open || objectsOpen ? "sm:pr-[24rem]" : ""}`}>
          {easy ? (
            // an open fan covers this corner: the button waits for its end and comes back to the same place
            fan === null ? wholeButton : null
          ) : (
          <CameraHud
            show3d={show3d}
            section={xrayOn}
            outOfScale={xrayThing.open !== null}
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
            onResetZoom={resetZoom}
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
          )}
        </div>

        <div
          ref={botRef}
          className={`flex min-h-0 flex-col gap-1.5 p-1.5 sm:p-3 ${activeDrawer != null ? "max-h-[52%] sm:max-h-[72%]" : easy && cellDetails && !xrayOn && !intro ? "max-h-[max(45%,23.5rem)] short:max-h-[70%] sm:max-h-[70%]" : (cellDetails || objects.busy) && !xrayOn && !intro ? "max-h-[45%] sm:max-h-[70%]" : "max-h-[70%]"}`}
        >
          {/* wide screens: a column at the left, so that the drop keeps its size and its place */}
          <div className={`mx-auto flex min-h-0 w-full max-w-2xl flex-col gap-1.5 lg:absolute lg:bottom-[5.5rem] lg:left-3 lg:w-[26rem] ${microscopeOn ? "lg:max-h-[calc(100dvh-19.5rem)]" : "lg:max-h-[calc(100dvh-13rem)]"}`}>
            <SectionTabs
              tool={tool}
              activeDrawer={activeDrawer}
              envTab={envTab}
              eventCount={eventFeed.length}
              scenarioActive={scenarioRun != null}
              blood={kind === "blood"}
              onEntry={openEntry}
            />
          <div className="pointer-events-auto flex min-h-0 flex-col gap-1.5 overflow-y-auto overscroll-contain empty:hidden">
            {counts && counts.total === 0 ? (
              <p className="rounded-2xl border border-line bg-ink-2/95 px-3 py-2 text-sm text-mist">
                Капля пуста. Посейте жизнь или начните заново.
              </p>
            ) : null}

            {intro === "hint" && activeDrawer == null ? (
              <div className="flex min-h-0 flex-col rounded-2xl border border-line bg-ink-2/95 p-4">
                <p className="font-display text-xl leading-tight">Одна капля. Целый мир.</p>
                <p className="mt-2 min-h-0 overflow-y-auto text-sm leading-relaxed text-muted">
                  Свет и минералы кормят зелёных, они роняют нектар. Планктон цветёт у луча — его
                  пьёт сито. Пастухи ходят стаями, медузы заманивают и жалят, паразиты садятся на
                  крупных. Споры уносят потомство, соседи скрещиваются, а чужой ген иногда переходит
                  через ДНК, мостик, вирус или пузырёк: «Клетки», затем «Обмен генами».
                </p>
                <button
                  type="button"
                  className="mt-3 h-10 shrink-0 self-start rounded-full bg-biolume px-4 text-sm font-medium text-biolume-ink"
                  onClick={() => {
                    safeStorage.setItem("kaplya-hint", "1");
                    setHint(false);
                  }}
                >
                  Смотреть
                </button>
              </div>
            ) : null}

            {intro === "news" && activeDrawer == null ? (
              <div className="flex min-h-0 flex-col rounded-2xl border border-line bg-ink-2/95 p-4">
                <p className="font-display text-xl leading-tight">Капля стала гуще</p>
                <p className="mt-2 min-h-0 overflow-y-auto text-sm leading-relaxed text-muted">
                  Новая еда: планктон, нектар и споры. Новые жители: медузы, паразиты, стаи и те, кто
                  процеживает воду или пьёт нектар. Соседи скрещиваются, споры ложатся на дно, в мороз
                  и засуху клетка засыпает.
                </p>
                <button
                  type="button"
                  className="mt-3 h-10 shrink-0 self-start rounded-full bg-biolume px-4 text-sm font-medium text-biolume-ink"
                  onClick={() => {
                    safeStorage.setItem("kaplya-news", "1");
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
                className="flex items-center justify-between gap-2 rounded-2xl border border-coral/45 bg-ink-2/95 px-3 py-2 text-xs text-coral"
              >
                <span>{plainText(importNotice, science)}</span>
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

            {!easy && scenarioRun && scenarioProgress && activeDrawer !== "scenarios" ? (
              <ScenarioBanner
                run={scenarioRun}
                progress={scenarioProgress}
                onOpenPanel={() => setActiveDrawer("scenarios")}
                onRestart={() => handleStartScenario(scenarioRun.scenarioId, scenarioRun.seed)}
                onStop={handleStopScenario}
              />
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

            {activeDrawer === "reagents" && worldRef.current?.blood ? (
              <BloodSubstances
                world={worldRef.current}
                inCase={duty !== null}
                onChanged={() => {
                  markActed();
                  sync();
                }}
                onClose={() => setActiveDrawer(null)}
              />
            ) : null}

            {activeDrawer === "reagents" && snap && !worldRef.current?.blood ? (
              <ReagentRack
                choice={rack}
                mode={pipetteMode}
                readout={
                  science
                    ? `Сейчас в капле: pH ${num(snap.medium.pH, 1)} · O₂ ${num(snap.medium.oxygen, 2)} · ${snap.counts.total} кл.`
                    : `Сейчас: ${acidityName(snap.medium.pH, false)}, кислород ${num(snap.medium.oxygen, 2)}`
                }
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

            {activeDrawer === "droplet" && dropletGeom && worldRef.current?.blood ? (
              <p className="rounded-2xl border border-line bg-ink-2/95 p-3 text-xs text-muted">Размер и подложка капли крови не меняются. Переключите мир на «Вода», чтобы менять их.</p>
            ) : null}

            {activeDrawer === "droplet" && dropletGeom && !worldRef.current?.blood ? (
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
                onBlood={kind === "blood" ? handleBloodScenario : undefined}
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
              <SpeciesDrawer
                nameOf={(id) => (worldRef.current ? bloodLineageName(worldRef.current, id, science) : null)}
                families={worldRef.current ? bloodFamilies(worldRef.current, snap.lineages, science) : null}
                snap={snap}
                atlas={
                  worldRef.current
                    ? {
                        world: worldRef.current,
                        isBusy: dropBusy,
                        onChanged: sync,
                        onView: setSample,
                        onReagent: (id) => {
                          const item = reagentById(id);
                          if (item) chooseReagent({ id, dose: doseChips(item, pipetteMode)[1] });
                          setActiveDrawer("reagents");
                        },
                      }
                    : null
                }
                onClose={() => setActiveDrawer(null)}
                onPick={(id) => {
                  const world = worldRef.current;
                  if (!world) return;
                  if (xrayRef.current) {
                    const family = bloodFamilies(world, snap.lineages, science)?.find((f) => f.ids.includes(id));
                    const cell = cellOfLines(world, family?.ids ?? [id], world.selectedId);
                    if (cell == null) return;
                    world.highlightLineage = null;
                    world.selectedId = cell;
                    applyFollow(false);
                    setActiveDrawer(null);
                    openXray();
                    return;
                  }
                  const next = world.highlightLineage === id ? null : id;
                  world.highlightLineage = next;
                  world.selectedId = null;
                  applyFollow(next != null);
                  sync();
                }}
              />
            ) : null}

            {activeDrawer === "env" && snap && dropletGeom ? (
              <EnvironmentDrawer
                snap={snap}
                droplet={dropletGeom}
                activeTab={envTab}
                onClose={() => setActiveDrawer(null)}
                labView={dashboard(runnerRef.current, worldRef.current)}
                labNote={labNote}
                audit={audit}
                activeProfileId={activeProfileId}
                pondSubmode={pondSubmode}
                volumeHeld={volumeHeld}
                evaporation={evaporation}
                world={worldRef.current}
                onBloodScenario={handleBloodScenario}
                bloodBlind={duty !== null && !duty.revealed}
                onBloodChanged={() => {
                  markActed();
                  sync();
                }}
                onModeChange={handleModeChange}
                onApplyProfile={handleApplyProfile}
                onPondSubmode={handlePondSubmode}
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
                  if (pond && raw) pond.applyCapture(raw);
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
                  // the new drop is a sandbox pond again: a lab run has nothing left to own
                  leaveLab();
                  stashRef.current = null;
                  // the salt lake is washed into a new salt lake, not into pond water
                  if (worldRef.current?.brine != null) {
                    handleApplyProfile("salt-lake", { resetCommunity: true });
                    return;
                  }
                  worldRef.current?.reset();
                  setActiveProfileId(null);
                  sync();
                }}
                onLake={(what) => {
                  if (worldRef.current) putInLake(worldRef.current, what);
                  sync();
                }}
              />
            ) : null}
          </div>
          </div>
          {easy && xrayOn && !xrayLoss && !xrayThing.open?.gone ? (
            <EasyXrayParts
              parts={patient?.lost ? withLost(xrayParts, patient.lost) : xrayParts}
              part={xrayPart}
              what={xrayText?.what ?? null}
              more={xrayText?.now ?? null}
              onPart={(p) => {
                setXrayPart(p);
                setXrayPiece(null);
              }}
              lost={patient?.lost}
              form={xrayThing.open ? undefined : cellDetails?.form}
              counts={patient ? Object.fromEntries((patient.lost ? withLost(xrayParts, patient.lost) : xrayParts).flatMap((p) => (p !== "viruses" && pieces(p) ? [[p, pieces(p)!]] : []))) : undefined}
              cut={patient && xrayPart ? cutState(xrayPart, patient.id, patient.lost ?? [], xrayCut, partPieces, piece !== null, patient.form) : null}
              onCut={cutPart}
            />
          ) : null}
          {!easy && xrayOn && xrayThing.open && activeDrawer == null ? (
            <div className="max-lg:px-0.5 lg:pointer-events-none lg:fixed lg:left-3 lg:top-[5.25rem] lg:w-64">
              <XrayThingPanel facts={xrayThing.open.facts} gone={xrayThing.open.gone !== null} flat={!glOk} parts={xrayParts} part={xrayPart} onPart={setXrayPart} />
            </div>
          ) : null}
          {!easy && xrayOn && !xrayThing.open && cellDetails && worldRef.current && activeDrawer == null ? (
            <div className="max-lg:px-0.5 lg:pointer-events-none lg:fixed lg:left-3 lg:top-[5.25rem] lg:w-64">
              <XrayPanel key={cellDetails.id} world={worldRef.current} details={cellDetails} flat={!glOk} parts={xrayParts} part={xrayPart} isBusy={dropBusy} onPart={setXrayPart} onChanged={sync} />
            </div>
          ) : null}
          {objectsOpen && worldRef.current ? (
            <div className="flex min-h-0 flex-col sm:absolute sm:bottom-[5.5rem] sm:right-3 sm:w-[22rem]">
              {objects.card ? (
                <ObjectCard world={worldRef.current} target={objects.card} onOpen={() => objects.open(objects.card)} onClose={objects.clear} />
              ) : (
                <ObjectPicker world={worldRef.current} targets={objects.choices} onPick={objects.pick} onClose={objects.clear} />
              )}
            </div>
          ) : null}
          {easy && cellDetails && !xrayOn && worldRef.current ? (
            <div className="flex min-h-0 sm:absolute sm:bottom-24 sm:right-3 sm:w-80 short:bottom-2">
              <EasyCellCard
                key={cellDetails.id}
                art={<CellArt world={worldRef.current} id={cellDetails.id} />}
                name={cellTitle}
                cell={easyCell(cellDetails, readBloodLook(worldRef.current, cellDetails.id), worldRef.current)}
                dials={worldRef.current.cellDials(cellDetails.id)}
                follow={follow}
                noClone={cloneBar(cellDetails.lost, worldRef.current.living() >= worldRef.current.birthCap)}
                tip={mayGrab() && carryHintDue(safeStorage) ? "Потяни клетку, чтобы перенести" : null}
                star={<StarButton world={worldRef.current} favorite={{ id: cellDetails.id, name: cellTitle, hue: cellDetails.hue }} />}
                story={(dials) => <CellStory world={worldRef.current!} details={cellDetails} science={false} doing={<DoingNow getWorld={getWorld} id={cellDetails.id} />} edit={dials} />}
                onDial={(dial, share) => {
                  worldRef.current?.setCellDial(cellDetails.id, dial, share);
                  sync();
                }}
                onClone={() => {
                  if (!worldRef.current?.cloneCell(cellDetails.id)) return;
                  living.cue("pop");
                  sync();
                }}
                onRemove={() => {
                  worldRef.current?.removeCell(cellDetails.id);
                  diary.taken(cellDetails.id);
                  living.cue("drip");
                  sync();
                }}
                onFollow={() => applyFollow(!follow)}
                onInside={() => openXray()}
                onClose={() => {
                  if (worldRef.current) worldRef.current.selectedId = null;
                  sync();
                }}
              />
            </div>
          ) : null}
          {!easy && cellDetails && !(xrayOn && (xrayPart || xrayThing.open)) ? (
            <div className={`${xrayOn ? "max-lg:hidden " : ""}pointer-events-auto flex min-h-0 flex-col sm:absolute sm:bottom-[5.5rem] sm:right-3 sm:w-[22rem] ${activeDrawer != null ? "max-lg:hidden" : ""}`}>
              <CellCard
                key={cellDetails.id}
                art={worldRef.current ? <CellArt world={worldRef.current} id={cellDetails.id} /> : undefined}
                details={cellDetails}
                star={worldRef.current ? <StarButton world={worldRef.current} favorite={{ id: cellDetails.id, name: cellTitle, hue: cellDetails.hue }} /> : undefined}
                story={
                  worldRef.current && !xrayOn ? (
                    <CellStory
                      world={worldRef.current}
                      details={cellDetails}
                      science
                      doing={kind === "blood" ? <p className="rounded-lg bg-white/10 px-2 py-1 text-xs font-medium text-white">{easyCell(cellDetails, readBloodLook(worldRef.current, cellDetails.id), worldRef.current).mood.text}</p> : <DoingNow getWorld={getWorld} id={cellDetails.id} />}
                    />
                  ) : undefined
                }
                microscopeOn={microscopeOn}
                follow={follow}
                matePending={snap?.mateId === cellDetails.id}
                highlightedLineage={snap?.highlightLineage === cellDetails.lineageId}
                onEnterMicroscope={() => toggleMicroscope(!microscopeOn)}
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
                  diary.taken(cellDetails.id);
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
            </div>
          ) : null}
          {easy ? (
            xrayOn || cellDetails || objects.busy ? null : (
              kind === "blood" ? (
                <BloodDock
                  {...dockShared}
                  tool={easyTool}
                  onTool={holdEasy}
                  onFresh={() => handleBloodScenario("healthy")}
                  noThreats={duty !== null}
                  onCase={startDutyCase}
                />
              ) : (
                <WaterDock {...dockShared} tool={easyTool} onTool={holdEasy} weather={weatherOf(worldRef.current ?? { lightPower: 1, temp: 1 })} onElement={callElement} gentle={gentle !== false} onGentle={chooseSky} evaporation={evaporation} />
              )
            )
          ) : (
          <ToolDock
            tool={tool}
            toolLabel={toolLabel}
            onDropTool={dropTool}
            activeDrawer={activeDrawer}
            envTab={envTab}
            onEntry={openEntry}
            onCloseDrawer={() => setActiveDrawer(null)}
            preset={preset}
            onPreset={setPreset}
            lineageHeld={snap?.highlightLineage != null && !snap.selected}
            onReleaseLineage={() => {
              if (worldRef.current) worldRef.current.highlightLineage = null;
              applyFollow(false);
              sync();
            }}
          />
          )}
        </div>
      </div>

      {labCell && worldRef.current ? (
        <Suspense fallback={null}>
          <CellLabDialog
            world={worldRef.current}
            initial={labCell}
            isBusy={dropBusy}
            onDropChanged={sync}
            onClose={() => setLabCell(null)}
          />
        </Suspense>
      ) : null}

      {atlasOpen ? <EasyAtlas world={kind} onOpen={setSample} onClose={() => setAtlasOpen(false)} /> : null}

      {sample?.model && worldRef.current ? (
        <Suspense fallback={null}>
          <AtlasViewer world={worldRef.current} entry={{ ...sample, model: sample.model }} isBusy={dropBusy} onDropChanged={sync} onClose={() => setSample(null)} />
        </Suspense>
      ) : null}

      <ShortcutsModal
        open={shortcutsOpen}
        onClose={() => setShortcutsOpen(false)}
        onWorlds={() => {
          setShortcutsOpen(false);
          setWorldsOpen(true);
        }}
        onAbout={setAbout}
        settings={
          <SettingsPanel
            easy={easy}
            science={terms}
            onScience={(on) => {
              setTerms(on);
              saveScience(safeStorage, on);
            }}
            soundOn={living.soundOn}
            onToggleSound={living.toggleSound}
            meterOn={meterOn}
            onToggleMeter={() => {
              saveMeter(!meterOn);
              setMeterOn(!meterOn);
            }}
            detailOn={detailOn}
            onToggleDetail={() => {
              saveMeterDetail(!detailOn);
              setDetailOn(!detailOn);
              // the milliseconds stand next to the counter, so it comes with them
              if (!detailOn && !meterOn) {
                saveMeter(true);
                setMeterOn(true);
              }
            }}
            snap={snap}
            onSetPerfMode={(mode) => {
              worldRef.current?.setPerformanceMode(mode);
              sync();
            }}
          />
        }
        onStartTour={
          easy
            ? undefined
            : () => {
                setShortcutsOpen(false);
                setTourOpen(true);
              }
        }
      />
      <TourOverlay
        open={tourOpen}
        blood={kind === "blood"}
        onFinish={() => {
          saveTourRecord(safeStorage, "done");
          setTourOpen(false);
        }}
        onSkip={() => {
          saveTourRecord(safeStorage, "skipped");
          setTourOpen(false);
        }}
      />
      {worldsOpen ? <WorldChoice current={worldChosen(safeStorage) ? kind : null} onChoose={chooseWorld} onClose={worldChosen(safeStorage) ? () => setWorldsOpen(false) : undefined} onAbout={setAbout} /> : null}
      {about ? (
        <AboutWindow
          id={about}
          readTech={() => ({ version: VERSION, world: kind, mode, view, width: window.innerWidth, height: window.innerHeight, dpr: window.devicePixelRatio || 1, fps: fpsMeter.read(performance.now()) })}
          onClose={() => setAbout(null)}
        />
      ) : null}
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
