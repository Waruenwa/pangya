import { Engine } from '@babylonjs/core/Engines/engine.js';
import { Scene } from '@babylonjs/core/scene.js';
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera.js';
import { Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import { Color4 } from '@babylonjs/core/Maths/math.color.js';
import { PangyaHitVFX } from '@/game/systems/PangyaHitVFX';

export function preview(canvas) {
  const engine = new Engine(canvas,true,{alpha:true, premultipliedAlpha:false});
  const scene = new Scene(engine);
  scene.clearColor = new Color4(0,0,0,0);
  const camera = new FreeCamera('contact', new Vector3(0,2.4,-5.8),scene);
  camera.setTarget(Vector3.Zero());
  camera.minZ = .1;
  const fx = new PangyaHitVFX(scene);
  let raf, last;
  function clear() {
    cancelAnimationFrame(raf);
    fx.clearActiveEffects();
    scene.render();
  }
  function fire() {
    cancelAnimationFrame(raf);
    engine.resize();
    fx.triggerPangyaHit(Vector3.Zero());
    last = performance.now();
    function draw(now) {
      fx.update({moving:true},Math.max(0,now-last)/1000);
      last = now;
      scene.render();
      if (fx.age < 1.2) raf = requestAnimationFrame(draw);
      else clear();
    }
    draw(last);
  }
  return { fire, clear, dispose() { cancelAnimationFrame(raf); fx.dispose(); scene.dispose(); engine.dispose(); } };
}
