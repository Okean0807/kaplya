/**
 * Diagnostic: deep comparison of the full internal state of two objects (own instance fields, recursively).
 * Used to find state that capture()/applyCapture() does not carry over. Test/diagnostic code only.
 */
export type Diff = { path: string; a: string; b: string };

const MAX_DEPTH = 12;

function brief(v: unknown): string {
  if (v === undefined) return "undefined";
  if (typeof v === "number") return String(v);
  if (typeof v === "string") return JSON.stringify(v.length > 40 ? v.slice(0, 40) + "…" : v);
  if (typeof v === "boolean" || v === null) return String(v);
  if (Array.isArray(v)) return `Array(${v.length})`;
  if (v instanceof Map) return `Map(${v.size})`;
  if (v instanceof Set) return `Set(${v.size})`;
  if (ArrayBuffer.isView(v)) return `${v.constructor.name}(${(v as unknown as { length: number }).length})`;
  return `{${Object.keys(v as object).slice(0, 4).join(",")}}`;
}

export function diffState(a: unknown, b: unknown, opts: { exclude?: string[]; limit?: number } = {}): Diff[] {
  const out: Diff[] = [];
  const exclude = new Set(opts.exclude ?? []);
  const limit = opts.limit ?? 4000;
  const seen = new WeakSet<object>();
  const walk = (x: unknown, y: unknown, path: string, depth: number) => {
    if (out.length >= limit) return;
    if (Object.is(x, y)) return;
    if (typeof x === "function" || typeof y === "function") return;
    if (typeof x !== "object" || typeof y !== "object" || x === null || y === null) {
      out.push({ path, a: brief(x), b: brief(y) });
      return;
    }
    if (depth > MAX_DEPTH) return;
    if (seen.has(x)) return;
    seen.add(x);
    if (Array.isArray(x) || Array.isArray(y)) {
      if (!Array.isArray(x) || !Array.isArray(y)) return void out.push({ path, a: brief(x), b: brief(y) });
      if (x.length !== y.length) out.push({ path: `${path}.length`, a: String(x.length), b: String(y.length) });
      for (let i = 0; i < Math.min(x.length, y.length); i++) walk(x[i], y[i], `${path}[${i}]`, depth + 1);
      return;
    }
    if (ArrayBuffer.isView(x) && ArrayBuffer.isView(y)) {
      const p = x as unknown as ArrayLike<number>;
      const q = y as unknown as ArrayLike<number>;
      if (p.length !== q.length) return void out.push({ path: `${path}.length`, a: String(p.length), b: String(q.length) });
      for (let i = 0; i < p.length; i++) {
        if (!Object.is(p[i], q[i])) {
          out.push({ path: `${path}[${i}]`, a: String(p[i]), b: String(q[i]) });
          break;
        }
      }
      return;
    }
    if (x instanceof Map && y instanceof Map) {
      if (x.size !== y.size) out.push({ path: `${path}.size`, a: String(x.size), b: String(y.size) });
      for (const [k, v] of x) if (y.has(k)) walk(v, y.get(k), `${path}<${String(k)}>`, depth + 1);
      return;
    }
    if (x instanceof Set && y instanceof Set) {
      if (x.size !== y.size) out.push({ path: `${path}.size`, a: String(x.size), b: String(y.size) });
      else for (const k of x) if (!y.has(k)) return void out.push({ path, a: `has ${String(k)}`, b: "missing" });
      return;
    }
    const keys = new Set([...Object.keys(x as object), ...Object.keys(y as object)]);
    for (const k of keys) {
      const sub = path ? `${path}.${k}` : k;
      if (exclude.has(sub) || exclude.has(k)) continue;
      walk((x as Record<string, unknown>)[k], (y as Record<string, unknown>)[k], sub, depth + 1);
    }
  };
  walk(a, b, "", 0);
  return out;
}

/** Collapses array indices, so `orgs[3].x` and `orgs[9].x` count as one finding. */
export function summarise(diffs: Diff[]): { path: string; count: number; a: string; b: string }[] {
  const map = new Map<string, { path: string; count: number; a: string; b: string }>();
  for (const d of diffs) {
    const key = d.path.replace(/\[\d+\]/g, "[*]").replace(/<[^>]*>/g, "<*>");
    const e = map.get(key);
    if (e) e.count++;
    else map.set(key, { path: key, count: 1, a: d.a, b: d.b });
  }
  return [...map.values()];
}
