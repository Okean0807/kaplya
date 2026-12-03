/**
 * Post-processing (lazy chunk, High quality only): bloom for emissive things and microscope-like depth of field.
 *
 * "Selective" bloom works on HDR luminance: the scene is rendered into a half-float target without tone mapping,
 * and only fragments brighter than the threshold bloom. Ordinary lit surfaces stay below it; photosynthesizing
 * cells (emission by light and photosynthesis), toxin clouds, the lamp and sharp specular glints go above it.
 * Depth of field focuses on the selected cell.
 */
import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { BokehPass } from "three/addons/postprocessing/BokehPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";

export class PostFx {
  private composer: EffectComposer;
  private bloom: UnrealBloomPass;
  private bokeh: BokehPass;

  constructor(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera, width: number, height: number) {
    this.composer = new EffectComposer(renderer);
    this.composer.addPass(new RenderPass(scene, camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(width, height), 0.5, 0.4, 1.15);
    this.composer.addPass(this.bloom);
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

  setBloom(on: boolean) {
    this.bloom.enabled = on;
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
