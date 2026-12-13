import { MaterialPluginBase } from '@babylonjs/core/Materials/materialPluginBase.js';

// Cosmetic leaf-tip and blade motion. Wood and the shared interaction volumes
// remain stationary, and the cached shadow uses the rest pose.
export class CourseWind extends MaterialPluginBase {
  constructor(material, clock, blades = false) {
    super(material, 'CloverCourseWind', 170, {}, true, false);
    this.clock = clock;
    this.blades = blades;
    this.registerForExtraEvents = true;
    this._enable(true);
  }

  getUniforms() {
    return {
      ubo: [{ name: 'cloverWindTime', size: 1, type: 'float' }],
      vertex: 'uniform float cloverWindTime;',
      fragment: 'uniform float cloverWindTime;',
    };
  }

  hardBindForSubMesh(buffer) {
    buffer.updateFloat('cloverWindTime', this.clock.seconds);
  }

  getCustomCode(type) {
    if (type === 'vertex') {
      return { CUSTOM_VERTEX_UPDATE_POSITION: `
        #ifdef VERTEXCOLOR
          float cloverPhase = dot(positionUpdated.xz, vec2(.37, .24));
          float cloverBreeze = sin(cloverWindTime * 1.8 + cloverPhase)
            + .38 * sin(cloverWindTime * 2.9 - cloverPhase * .62);
          float cloverFlex = ${this.blades ? 'smoothstep(.34, .60, color.g) * .065' :
            '(.012 + .019 * max(0.0, normalUpdated.y))'};
          positionUpdated.xz += vec2(1.0, -.47) * cloverBreeze * cloverFlex;
        #endif
      ` };
    }
    if (type === 'fragment' && !this.blades) {
      return { CUSTOM_FRAGMENT_UPDATE_DIFFUSE: `
        vec2 leafXZ = vPositionW.xz;
        float leafClusters = sin(leafXZ.x * 7.4 + vPositionW.y * 9.7)
          * sin(leafXZ.y * 8.8 + vPositionW.y * 7.3);
        float crownDetail = 1.0 - smoothstep(19.0, 66.0, distance(vEyePosition.xyz, vPositionW));
        float leafLight = sin(dot(vPositionW, vec3(1.5, .62, 1.2)) - cloverWindTime * 1.9);
        baseColor.rgb *= 1.0 + crownDetail * (.055 * leafClusters + .046 * leafLight * max(0.0, normalW.y));
      ` };
    }
    return null;
  }
}
