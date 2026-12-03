/** WebGL2 check. Kept free of three.js so the main bundle can use it before loading the 3D chunk. */
export function webgl2Available(): boolean {
  try {
    if (typeof document === "undefined") return false;
    const canvas = document.createElement("canvas");
    const gl = canvas.getContext("webgl2");
    if (!gl) return false;
    gl.getExtension("WEBGL_lose_context")?.loseContext();
    return true;
  } catch {
    return false;
  }
}

const KEY = "kaplya-view3d";
const QUALITY_KEY = "kaplya-view3d-quality";

export function loadViewMode(): "2d" | "3d" {
  try {
    return localStorage.getItem(KEY) === "3d" ? "3d" : "2d";
  } catch {
    return "2d";
  }
}

export function saveViewMode(mode: "2d" | "3d") {
  try {
    localStorage.setItem(KEY, mode);
  } catch {
    /* storage unavailable: the choice just is not remembered */
  }
}

export function loadQualityChoice(): string {
  try {
    return localStorage.getItem(QUALITY_KEY) ?? "auto";
  } catch {
    return "auto";
  }
}

export function saveQualityChoice(value: string) {
  try {
    localStorage.setItem(QUALITY_KEY, value);
  } catch {
    /* ignore */
  }
}
