import { num } from "./num.ts";
import { canonical, fnv1a } from "../sim/lab/hash.ts";
import { ENGINE, MODEL_VERSION } from "../sim/lab/model.ts";
import { presetById } from "../sim/lab/presets.ts";
import { SCIENCE_FINGERPRINT } from "../sim/perf/baselines.ts";
import type { SubstrateId } from "../sim/physics/surface.ts";
import { VERDICT_BASELINE } from "../sim/validate/baselines.ts";
import {
  ENVIRONMENT_PROFILES,
  SUBSTRATE_ORDER,
  environmentProfileOf,
  substrateProfileOf,
  substrateVolumeBoundsUl,
  type EnvironmentProfileId,
  type PondSubmode,
} from "./environment-profiles.ts";
import { SCENARIO_MODE_LABELS, scenarioOf } from "./scenarios.ts";

/**
 * Reproducible experiment share codes (v1.2, kaplya-exp@1).
 *
 * Pure and DOM-free: relies only on TypedArray UTF-8/base64url codecs (no Node Buffer
 * or browser globals), avoids dynamic code execution or raw HTML injection, and uses
 * no randomness. Validates envelope structure, key allow-list, checksum, engine
 * compatibility, and registry bounds before anything reaches the UI.
 */

export const SHARE_SCHEMA = "kaplya-exp@1" as const;
export const SHARE_QUERY_PARAM = "exp";
export const MAX_SHARE_CODE_LENGTH = 2048;

export type ShareKind = "profile" | "scenario" | "preset";

export type SharePayload = {
  v: typeof SHARE_SCHEMA;
  kind: ShareKind;
  ref: string;
  substrate?: SubstrateId;
  volumeUl?: number;
  pondSubmode?: PondSubmode;
  volumeHeld?: boolean;
  seed?: number;
  engine: string;
  engineVersion: string;
  fingerprint: string;
  verdict: string;
};

export type ShareEnvelope = {
  payload: SharePayload;
  checksum: string;
};

export type ParseShareErrorCode = "TOO_LONG" | "INVALID" | "BAD_CHECKSUM" | "INCOMPATIBLE";

export type ParseShareResult =
  | { ok: true; payload: SharePayload; warnings: string[] }
  | { ok: false; code: ParseShareErrorCode; message: string };

export type BuildShareInput = {
  kind: ShareKind;
  ref: string;
  substrate?: SubstrateId;
  volumeUl?: number;
  pondSubmode?: PondSubmode;
  volumeHeld?: boolean;
  seed?: number;
};

const ENVELOPE_KEYS = new Set(["payload", "checksum"]);
const PAYLOAD_KEYS = new Set([
  "v",
  "kind",
  "ref",
  "substrate",
  "volumeUl",
  "pondSubmode",
  "volumeHeld",
  "seed",
  "engine",
  "engineVersion",
  "fingerprint",
  "verdict",
]);

const SUBSTRATE_SET = new Set<string>(SUBSTRATE_ORDER);
const PROFILE_ID_SET = new Set<string>(ENVIRONMENT_PROFILES.map((p) => p.id));

const B64URL_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
const B64URL_LOOKUP = (() => {
  const table = new Int16Array(128).fill(-1);
  for (let i = 0; i < B64URL_ALPHABET.length; i++) {
    table[B64URL_ALPHABET.charCodeAt(i)] = i;
  }
  return table;
})();

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder("utf-8", { fatal: true });

export function encodeBase64Url(bytes: Uint8Array): string {
  let out = "";
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i]!;
    const has1 = i + 1 < bytes.length;
    const has2 = i + 2 < bytes.length;
    const b1 = has1 ? bytes[i + 1]! : 0;
    const b2 = has2 ? bytes[i + 2]! : 0;
    const triple = (b0 << 16) | (b1 << 8) | b2;
    out += B64URL_ALPHABET[(triple >>> 18) & 63]!;
    out += B64URL_ALPHABET[(triple >>> 12) & 63]!;
    if (has1) out += B64URL_ALPHABET[(triple >>> 6) & 63]!;
    if (has2) out += B64URL_ALPHABET[triple & 63]!;
  }
  return out;
}

export function decodeBase64Url(code: string): Uint8Array | null {
  if (code.length === 0 || code.length % 4 === 1) return null;
  const outLen = Math.floor((code.length * 3) / 4);
  const out = new Uint8Array(outLen);
  let pos = 0;
  for (let i = 0; i < code.length; i += 4) {
    const c0 = code.charCodeAt(i);
    const c1 = code.charCodeAt(i + 1);
    const v0 = c0 < 128 ? B64URL_LOOKUP[c0]! : -1;
    const v1 = c1 < 128 ? B64URL_LOOKUP[c1]! : -1;
    if (v0 < 0 || v1 < 0) return null;

    const rem = code.length - i;
    if (rem === 2) {
      if ((v1 & 0x0f) !== 0) return null;
      out[pos++] = (v0 << 2) | (v1 >>> 4);
    } else if (rem === 3) {
      const c2 = code.charCodeAt(i + 2);
      const v2 = c2 < 128 ? B64URL_LOOKUP[c2]! : -1;
      if (v2 < 0 || (v2 & 0x03) !== 0) return null;
      out[pos++] = (v0 << 2) | (v1 >>> 4);
      out[pos++] = ((v1 & 0x0f) << 4) | (v2 >>> 2);
    } else {
      const c2 = code.charCodeAt(i + 2);
      const c3 = code.charCodeAt(i + 3);
      const v2 = c2 < 128 ? B64URL_LOOKUP[c2]! : -1;
      const v3 = c3 < 128 ? B64URL_LOOKUP[c3]! : -1;
      if (v2 < 0 || v3 < 0) return null;
      out[pos++] = (v0 << 2) | (v1 >>> 4);
      out[pos++] = ((v1 & 0x0f) << 4) | (v2 >>> 2);
      out[pos++] = ((v2 & 0x03) << 6) | v3;
    }
  }
  return out;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function effectiveSubstrateFor(kind: ShareKind, ref: string, explicit?: SubstrateId): SubstrateId {
  if (explicit) return explicit;
  if (kind === "profile" && PROFILE_ID_SET.has(ref)) {
    return environmentProfileOf(ref as EnvironmentProfileId).substrate;
  }
  if (kind === "scenario") {
    const sc = scenarioOf(ref);
    if (sc) return environmentProfileOf(sc.profile).substrate;
  }
  return "glass";
}

function roundClampedVolume(volumeUl: number, substrate: SubstrateId): number {
  const bounds = substrateVolumeBoundsUl(substrate);
  const clamped = Math.min(bounds.maxUl, Math.max(bounds.minUl, volumeUl));
  const rounded = Math.round(clamped * 1000) / 1000;
  if (rounded < bounds.minUl) return Math.ceil(bounds.minUl * 1000) / 1000;
  if (rounded > bounds.maxUl) return Math.floor(bounds.maxUl * 1000) / 1000;
  return rounded;
}

export function buildSharePayload(input: BuildShareInput): SharePayload {
  const payload: SharePayload = {
    v: SHARE_SCHEMA,
    kind: input.kind,
    ref: input.ref,
    engine: ENGINE,
    engineVersion: MODEL_VERSION.engineVersion,
    fingerprint: SCIENCE_FINGERPRINT,
    verdict: VERDICT_BASELINE,
  };

  if (input.substrate && SUBSTRATE_SET.has(input.substrate)) {
    payload.substrate = input.substrate;
  }
  if (typeof input.volumeUl === "number" && Number.isFinite(input.volumeUl) && input.volumeUl > 0) {
    const sub = effectiveSubstrateFor(input.kind, input.ref, payload.substrate);
    payload.volumeUl = roundClampedVolume(input.volumeUl, sub);
  }
  if (input.pondSubmode === "open" || input.pondSubmode === "closed") {
    payload.pondSubmode = input.pondSubmode;
  }
  if (typeof input.volumeHeld === "boolean") {
    payload.volumeHeld = input.volumeHeld;
  }
  if (typeof input.seed === "number" && Number.isFinite(input.seed)) {
    payload.seed = input.seed >>> 0;
  }

  return payload;
}

export function encodeShareEnvelope(payload: SharePayload): ShareEnvelope {
  return {
    payload,
    checksum: fnv1a(canonical(payload)),
  };
}

export function encodeShareCode(payload: SharePayload): string {
  const envelope = encodeShareEnvelope(payload);
  return encodeBase64Url(textEncoder.encode(canonical(envelope)));
}

export function extractShareCodeFromSearch(search: string): string | null {
  if (!search) return null;
  const query = search.startsWith("?") ? search.slice(1) : search;
  const val = new URLSearchParams(query).get(SHARE_QUERY_PARAM);
  if (!val) return null;
  const trimmed = val.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export function extractShareCodeFromInput(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (/^https?:\/\//i.test(trimmed) || trimmed.startsWith("/")) {
    try {
      const url = new URL(trimmed, "https://kaplya.local");
      return extractShareCodeFromSearch(url.search);
    } catch {
      return null;
    }
  }
  if (trimmed.startsWith("?") || trimmed.includes(`${SHARE_QUERY_PARAM}=`)) {
    return extractShareCodeFromSearch(trimmed);
  }
  return trimmed;
}

export function buildShareUrl(baseHref: string, payload: SharePayload): string {
  const url = new URL(baseHref);
  url.searchParams.set(SHARE_QUERY_PARAM, encodeShareCode(payload));
  return url.toString();
}

function isKnownRef(kind: ShareKind, ref: string): boolean {
  if (kind === "profile") return PROFILE_ID_SET.has(ref);
  if (kind === "scenario") return scenarioOf(ref) !== undefined;
  if (kind === "preset") return presetById(ref) !== undefined;
  return false;
}

export function parseShareCode(raw: string): ParseShareResult {
  const code = extractShareCodeFromInput(raw);
  if (!code) {
    return { ok: false, code: "INVALID", message: "Пустой или некорректный код эксперимента." };
  }
  if (code.length > MAX_SHARE_CODE_LENGTH) {
    return {
      ok: false,
      code: "TOO_LONG",
      message: `Код эксперимента длиннее ${MAX_SHARE_CODE_LENGTH} символов.`,
    };
  }
  if (!/^[A-Za-z0-9_-]+$/.test(code)) {
    return {
      ok: false,
      code: "INVALID",
      message: "Код содержит недопустимые символы.",
    };
  }

  const bytes = decodeBase64Url(code);
  if (!bytes) {
    return { ok: false, code: "INVALID", message: "Не удалось декодировать код эксперимента." };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(textDecoder.decode(bytes));
  } catch {
    return { ok: false, code: "INVALID", message: "Код не содержит корректный JSON." };
  }

  if (!isPlainRecord(parsed)) {
    return { ok: false, code: "INVALID", message: "Неверная структура пакета." };
  }
  const envelopeKeys = Object.getOwnPropertyNames(parsed);
  if (
    envelopeKeys.length !== 2 ||
    !envelopeKeys.every((k) => ENVELOPE_KEYS.has(k)) ||
    typeof parsed.checksum !== "string" ||
    !isPlainRecord(parsed.payload)
  ) {
    return { ok: false, code: "INVALID", message: "Некорректная обёртка кода эксперимента." };
  }

  const rawPayload = parsed.payload;
  const payloadKeys = Object.getOwnPropertyNames(rawPayload);
  if (payloadKeys.length === 0 || !payloadKeys.every((k) => PAYLOAD_KEYS.has(k))) {
    return {
      ok: false,
      code: "INVALID",
      message: "В коде обнаружены недопустимые поля.",
    };
  }

  const cleanForHash: Record<string, unknown> = Object.create(null);
  for (const key of payloadKeys) {
    cleanForHash[key] = rawPayload[key];
  }
  if (fnv1a(canonical(cleanForHash)) !== parsed.checksum) {
    return {
      ok: false,
      code: "BAD_CHECKSUM",
      message: "Контрольная сумма кода не совпадает — ссылка повреждена или изменена.",
    };
  }

  if (
    rawPayload.v !== SHARE_SCHEMA ||
    rawPayload.engine !== ENGINE ||
    rawPayload.engineVersion !== MODEL_VERSION.engineVersion
  ) {
    return {
      ok: false,
      code: "INCOMPATIBLE",
      message: "Код создан для другой версии схемы или движка модели и несовместим с текущей.",
    };
  }

  if (
    (rawPayload.kind !== "profile" &&
      rawPayload.kind !== "scenario" &&
      rawPayload.kind !== "preset") ||
    typeof rawPayload.ref !== "string" ||
    !isKnownRef(rawPayload.kind, rawPayload.ref)
  ) {
    return {
      ok: false,
      code: "INVALID",
      message: "Указанный профиль, сценарий или пресет не найден.",
    };
  }

  if (typeof rawPayload.fingerprint !== "string" || typeof rawPayload.verdict !== "string") {
    return {
      ok: false,
      code: "INVALID",
      message: "Отсутствуют отпечатки модели в коде эксперимента.",
    };
  }

  const warnings: string[] = [];
  let substrate: SubstrateId | undefined;
  if (rawPayload.substrate !== undefined) {
    if (typeof rawPayload.substrate !== "string" || !SUBSTRATE_SET.has(rawPayload.substrate)) {
      return { ok: false, code: "INVALID", message: "Неизвестный тип подложки в коде." };
    }
    substrate = rawPayload.substrate as SubstrateId;
  }

  let pondSubmode: PondSubmode | undefined;
  if (rawPayload.pondSubmode !== undefined) {
    if (rawPayload.pondSubmode !== "open" && rawPayload.pondSubmode !== "closed") {
      return { ok: false, code: "INVALID", message: "Некорректный подрежим «Пруда» в коде." };
    }
    pondSubmode = rawPayload.pondSubmode;
  }

  let volumeHeld: boolean | undefined;
  if (rawPayload.volumeHeld !== undefined) {
    if (typeof rawPayload.volumeHeld !== "boolean") {
      return { ok: false, code: "INVALID", message: "Некорректный флаг удержания объёма." };
    }
    volumeHeld = rawPayload.volumeHeld;
  }

  let seed: number | undefined;
  if (rawPayload.seed !== undefined) {
    if (
      typeof rawPayload.seed !== "number" ||
      !Number.isInteger(rawPayload.seed) ||
      rawPayload.seed < 0 ||
      rawPayload.seed > 0xffffffff
    ) {
      return { ok: false, code: "INVALID", message: "Некорректное зерно ГСЧ в коде." };
    }
    seed = rawPayload.seed;
  }

  let volumeUl: number | undefined;
  if (rawPayload.volumeUl !== undefined) {
    if (
      typeof rawPayload.volumeUl !== "number" ||
      !Number.isFinite(rawPayload.volumeUl) ||
      rawPayload.volumeUl <= 0
    ) {
      return { ok: false, code: "INVALID", message: "Некорректный объём капли в коде." };
    }
    const effectiveSub = effectiveSubstrateFor(rawPayload.kind, rawPayload.ref, substrate);
    const bounds = substrateVolumeBoundsUl(effectiveSub);
    if (rawPayload.volumeUl < bounds.minUl || rawPayload.volumeUl > bounds.maxUl) {
      volumeUl = Math.min(bounds.maxUl, Math.max(bounds.minUl, rawPayload.volumeUl));
      warnings.push(
        `Объём ${num(rawPayload.volumeUl, 2)} мкл выходит за пределы подложки и приведён к ${num(volumeUl, 2)} мкл.`,
      );
    } else {
      volumeUl = rawPayload.volumeUl;
    }
  }

  if (rawPayload.fingerprint !== SCIENCE_FINGERPRINT || rawPayload.verdict !== VERDICT_BASELINE) {
    warnings.push(
      `Код экспортирован при базовых линиях ${rawPayload.fingerprint}/${rawPayload.verdict} (текущие: ${SCIENCE_FINGERPRINT}/${VERDICT_BASELINE}).`,
    );
  }

  const normalized: SharePayload = {
    v: SHARE_SCHEMA,
    kind: rawPayload.kind,
    ref: rawPayload.ref,
    engine: rawPayload.engine,
    engineVersion: rawPayload.engineVersion,
    fingerprint: rawPayload.fingerprint,
    verdict: rawPayload.verdict,
  };
  if (substrate !== undefined) normalized.substrate = substrate;
  if (volumeUl !== undefined) normalized.volumeUl = volumeUl;
  if (pondSubmode !== undefined) normalized.pondSubmode = pondSubmode;
  if (volumeHeld !== undefined) normalized.volumeHeld = volumeHeld;
  if (seed !== undefined) normalized.seed = seed;

  return { ok: true, payload: normalized, warnings };
}

export function describeSharePayload(payload: SharePayload): {
  title: string;
  kindLabel: string;
  lines: string[];
  reproducibilityNote: string;
} {
  let title = payload.ref;
  let kindLabel = "Профиль среды";
  if (payload.kind === "profile") {
    const profile = environmentProfileOf(payload.ref as EnvironmentProfileId);
    title = profile.label;
    kindLabel = "Профиль среды";
  } else if (payload.kind === "scenario") {
    const sc = scenarioOf(payload.ref);
    title = sc ? sc.title : payload.ref;
    kindLabel = sc ? `Сценарий · ${SCENARIO_MODE_LABELS[sc.mode]}` : "Сценарий";
  } else if (payload.kind === "preset") {
    const preset = presetById(payload.ref);
    title = preset ? preset.name : payload.ref;
    kindLabel = "Лабораторный пресет";
  }

  const lines: string[] = [];
  if (payload.substrate) {
    lines.push(`Подложка: ${substrateProfileOf(payload.substrate).label}`);
  }
  if (typeof payload.volumeUl === "number") {
    lines.push(
      `Объём: ${payload.volumeUl < 1 ? num(payload.volumeUl, 2) : num(payload.volumeUl, 1)} мкл`,
    );
  }
  if (payload.pondSubmode) {
    lines.push(`Режим пруда: ${payload.pondSubmode === "open" ? "открытый" : "закрытый"}`);
  }
  if (typeof payload.volumeHeld === "boolean") {
    lines.push(`Удержание объёма: ${payload.volumeHeld ? "включено" : "выключено"}`);
  }
  if (typeof payload.seed === "number") {
    lines.push(`Зерно ГСЧ: ${payload.seed}`);
  }
  lines.push(`Движок: ${payload.engine} v${payload.engineVersion}`);
  lines.push(`Базовые линии: ${payload.fingerprint} / ${payload.verdict}`);

  const reproducibilityNote =
    typeof payload.seed === "number"
      ? "Старт воспроизводим при этом же движке и указанном зерне ГСЧ; ручные правки в процессе не сохраняются."
      : "Восстанавливается стартовая конфигурация среды без фиксации зерна ГСЧ.";

  return { title, kindLabel, lines, reproducibilityNote };
}
