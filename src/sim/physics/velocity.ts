export type FlowSample = { x: number; y: number; z: number };

export type FlowEnv = {
  cx: number;
  cy: number;
  radius: number;
  stir: number;
  /** 1 at 20 °C freshwater. Higher viscosity lowers the whole field. */
  mobility: number;
  time: number;
};

/**
 * Background drift plus a stir-driven circulation.
 * Not a Navier–Stokes solve: the terms are separable so a later solver can replace either one.
 */
export class VelocityField {
  sample(x: number, y: number, _z: number, env: FlowEnv): FlowSample {
    const dx = x - env.cx;
    const dy = y - env.cy;
    const d = Math.hypot(dx, dy) || 1;
    const edge = 1 - d / (env.radius + 1);
    const damp = Math.max(0.15, env.mobility);
    const drift = 3.2 * damp;
    const bgx = Math.sin(env.time * 0.07 + 0.4) * drift;
    const bgy = Math.cos(env.time * 0.05) * drift * 0.65;
    const spin = (9 * Math.max(0, edge) + env.stir) * damp;
    return {
      x: (-dy / d) * spin + bgx,
      y: (dx / d) * spin + bgy,
      z: 0,
    };
  }
}
