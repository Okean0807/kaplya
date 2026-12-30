import { num } from "@/ui/num";
import { useState } from "react";
import { Copy, Download, FileText, Share2, Upload, X } from "lucide-react";
import { usePlainText, useScience } from "@/components/science-context";
import { acidityName } from "@/ui/plain-language";
import { volumeName } from "@/ui/plain-text";
import {
  CARD_HEIGHT,
  CARD_WIDTH,
  formatExperimentReport,
  renderExperimentCardSvg,
  renderExperimentCardToCanvas,
  type ExperimentCardData,
} from "@/ui/experiment-card";
import {
  buildShareUrl,
  describeSharePayload,
  encodeShareEnvelope,
  parseShareCode,
  type SharePayload,
} from "@/ui/share-config";
import { ITCH } from "@/ui/build-target";

function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

export function SharePanel({
  card,
  payload,
  includeSeed,
  seedInput,
  onIncludeSeedChange,
  onSeedChange,
  onRequestImport,
  onClose,
}: {
  card: ExperimentCardData;
  payload: SharePayload;
  includeSeed: boolean;
  seedInput: number;
  onIncludeSeedChange: (next: boolean) => void;
  onSeedChange: (next: number) => void;
  onRequestImport: (payload: SharePayload, warnings: string[]) => void;
  onClose: () => void;
}) {
  const science = useScience();
  const plain = usePlainText();
  const [statusMsg, setStatusMsg] = useState("");
  const [importText, setImportText] = useState("");
  const [importError, setImportError] = useState("");

  const copyText = async (text: string, okMsg: string) => {
    try {
      if (!navigator.clipboard?.writeText) {
        setStatusMsg("Буфер обмена недоступен в этом браузере — скачайте JSON или отчёт.");
        return;
      }
      await navigator.clipboard.writeText(text);
      setStatusMsg(okMsg);
    } catch {
      setStatusMsg("Не удалось скопировать в буфер обмена.");
    }
  };

  const handleCopyLink = () => {
    // the address inside the frame of itch.io opens nothing for another person
    const base =
      typeof window !== "undefined" && !ITCH ? window.location.href : "https://kaplya.vercel.app/";
    void copyText(buildShareUrl(base, payload), "Ссылка ?exp= скопирована.");
  };

  const handleCopyReport = () => {
    void copyText(formatExperimentReport(card), "Текстовый отчёт скопирован.");
  };

  const handleDownloadPng = () => {
    const canvas = document.createElement("canvas");
    canvas.width = CARD_WIDTH;
    canvas.height = CARD_HEIGHT;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      setStatusMsg("Canvas 2D недоступен; используйте SVG.");
      return;
    }
    renderExperimentCardToCanvas(ctx, card);
    canvas.toBlob((blob) => {
      if (!blob) {
        setStatusMsg("Не удалось сформировать PNG.");
        return;
      }
      triggerDownload(blob, "kaplya-card.png");
      setStatusMsg("Карточка PNG скачана.");
    }, "image/png");
  };

  const handleDownloadSvg = () => {
    const svg = renderExperimentCardSvg(card);
    triggerDownload(new Blob([svg], { type: "image/svg+xml;charset=utf-8" }), "kaplya-card.svg");
    setStatusMsg("Карточка SVG скачана.");
  };

  const handleDownloadJson = () => {
    const json = JSON.stringify(encodeShareEnvelope(payload), null, 2);
    triggerDownload(new Blob([json], { type: "application/json" }), "kaplya-config.json");
    setStatusMsg("Конфигурация JSON скачана.");
  };

  const handleCheckImport = () => {
    setImportError("");
    const parsed = parseShareCode(importText);
    if (!parsed.ok) {
      setImportError(parsed.message);
      return;
    }
    setImportText("");
    onRequestImport(parsed.payload, parsed.warnings);
  };

  return (
    <div className="rounded-2xl border border-line bg-ink-2/95 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-2">
        <div className="flex items-center gap-2">
          <Share2 className="size-4 text-biolume" />
          <p className="font-display text-lg leading-tight">Карточка и экспорт</p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Закрыть панель карточки"
          className="flex size-8 items-center justify-center rounded-full bg-line/70 text-muted hover:text-mist"
        >
          <X className="size-4" />
        </button>
      </div>

      <div className="mt-3 rounded-xl border border-line/80 bg-ink/55 p-3 text-xs">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <p className="text-[11px] uppercase tracking-wide text-biolume">{card.kindLabel}</p>
            <p className="text-sm font-medium text-mist">{plain(card.title)}</p>
          </div>
          <span className="rounded-full border border-biolume/40 bg-biolume/15 px-2.5 py-0.5 text-[11px] text-biolume">
            {card.modelStatus}
          </span>
        </div>

        <div className="mt-2 grid grid-cols-2 gap-2 text-muted tabular-nums sm:grid-cols-4">
          <span>
            {volumeName(card.volumeUl, science)} · {plain(card.substrateLabel)}
          </span>
          <span>
            День {card.day} ({card.simTimeS.toFixed(0)} с)
          </span>
          <span>
            {card.alive} кл. · {card.species} видов
          </span>
          <span>
            {science
              ? `O₂ ${num(card.oxygen, 2)} · pH ${num(card.pH, 2)}`
              : `кислород ${num(card.oxygen, 2)} · ${acidityName(card.pH, false)}`}
          </span>
        </div>

        {card.scenarioSummary ? (
          <p className="mt-1.5 text-[11px] text-biolume">{plain(card.scenarioSummary)}</p>
        ) : null}

        <p className={science ? "mt-1.5 text-[11px] text-muted tabular-nums" : "hidden"}>
          Базовые линии: {card.fingerprint} / {card.verdict} · {card.engine} v{card.engineVersion}
        </p>
      </div>

      <div className="mt-2.5 flex flex-wrap items-center gap-2 text-xs">
        <label className="inline-flex cursor-pointer items-center gap-1.5 text-mist">
          <input
            type="checkbox"
            checked={includeSeed}
            onChange={(e) => onIncludeSeedChange(e.target.checked)}
            className="accent-biolume"
          />
          <span>{science ? "Включить зерно ГСЧ" : "Одинаковое начало"}</span>
        </label>
        {includeSeed ? (
          <input
            type="number"
            min={0}
            max={4294967295}
            value={seedInput}
            onChange={(e) => {
              const n = Number(e.target.value);
              if (Number.isFinite(n) && n >= 0) onSeedChange(Math.floor(n) >>> 0);
            }}
            aria-label={plain("Зерно ГСЧ")}
            className="h-8 w-28 rounded-lg border border-line bg-ink px-2 text-xs text-mist tabular-nums"
          />
        ) : null}
        <span className="text-[11px] text-muted">
          {science
            ? "Воспроизводит стартовую конфигурацию с указанным зерном; ручные правки в процессе не сохраняются."
            : "У получателя капля начнёт жизнь точно так же. Ваши действия в неё не попадут."}
        </span>
      </div>

      <div className="mt-3 flex flex-wrap gap-1.5">
        <button
          type="button"
          onClick={handleCopyLink}
          className="inline-flex h-9 items-center gap-1.5 rounded-full bg-biolume px-3 text-xs font-medium text-biolume-ink"
        >
          <Copy className="size-3.5" />
          Копировать ссылку
        </button>
        <button
          type="button"
          onClick={handleCopyReport}
          className="inline-flex h-9 items-center gap-1.5 rounded-full border border-line bg-ink px-3 text-xs text-mist hover:bg-line/70"
        >
          <FileText className="size-3.5" />
          Копировать отчёт
        </button>
        <button
          type="button"
          onClick={handleDownloadPng}
          className="inline-flex h-9 items-center gap-1.5 rounded-full border border-line bg-ink px-3 text-xs text-mist hover:bg-line/70"
        >
          <Download className="size-3.5" />
          Скачать PNG
        </button>
        <button
          type="button"
          onClick={handleDownloadSvg}
          className="inline-flex h-9 items-center gap-1.5 rounded-full border border-line bg-ink px-3 text-xs text-mist hover:bg-line/70"
        >
          <Download className="size-3.5" />
          Скачать SVG
        </button>
        <button
          type="button"
          onClick={handleDownloadJson}
          className="inline-flex h-9 items-center gap-1.5 rounded-full border border-line bg-ink px-3 text-xs text-mist hover:bg-line/70"
        >
          <Download className="size-3.5" />
          Скачать JSON
        </button>
      </div>

      {statusMsg ? <p className="mt-2 text-xs text-biolume">{statusMsg}</p> : null}

      <div className="mt-3 border-t border-line/70 pt-2.5">
        <p className="text-xs font-medium text-mist">Импорт кода или ссылки (?exp=...)</p>
        <div className="mt-1.5 flex flex-wrap gap-1.5">
          <input
            type="text"
            value={importText}
            onChange={(e) => {
              setImportText(e.target.value);
              if (importError) setImportError("");
            }}
            placeholder="Вставьте ссылку ?exp=... или код конфигурации"
            aria-label="Код или ссылка эксперимента"
            className="h-9 min-w-0 flex-1 rounded-xl border border-line bg-ink px-3 text-xs text-mist placeholder:text-muted"
          />
          <button
            type="button"
            onClick={handleCheckImport}
            disabled={!importText.trim()}
            className="inline-flex h-9 items-center gap-1.5 rounded-full border border-line bg-ink-2 px-3 text-xs text-mist hover:bg-line/70 disabled:opacity-45"
          >
            <Upload className="size-3.5" />
            Проверить
          </button>
        </div>
        {importError ? <p className="mt-1.5 text-xs text-coral">{importError}</p> : null}
      </div>
    </div>
  );
}

export function ImportConfirmModal({
  payload,
  warnings,
  onApply,
  onCancel,
}: {
  payload: SharePayload;
  warnings: string[];
  onApply: () => void;
  onCancel: () => void;
}) {
  const science = useScience();
  const plain = usePlainText();
  const desc = describeSharePayload(payload);

  return (
    <div
      className="pointer-events-auto fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-3 sm:p-6"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onCancel();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="kaplya-import-title"
        className="max-h-[85vh] w-full max-w-md overflow-y-auto overscroll-contain rounded-2xl border border-line bg-ink/95 p-4 text-mist shadow-lg"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-[11px] uppercase tracking-wide text-biolume">{desc.kindLabel}</p>
            <h2 id="kaplya-import-title" className="font-display text-xl leading-tight">
              Применить конфигурацию?
            </h2>
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Отменить импорт (Esc)"
            className="flex size-8 shrink-0 items-center justify-center rounded-full border border-line bg-ink-2 text-muted hover:text-mist"
          >
            <X className="size-4" />
          </button>
        </div>

        <p className="mt-2 text-sm font-medium text-mist">{plain(desc.title)}</p>
        <ul className="mt-2 flex flex-col gap-1 rounded-xl border border-line/70 bg-ink-2/70 p-2.5 text-xs text-muted">
          {desc.lines.filter((line) => science || !/^(Движок|Базовые линии)/.test(line)).map((line) => (
            <li key={line}>{plain(line)}</li>
          ))}
        </ul>

        <p className="mt-2 text-xs text-muted">{science
            ? desc.reproducibilityNote
            : typeof payload.seed === "number"
              ? "Капля начнёт жизнь точно так же, как у автора. Действия автора в ней не сохранены."
              : "Откроется такая же капля, но её жизнь пойдёт по-своему."}</p>

        {warnings.length > 0 ? (
          <div className="mt-2 rounded-xl border border-coral/45 bg-coral/10 p-2.5 text-xs text-coral">
            {warnings.map((w) => (
              <p key={w}>{plain(w)}</p>
            ))}
          </div>
        ) : null}

        <div className="mt-4 flex flex-wrap justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="h-9 rounded-full border border-line px-4 text-xs text-mist hover:bg-line/70"
          >
            Отмена
          </button>
          <button
            type="button"
            onClick={onApply}
            className="h-9 rounded-full bg-biolume px-4 text-xs font-medium text-biolume-ink"
          >
            Применить
          </button>
        </div>
      </div>
    </div>
  );
}
