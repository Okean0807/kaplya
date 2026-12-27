/**
 * Focus of a microscope on the selected cell (lazy chunk, High quality, off until it is asked for): the only effect that
 * needs extra passes. The glow of the cells is drawn by `glow-layer.ts` in the picture itself and costs no pass.
 */
import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { BokehPass } from "three/addons/postprocessing/BokehPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";

export class PostFx {
  private composer: EffectComposer;
  private bokeh: BokehPass;

  constructor(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera, width: number, height: number) {
    this.composer = new EffectComposer(renderer);
    this.composer.addPass(new RenderPass(scene, camera));
    this.bokeh = new BokehPass(scene, camera, { focus: 10, aperture: 0.012, maxblur: 0.012 });
    this.bokeh.enabled = false;
    this.composer.addPass(this.bokeh);
    this.composer.addPass(new OutputPass());
    this.composer.setSize(width, height);
  }

  setSize(w: number, h: number, pixelRatio: number) {
    this.composer.setPixelRatio(pixelRatio);
    this.composer.setSize(w, h);
  }

  /** Focus on a point `distance` scene units from the camera, or off with null. */
  setFocus(distance: number | null) {
    this.bokeh.enabled = distance != null;
    if (distance != null) {
      const u = (this.bokeh as unknown as { uniforms: Record<string, { value: number }> }).uniforms;
      u.focus!.value = distance;
    }
  }

  render(dt: number) {
    this.composer.render(dt);
  }

  dispose() {
    this.composer.dispose();
  }
}
