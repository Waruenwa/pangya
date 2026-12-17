import { MaterialPluginBase } from '@babylonjs/core/Materials/materialPluginBase.js';

// Animated highlights in world metres. The water plane stays at the exact
// height used by hazard detection, including during the landing animation.
export class LakeWater extends MaterialPluginBase {
  constructor(material, pond) {
    super(material, 'CrystalRipples', 160, { CRYSTAL_LAKE: false }, true, false);
    this.pond = pond;
    this.registerForExtraEvents = true;
    this._enable(true);
  }

  prepareDefines(defines) {
    defines.CRYSTAL_LAKE = true;
  }

  getUniforms() {
    return {
      ubo: [
        { name: 'lakeBounds', size: 4, type: 'vec4' },
        { name: 'lakePhase', size: 1, type: 'float' },
      ],
      fragment: 'uniform vec4 lakeBounds; uniform float lakePhase;',
    };
  }

  hardBindForSubMesh(buffer) {
    const { position, radiusX, radiusZ } = this.pond;
    buffer.updateFloat4('lakeBounds', position.x, position.z, 1 / radiusX, 1 / radiusZ);
    buffer.updateFloat('lakePhase', this._material.diffuseTexture?.uOffset * 6.2831853);
  }

  getCustomCode(type) {
    if (type !== 'fragment') return null;
    return {
      CUSTOM_FRAGMENT_UPDATE_DIFFUSE: `
      vec2 lakeP = vPositionW.xz - lakeBounds.xy;
      float ripple = sin(lakeP.y*2.9 + sin(lakeP.x*.79+lakePhase*4.) + lakePhase*6. + 2.*sin(lakeP.x*.32+lakeP.y*.65))
        + .55*sin(lakeP.y*5.4-lakeP.x*.55-lakePhase*9.);
      float shore = length(lakeP*lakeBounds.zw)+ripple*.009+sin(lakeP.x*.5+lakeP.y*.27)*.019;
      float waves = sin(lakeP.x*.21 + sin(lakeP.y*.25))*.5+.5;
      vec3 lagoon = mix(vec3(.04,.37,.65),vec3(.075,.61,.77),waves*.36+.55*smoothstep(.2,.76,shore));
      lagoon = mix(lagoon,vec3(.16,.73,.66),smoothstep(.67,.99,shore));
      lagoon = mix(lagoon,vec3(.58,.88,.72),smoothstep(.978,1.02,shore));
      float gleam = smoothstep(1.29,1.55,ripple)*smoothstep(.1,.86,waves);
      baseColor.rgb = lagoon + vec3(.42,.43,.39)*gleam + ripple*.009;
    `,
    };
  }
}
