import { MaterialPluginBase } from '@babylonjs/core/Materials/materialPluginBase.js';

// A view-only cutaway through foreground leaves. Keeps the existing batches,
// shadows and physical tree shapes; distant scenery remains opaque.
export class FoliageCutaway extends MaterialPluginBase {
  constructor(material, state) {
    super(material, 'GolfFoliageCutaway', 200, {}, true, false);
    this.state = state;
    this.registerForExtraEvents = true;
    this._enable(true);
  }
  getUniforms() {
    return { ubo: [{ name:'golfCutawayTarget', size:4, type:'vec4' }],
      fragment: 'uniform vec4 golfCutawayTarget;' };
  }
  hardBindForSubMesh(buffer) {
    const { target, radius } = this.state;
    buffer.updateFloat4('golfCutawayTarget', target.x, target.y, target.z, radius);
  }
  getCustomCode(type) {
    if (type !== 'fragment') return null;
    return { CUSTOM_FRAGMENT_MAIN_BEGIN: `
      if (golfCutawayTarget.w > 0.0) {
        vec3 golfRay = golfCutawayTarget.xyz - vEyePosition.xyz;
        float golfT = dot(vPositionW - vEyePosition.xyz, golfRay) / max(dot(golfRay, golfRay), 0.0001);
        if (golfT >= 0.0 && golfT <= 1.0) {
          float golfDistance = length(vPositionW - (vEyePosition.xyz + golfT * golfRay));
          float golfCoverage = smoothstep(golfCutawayTarget.w * 0.7, golfCutawayTarget.w, golfDistance);
          // Screen-stable ordered dithering avoids transparent sorting artifacts.
          vec2 golfPixel = mod(floor(gl_FragCoord.xy), 4.0);
          float golfDither = fract(dot(golfPixel, vec2(0.25, 0.5625))) + 0.03125;
          if (golfCoverage < golfDither) discard;
        }
      }
    ` };
  }
}
