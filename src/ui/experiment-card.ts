import { tr } from "../i18n/lang.ts";
import { num } from "./num.ts";
import type { DropletGeometry } from "../sim/physics/droplet.ts";
import type { Snapshot } from "../sim/world/shared.ts";
import {
  environmentProfileOf,
  substrateProfileOf,
  type EnvironmentProfileId,
} from "./environment-profiles.ts";
import { SCENARIO_STATUS_LABELS, type ScenarioProgress } from "./scenarios.ts";
import { describeSharePayload, type SharePayload } from "./share-config.ts";

/**
 * Pure read-only experiment card builder and PNG/SVG/text renderers (v1.2).
 * Reads only plain snapshots and registries; never mutates World or uses randomness.
 */

export const CARD_WIDTH = 960;
export const CARD_HEIGHT = 540;

export type ExperimentCardData = {
  title: string;
  kindLabel: string;
  substrateLabel: string;
  contactAngleDeg: number;
  volumeUl: number;
  volumeHeld: boolean;
  day: number;
  simTimeS: number;
  alive: number;
  species: number;
  maxGeneration: number;
  temperatureC: number;
  pH: number;
  oxygen: number;
  co2: number;
  doc: number;
  shannon: number;
  scenarioSummary?: string;
  seed?: number;
  engine: string;
  engineVersion: string;
  fingerprint: string;
  verdict: string;
  modelStatus: "ПРИБЛИЖЕНИЕ";
  shareCode: string;
};

export type CardCanvasContext = {
  fillStyle: string | CanvasGradient | CanvasPattern;
  strokeStyle: string | CanvasGradient | CanvasPattern;
  lineWidth: number;
  font: string;
  textAlign: CanvasTextAlign;
  textBaseline: CanvasTextBaseline;
  fillRect(x: number, y: number, w: number, h: number): void;
  strokeRect(x: number, y: number, w: number, h: number): void;
  beginPath(): void;
  moveTo(x: number, y: number): void;
  lineTo(x: number, y: number): void;
  stroke(): void;
  fillText(text: string, x: number, y: number, maxWidth?: number): void;
};

/** A line of the card in the language of the screen, ready for the SVG. */
const say = (text: string): string => escapeXml(tr(text));

export function escapeXml(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function fmtVolume(ul: number): string {
  return ul < 1 ? `${num(ul, 2)} мкл` : `${num(ul, 1)} мкл`;
}

function fmtCompactCode(code: string): string {
  return code.length > 52 ? `${code.slice(0, 26)}…${code.slice(-18)}` : code;
}

export function buildExperimentCardData(params: {
  snap: Snapshot;
  droplet: DropletGeometry;
  sharePayload: SharePayload;
  shareCode: string;
  activeProfileId?: EnvironmentProfileId | null;
  activeScenarioTitle?: string | null;
  scenarioProgress?: ScenarioProgress | null;
  activePresetName?: string | null;
  volumeHeld?: boolean;
}): ExperimentCardData {
  const { snap, droplet, sharePayload, shareCode } = params;
  const desc = describeSharePayload(sharePayload);
  const sub = substrateProfileOf(snap.physics.substrate);
  const angleDeg = (droplet.contactAngle * 180) / Math.PI;

  let title = desc.title;
  if (params.activeScenarioTitle) title = params.activeScenarioTitle;
  else if (params.activePresetName && sharePayload.kind === "preset") {
    title = params.activePresetName;
  } else if (params.activeProfileId && sharePayload.kind === "profile") {
    title = environmentProfileOf(params.activeProfileId).label;
  }

  let scenarioSummary: string | undefined;
  if (params.activeScenarioTitle && params.scenarioProgress) {
    const statusText = SCENARIO_STATUS_LABELS[params.scenarioProgress.status];
    const pct = Math.round(params.scenarioProgress.aliveFraction * 100);
    scenarioSummary = `${params.activeScenarioTitle} · ${statusText} · выживаемость ${pct}%`;
  }

  const held = params.volumeHeld ?? Boolean(sharePayload.volumeHeld);

  return {
    title,
    kindLabel: desc.kindLabel,
    substrateLabel: sub.label,
    contactAngleDeg: Math.round(angleDeg),
    volumeUl: droplet.volumeUl,
    volumeHeld: held,
    day: snap.day,
    simTimeS: snap.time,
    alive: snap.counts.total,
    species: snap.species,
    maxGeneration: snap.maxGeneration,
    temperatureC: snap.medium.temperatureC,
    pH: snap.medium.pH,
    oxygen: snap.medium.oxygen,
    co2: snap.medium.co2,
    doc: snap.medium.doc,
    shannon: snap.ecology.shannon,
    scenarioSummary,
    seed: sharePayload.seed,
    engine: sharePayload.engine,
    engineVersion: sharePayload.engineVersion,
    fingerprint: sharePayload.fingerprint,
    verdict: sharePayload.verdict,
    modelStatus: "ПРИБЛИЖЕНИЕ",
    shareCode,
  };
}

type CardTile = { label: string; value: string; note: string };

function buildTiles(card: ExperimentCardData): CardTile[] {
  return [
    {
      label: "СРЕДА И КАПЛЯ",
      value: `${fmtVolume(card.volumeUl)} · ${card.substrateLabel}`,
      note: `угол ${card.contactAngleDeg}°${card.volumeHeld ? " · объём удержан" : ""}`,
    },
    {
      label: "ВРЕМЯ МОДЕЛИ",
      value: `День ${card.day}`,
      note: `${num(card.simTimeS, 1)} с модельного времени`,
    },
    {
      label: "ПОПУЛЯЦИЯ",
      value: `${card.alive} клеток`,
      note: `видов: ${card.species} · поколение ${card.maxGeneration}`,
    },
    {
      label: "ТЕМПЕРАТУРА И pH",
      value: `${num(card.temperatureC, 1)} °C · pH ${num(card.pH, 2)}`,
      note: "кислотность и тепловой режим",
    },
    {
      label: "ГАЗЫ И УГЛЕРОД",
      value: `O₂ ${num(card.oxygen, 2)} · CO₂ ${num(card.co2, 2)}`,
      note: `DOC ${num(card.doc, 2)} (усл. ед.)`,
    },
    {
      label: "РАЗНООБРАЗИЕ",
      value: `H' = ${num(card.shannon, 2)}`,
      note: "индекс Шеннона по линиям",
    },
  ];
}

export function renderExperimentCardSvg(card: ExperimentCardData): string {
  const tiles = buildTiles(card);
  const cols = 3;
  const tileW = 282;
  const tileH = 114;
  const startX = 42;
  const startY = card.scenarioSummary ? 174 : 154;
  const gapX = 15;
  const gapY = 14;

  const tileSvg = tiles
    .map((tile, idx) => {
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      const x = startX + col * (tileW + gapX);
      const y = startY + row * (tileH + gapY);
      return [
        `<rect x="${x}" y="${y}" width="${tileW}" height="${tileH}" rx="14" fill="#101c28" stroke="#24425b" stroke-width="1.5"/>`,
        `<text x="${x + 16}" y="${y + 28}" fill="#76d8e8" font-family="ui-sans-serif, system-ui, sans-serif" font-size="11" font-weight="600" letter-spacing="0.06em">${say(tile.label)}</text>`,
        `<text x="${x + 16}" y="${y + 62}" fill="#e6f6ff" font-family="ui-sans-serif, system-ui, sans-serif" font-size="20" font-weight="700">${say(tile.value)}</text>`,
        `<text x="${x + 16}" y="${y + 90}" fill="#8aa8bf" font-family="ui-sans-serif, system-ui, sans-serif" font-size="12">${say(tile.note)}</text>`,
      ].join("");
    })
    .join("");

  const scenarioBanner = card.scenarioSummary
    ? `<rect x="42" y="122" width="876" height="36" rx="10" fill="#122737" stroke="#3ec8d8" stroke-width="1"/>` +
      `<text x="58" y="145" fill="#d7f4ff" font-family="ui-sans-serif, system-ui, sans-serif" font-size="14" font-weight="600">${say(card.scenarioSummary)}</text>`
    : "";

  const seedText =
    typeof card.seed === "number"
      ? `зерно ГСЧ: ${card.seed} (старт воспроизводим при том же движке)`
      : "без фиксации зерна ГСЧ (стартовая конфигурация)";

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${CARD_WIDTH}" height="${CARD_HEIGHT}" viewBox="0 0 ${CARD_WIDTH} ${CARD_HEIGHT}">`,
    `<defs>`,
    `<linearGradient id="kaplya-bg" x1="0" y1="0" x2="1" y2="1">`,
    `<stop offset="0%" stop-color="#08111a"/>`,
    `<stop offset="100%" stop-color="#0f2233"/>`,
    `</linearGradient>`,
    `</defs>`,
    `<rect width="${CARD_WIDTH}" height="${CARD_HEIGHT}" fill="url(#kaplya-bg)"/>`,
    `<rect x="18" y="18" width="${CARD_WIDTH - 36}" height="${CARD_HEIGHT - 36}" rx="20" fill="none" stroke="#24425b" stroke-width="1.5"/>`,
    `<text x="42" y="56" fill="#76d8e8" font-family="ui-sans-serif, system-ui, sans-serif" font-size="13" font-weight="600" letter-spacing="0.08em">${say(`KAPLYA · ${tr(card.kindLabel).toUpperCase()}`)}</text>`,
    `<text x="42" y="96" fill="#f0fbff" font-family="ui-sans-serif, system-ui, sans-serif" font-size="32" font-weight="700">${say(card.title)}</text>`,
    `<rect x="706" y="40" width="212" height="34" rx="17" fill="#11293a" stroke="#3ec8d8" stroke-width="1"/>`,
    `<text x="812" y="62" text-anchor="middle" fill="#a7eef7" font-family="ui-sans-serif, system-ui, sans-serif" font-size="12" font-weight="600">${say(`СТАТУС: ${card.modelStatus}`)}</text>`,
    scenarioBanner,
    tileSvg,
    `<line x1="42" y1="454" x2="${CARD_WIDTH - 42}" y2="454" stroke="#20384e" stroke-width="1"/>`,
    `<text x="42" y="482" fill="#9eb9ce" font-family="ui-sans-serif, system-ui, sans-serif" font-size="13">${say(`Движок: ${card.engine} v${card.engineVersion} · Базовые линии: SCIENCE_FINGERPRINT ${card.fingerprint} · VERDICT ${card.verdict}`)}</text>`,
    `<text x="42" y="506" fill="#7896ad" font-family="ui-monospace, monospace" font-size="12">${say(`${seedText} · код: ${fmtCompactCode(card.shareCode)}`)}</text>`,
    `</svg>`,
  ].join("");
}

export function renderExperimentCardToCanvas(
  ctx: CardCanvasContext,
  card: ExperimentCardData,
): void {
  ctx.fillStyle = "#0a1520";
  ctx.fillRect(0, 0, CARD_WIDTH, CARD_HEIGHT);

  ctx.strokeStyle = "#24425b";
  ctx.lineWidth = 2;
  ctx.strokeRect(18, 18, CARD_WIDTH - 36, CARD_HEIGHT - 36);

  ctx.textBaseline = "alphabetic";
  ctx.textAlign = "left";
  ctx.fillStyle = "#76d8e8";
  ctx.font = "600 13px system-ui, sans-serif";
  ctx.fillText(tr(`KAPLYA · ${tr(card.kindLabel).toUpperCase()}`), 42, 56);

  ctx.fillStyle = "#f0fbff";
  ctx.font = "700 32px system-ui, sans-serif";
  ctx.fillText(tr(card.title), 42, 96, 640);

  ctx.fillStyle = "#11293a";
  ctx.fillRect(706, 40, 212, 34);
  ctx.strokeStyle = "#3ec8d8";
  ctx.lineWidth = 1;
  ctx.strokeRect(706, 40, 212, 34);
  ctx.textAlign = "center";
  ctx.fillStyle = "#a7eef7";
  ctx.font = "600 12px system-ui, sans-serif";
  ctx.fillText(tr(`СТАТУС: ${card.modelStatus}`), 812, 62);
  ctx.textAlign = "left";

  if (card.scenarioSummary) {
    ctx.fillStyle = "#122737";
    ctx.fillRect(42, 122, 876, 36);
    ctx.strokeStyle = "#3ec8d8";
    ctx.lineWidth = 1;
    ctx.strokeRect(42, 122, 876, 36);
    ctx.fillStyle = "#d7f4ff";
    ctx.font = "600 14px system-ui, sans-serif";
    ctx.fillText(tr(card.scenarioSummary), 58, 145, 844);
  }

  const tiles = buildTiles(card);
  const cols = 3;
  const tileW = 282;
  const tileH = 114;
  const startX = 42;
  const startY = card.scenarioSummary ? 174 : 154;
  const gapX = 15;
  const gapY = 14;

  tiles.forEach((tile, idx) => {
    const col = idx % cols;
    const row = Math.floor(idx / cols);
    const x = startX + col * (tileW + gapX);
    const y = startY + row * (tileH + gapY);

    ctx.fillStyle = "#101c28";
    ctx.fillRect(x, y, tileW, tileH);
    ctx.strokeStyle = "#24425b";
    ctx.lineWidth = 1.5;
    ctx.strokeRect(x, y, tileW, tileH);

    ctx.fillStyle = "#76d8e8";
    ctx.font = "600 11px system-ui, sans-serif";
    ctx.fillText(tr(tile.label), x + 16, y + 28, tileW - 32);

    ctx.fillStyle = "#e6f6ff";
    ctx.font = "700 20px system-ui, sans-serif";
    ctx.fillText(tr(tile.value), x + 16, y + 62, tileW - 32);

    ctx.fillStyle = "#8aa8bf";
    ctx.font = "400 12px system-ui, sans-serif";
    ctx.fillText(tr(tile.note), x + 16, y + 90, tileW - 32);
  });

  ctx.beginPath();
  ctx.moveTo(42, 454);
  ctx.lineTo(CARD_WIDTH - 42, 454);
  ctx.strokeStyle = "#20384e";
  ctx.lineWidth = 1;
  ctx.stroke();

  const seedText =
    typeof card.seed === "number"
      ? `зерно ГСЧ: ${card.seed} (старт воспроизводим при том же движке)`
      : "без фиксации зерна ГСЧ (стартовая конфигурация)";

  ctx.fillStyle = "#9eb9ce";
  ctx.font = "400 13px system-ui, sans-serif";
  ctx.fillText(
    tr(`Движок: ${card.engine} v${card.engineVersion} · Базовые линии: SCIENCE_FINGERPRINT ${card.fingerprint} · VERDICT ${card.verdict}`),
    42,
    482,
    CARD_WIDTH - 84,
  );

  ctx.fillStyle = "#7896ad";
  ctx.font = "400 12px monospace";
  ctx.fillText(tr(`${seedText} · код: ${fmtCompactCode(card.shareCode)}`), 42, 506, CARD_WIDTH - 84);
}

export function formatExperimentReport(card: ExperimentCardData): string {
  const lines = [
    `Kaplya — карточка эксперимента`,
    `Название: ${card.title} (${card.kindLabel})`,
    `Среда: ${fmtVolume(card.volumeUl)} · подложка: ${card.substrateLabel} (угол ${card.contactAngleDeg}°${card.volumeHeld ? ", объём удержан" : ""})`,
    `Время модели: день ${card.day} (${num(card.simTimeS, 1)} с)`,
    `Популяция: ${card.alive} клеток · видов: ${card.species} · поколение: ${card.maxGeneration} · H' = ${num(card.shannon, 2)}`,
    `Среда (усл. ед.): T=${num(card.temperatureC, 1)} °C · pH=${num(card.pH, 2)} · O₂=${num(card.oxygen, 2)} · CO₂=${num(card.co2, 2)} · DOC=${num(card.doc, 2)}`,
  ];
  if (card.scenarioSummary) {
    lines.push(`Сценарий: ${card.scenarioSummary}`);
  }
  lines.push(
    `Воспроизводимость: старт воспроизводим при движке ${card.engine} v${card.engineVersion}${typeof card.seed === "number" ? ` и зерне ${card.seed}` : ""}; траектория — при том же движке и без ручных правок.`,
  );
  lines.push(
    `Базовые линии: SCIENCE_FINGERPRINT=${card.fingerprint}, VERDICT_BASELINE=${card.verdict}, статус модели: ${card.modelStatus}`,
  );
  lines.push(`Код конфигурации: ${card.shareCode}`);
  return lines.map(tr).join("\n");
}
