import { LEVEL_NAME } from "@/ui/level-name";
import { num } from "@/ui/num";
import { useEffect, useRef, useState } from "react";
import type { BenchResult } from "@/view3d/bench";

/**
 * Benchmark page (?bench=1). It replaces the normal app on this URL: the app is not mounted, so the user's
 * save is neither read nor written. Add &auto=1 to start at once, &xray=1 to measure with the X-ray open
 * (or &xray=virus, spore, amoeba, shelled, ciliate, diatom), &blood=1 for the plasma scene, &sec=5 for another time per level.
 */
export default function Bench3D() {
  const host = useRef<HTMLDivElement>(null);
  const cancel = useRef({ cancelled: false });
  const [phase, setPhase] = useState<"idle" | "run" | "done" | "error">("idle");
  const [progress, setProgress] = useState("");
  const [result, setResult] = useState<BenchResult | null>(null);
  const [text, setText] = useState("");
  const [copied, setCopied] = useState(false);
  const started = useRef(false);
  // read after mounting: the server does not know the address of the page
  const [blood, setBlood] = useState(false);
  useEffect(() => setBlood(new URLSearchParams(window.location.search).get("blood") === "1"), []);

  const pauses = result ? result.rows.reduce((n, r) => n + r.pauses, 0) : 0;

  async function start() {
    const el = host.current;
    if (!el) return;
    setPhase("run");
    setResult(null);
    cancel.current = { cancelled: false };
    try {
      const m = await import("@/view3d/bench");
      const { subjectOf } = await import("@/view3d/bench-subject");
      const query = new URLSearchParams(window.location.search);
      const r = await m.runBench(el, {
        signal: cancel.current,
        xray: subjectOf(query.get("xray")),
        blood: query.get("blood") === "1",
        seconds: Math.min(30, Math.max(2, Number(query.get("sec")) || 10)),
        onProgress: (level, elapsed, total) => setProgress(level ? `${LEVEL_NAME[level]}: ${elapsed.toFixed(0)} / ${total.toFixed(0)} с` : ""),
      });
      setResult(r);
      setText(m.formatBench(r));
      (window as unknown as { __benchResult?: BenchResult }).__benchResult = r;
      setPhase("done");
    } catch {
      setPhase("error");
    }
  }

  useEffect(() => {
    if (!started.current && new URLSearchParams(window.location.search).get("auto") === "1") {
      started.current = true;
      void start();
    }
    const c = cancel.current;
    return () => {
      // StrictMode runs effect → cleanup → effect: cancel the run and let the second pass restart it.
      c.cancelled = true;
      started.current = false;
    };
  }, []);

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement("textarea");
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      ta.remove();
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1500);
  }

  return (
    <main className="fixed inset-0 overflow-hidden bg-ink text-mist">
      <div ref={host} className="absolute inset-0" />
      <div className="absolute left-3 top-3 max-w-md rounded-2xl border border-line bg-ink-2/95 p-4">
        <h1 className="font-display text-2xl leading-tight">Тест FPS: 3D, {blood ? "капля крови" : "водная капля"}</h1>
        <p className="mt-1 text-sm text-muted">
          Отдельный мир (~300 клеток, одно и то же зерно), по 10 с на трёх уровнях качества: низкое, среднее, высокое. Ваше сохранение не читается и не меняется.
        </p>
        <div className="mt-3 flex gap-2">
          <button type="button" disabled={phase === "run"} onClick={() => void start()} className="h-11 rounded-full bg-biolume px-4 text-sm font-medium text-biolume-ink disabled:opacity-50">
            {phase === "run" ? "Идёт тест…" : phase === "done" ? "Повторить" : "Запустить"}
          </button>
          <a href="?" className="flex h-11 items-center rounded-full bg-ink-2 px-4 text-sm text-mist">
            Назад
          </a>
        </div>
        {phase === "run" ? <p className="mt-2 text-sm tabular-nums">{progress}</p> : null}
        {phase === "error" ? <p className="mt-2 text-sm text-coral">Не удалось запустить тест (нужен WebGL2).</p> : null}
        {result ? (
          <div className="mt-3 text-sm">
            <p className="text-muted">
              GPU: {result.gpu} · {result.resolution} · ×{String(result.pixelRatio).replace(".", ",")}
            </p>
            <table className="mt-2 w-full text-left tabular-nums [&_td]:pr-2">
              <thead className="align-bottom text-[11px] leading-tight text-muted [&_th]:pr-2">
                <tr>
                  <th>качество</th>
                  <th>клеток</th>
                  <th>FPS ср.</th>
                  <th>FPS 5%</th>
                  <th>модель, мс</th>
                  <th>рисование, мс</th>
                </tr>
              </thead>
              <tbody>
                {result.rows.map((r) => (
                  <tr key={r.level}>
                    <td>{LEVEL_NAME[r.level]}</td>
                    <td>{r.cells}</td>
                    <td>{num(r.fpsAvg, 1)}</td>
                    <td>{num(r.fps5, 1)}</td>
                    <td>{num(r.stepMs, 1)}</td>
                    <td>{num(r.drawMs, 1)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="mt-1 text-xs text-mist">FPS 5%: самые медленные 5% кадров, по ним видны рывки</p>
            <p className="mt-1 text-xs text-muted">Модель и рисование: обычное время процессора на кадр (медиана). Работа видеокарты сюда не входит.{pauses > 0 ? ` Долгих пауз: ${pauses}, в FPS они не входят.` : ""}</p>
            <button type="button" onClick={() => void copy()} className="mt-3 h-10 rounded-full bg-ink-2 px-4 text-sm text-mist">
              {copied ? "Скопировано" : "Скопировать"}
            </button>
          </div>
        ) : null}
      </div>
    </main>
  );
}
