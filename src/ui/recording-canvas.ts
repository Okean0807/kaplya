/**
 * A canvas for tests that remembers how far from the middle of the drop every body really reaches. It follows the
 * transforms and the pen as a browser does, so the test sees the picture itself and not the numbers it was made with.
 */
type M = [number, number, number, number, number, number];
export type Mark = { x: number; y: number };

const mul = (a: M, b: M): M => [a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1], a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3], a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5]];

/** `seen` gets the points of every painted shape in the pixels of the canvas, with half of the pen around them. */
export function recordingContext(seen: (points: readonly Mark[], pen: number, at: M, clipped: boolean) => void): CanvasRenderingContext2D {
  let m: M = [1, 0, 0, 1, 0, 0];
  let pen = 1;
  let alpha = 1;
  let clipped = false;
  let ink: unknown = "#000";
  const stack: { m: M; pen: number; alpha: number; clipped: boolean; ink: unknown }[] = [];
  let path: Mark[] = [];
  let last: Mark = { x: 0, y: 0 };
  const put = (x: number, y: number) => {
    last = { x, y };
    path.push({ x: m[0] * x + m[2] * y + m[4], y: m[1] * x + m[3] * y + m[5] });
  };
  const curve = (f: (t: number) => Mark) => {
    const pts = Array.from({ length: 8 }, (_, i) => f((i + 1) / 8));
    for (const p of pts) put(p.x, p.y);
  };
  const ellipse = (x: number, y: number, a: number, b: number, turn: number, from: number, to: number, back = false) => {
    let span = to - from;
    if (Math.abs(span) >= Math.PI * 2) span = Math.PI * 2;
    else if (!back && span < 0) span += Math.PI * 2;
    else if (back && span > 0) span -= Math.PI * 2;
    for (let i = 0; i <= 24; i++) {
      const t = from + (span * i) / 24;
      const [u, v] = [Math.cos(t) * a, Math.sin(t) * b];
      put(x + u * Math.cos(turn) - v * Math.sin(turn), y + u * Math.sin(turn) + v * Math.cos(turn));
    }
  };
  // a wash that nobody can see is no part of a body
  const clear = () => alpha < 0.02 || ink === "transparent" || (typeof ink === "string" && /,\s*0(\.0\d*)?\)$/.test(ink));
  const show = (width: number) => {
    if (path.length && !clear()) seen(path, (width / 2) * Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2])), m, clipped);
  };
  const own: Record<string, unknown> = {
    save: () => stack.push({ m, pen, alpha, clipped, ink }),
    restore: () => {
      const s = stack.pop();
      if (s) ({ m, pen, alpha, clipped, ink } = s);
    },
    setTransform: (a: number, b: number, c: number, d: number, e: number, f: number) => (m = [a, b, c, d, e, f]),
    getTransform: () => ({ a: m[0], b: m[1], c: m[2], d: m[3], e: m[4], f: m[5] }),
    transform: (a: number, b: number, c: number, d: number, e: number, f: number) => (m = mul(m, [a, b, c, d, e, f])),
    translate: (x: number, y: number) => (m = mul(m, [1, 0, 0, 1, x, y])),
    scale: (x: number, y: number) => (m = mul(m, [x, 0, 0, y, 0, 0])),
    rotate: (a: number) => (m = mul(m, [Math.cos(a), Math.sin(a), -Math.sin(a), Math.cos(a), 0, 0])),
    clip: () => (clipped = true),
    beginPath: () => (path = []),
    moveTo: put,
    lineTo: put,
    arc: (x: number, y: number, r: number, from: number, to: number, back?: boolean) => ellipse(x, y, r, r, 0, from, to, back),
    ellipse,
    rect: (x: number, y: number, w: number, h: number) => (put(x, y), put(x + w, y), put(x + w, y + h), put(x, y + h)),
    roundRect: (x: number, y: number, w: number, h: number) => (put(x + w / 2, y), put(x + w, y + h / 2), put(x + w / 2, y + h), put(x, y + h / 2)),
    quadraticCurveTo: (cx: number, cy: number, x: number, y: number) => {
      const p = last;
      curve((t) => ({ x: (1 - t) ** 2 * p.x + 2 * t * (1 - t) * cx + t * t * x, y: (1 - t) ** 2 * p.y + 2 * t * (1 - t) * cy + t * t * y }));
    },
    bezierCurveTo: (ax: number, ay: number, bx: number, by: number, x: number, y: number) => {
      const p = last;
      const at = (t: number, a: number, b: number, c: number, d: number) => (1 - t) ** 3 * a + 3 * t * (1 - t) ** 2 * b + 3 * t * t * (1 - t) * c + t ** 3 * d;
      curve((t) => ({ x: at(t, p.x, ax, bx, x), y: at(t, p.y, ay, by, y) }));
    },
    fill: () => show(0),
    stroke: () => show(pen),
    createRadialGradient: () => ({ addColorStop: () => {} }),
    createLinearGradient: () => ({ addColorStop: () => {} }),
    measureText: () => ({ width: 10 }),
  };
  return new Proxy(own, {
    get: (t, k: string) => (k === "globalAlpha" ? alpha : k === "lineWidth" ? pen : (t[k] ?? (() => undefined))),
    set: (t, k: string, v) => {
      if (k === "globalAlpha") alpha = v as number;
      else if (k === "lineWidth") pen = v as number;
      else if (k === "fillStyle" || k === "strokeStyle") ink = v;
      else t[k] = v;
      return true;
    },
  }) as unknown as CanvasRenderingContext2D;
}
