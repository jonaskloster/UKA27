import * as THREE from 'three';

/**
 * Klipper strålene til innsiden av et telt, så de ikke stikker ut gjennom veggene og taket (synlig utenfra,
 * f.eks. fra helikopteret). `uToLocal` regner fra verden til teltets koordinater, `uTent` er (x0, x1, halv
 * bredde, mønehøyde) og `uSlope` hvor mye taket faller per meter ut fra mønet. Uniformene deles mellom alle
 * materialene, så de oppdateres ett sted.
 */
export interface TentClip {
  uToLocal: { value: THREE.Matrix4 };
  uTent: { value: THREE.Vector4 };
  uSlope: { value: number };
}

const CLIP_PARS_V = /* glsl */ `
  #ifdef TENT_CLIP
    varying vec3 vWorld;
  #endif`;
const CLIP_PARS_F = /* glsl */ `
  #ifdef TENT_CLIP
    uniform mat4 uToLocal;
    uniform vec4 uTent;
    uniform float uSlope;
    varying vec3 vWorld;
  #endif`;
const CLIP_F = /* glsl */ `
  #ifdef TENT_CLIP
    vec3 lp = (uToLocal * vec4(vWorld, 1.0)).xyz;
    if (lp.x < uTent.x || lp.x > uTent.y || abs(lp.z) > uTent.z || lp.y < 0.0 || lp.y > uTent.w - uSlope * abs(lp.z)) discard;
  #endif`;
const clipDefs = (clip?: TentClip) => (clip ? { TENT_CLIP: '' } : {});

/**
 * Lysstråle som synlig kjegle i dis (skybeams, moving heads): additiv, myk kant (tettest i midten sett
 * fra siden) og avtakende langs strålen. Geometrien er en åpen kjegle langs +y med uv.y = 0 ved lampen.
 * `edge` styrer hvor myk kanten er, `falloff` hvor fort strålen tar av. Støtter klippeplanet.
 */
export function beamMaterial(color: THREE.ColorRepresentation, edge = 2.6, falloff = 1.3, clip?: TentClip) {
  return new THREE.ShaderMaterial({
    uniforms: { color: { value: new THREE.Color(color) }, intensity: { value: 0 }, ...clip },
    defines: { EDGE: edge.toFixed(2), FALLOFF: falloff.toFixed(2), ...clipDefs(clip) },
    vertexShader: /* glsl */ `
      #include <common>
      #include <clipping_planes_pars_vertex>
      varying vec3 vN;
      varying vec3 vV;
      varying float vAlong;
      ${CLIP_PARS_V}
      void main() {
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        #ifdef TENT_CLIP
          vWorld = (modelMatrix * vec4(position, 1.0)).xyz;
        #endif
        vN = normalize(normalMatrix * normal);
        vV = -mvPosition.xyz;
        vAlong = uv.y;
        gl_Position = projectionMatrix * mvPosition;
        #include <clipping_planes_vertex>
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 color;
      uniform float intensity;
      varying vec3 vN;
      varying vec3 vV;
      varying float vAlong;
      ${CLIP_PARS_F}
      #include <clipping_planes_pars_fragment>
      void main() {
        #include <clipping_planes_fragment>
        ${CLIP_F}
        float edge = pow(abs(dot(normalize(vN), normalize(vV))), EDGE);
        float fade = pow(1.0 - vAlong, FALLOFF) * smoothstep(0.0, 0.03, vAlong);
        gl_FragColor = vec4(color, intensity * edge * fade);
      }`,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    clipping: true,
    fog: false,
  });
}

/** Åpen kjegle for en stråle: fra `r0` ved lampen til `r1` i enden, `length` lang langs +y. */
export function beamGeometry(length: number, r0: number, r1: number, seg = 24) {
  const g = new THREE.CylinderGeometry(r1, r0, length, seg, 1, true);
  g.translate(0, length / 2, 0);
  return g;
}

/**
 * Samme stråle som `beamMaterial`, men for mange lamper i én InstancedMesh: hver instans har sin egen
 * plassering (instanceMatrix) og sin egen farge og styrke (instanceColor; svart = av). Ett tegnekall
 * for alle strålene.
 */
export function instancedBeamMaterial(edge = 2.2, falloff = 1.0, clip?: TentClip) {
  return new THREE.ShaderMaterial({
    uniforms: { intensity: { value: 1 }, ...clip },
    defines: { EDGE: edge.toFixed(2), FALLOFF: falloff.toFixed(2), ...clipDefs(clip) },
    vertexShader: /* glsl */ `
      #include <common>
      #include <clipping_planes_pars_vertex>
      varying vec3 vN;
      varying vec3 vV;
      varying float vAlong;
      varying vec3 vCol;
      ${CLIP_PARS_V}
      void main() {
        mat4 im = mat4(1.0);
        #ifdef USE_INSTANCING
          im = instanceMatrix;
        #endif
        vCol = vec3(1.0);
        #ifdef USE_INSTANCING_COLOR
          vCol = instanceColor;
        #endif
        vec4 mvPosition = modelViewMatrix * im * vec4(position, 1.0);
        #ifdef TENT_CLIP
          vWorld = (modelMatrix * im * vec4(position, 1.0)).xyz;
        #endif
        vN = normalize(normalMatrix * mat3(im) * normal);
        vV = -mvPosition.xyz;
        vAlong = uv.y;
        gl_Position = projectionMatrix * mvPosition;
        #include <clipping_planes_vertex>
      }`,
    fragmentShader: /* glsl */ `
      uniform float intensity;
      varying vec3 vN;
      varying vec3 vV;
      varying float vAlong;
      varying vec3 vCol;
      ${CLIP_PARS_F}
      #include <clipping_planes_pars_fragment>
      void main() {
        #include <clipping_planes_fragment>
        ${CLIP_F}
        float edge = pow(abs(dot(normalize(vN), normalize(vV))), EDGE);
        float fade = pow(1.0 - vAlong, FALLOFF) * smoothstep(0.0, 0.03, vAlong);
        gl_FragColor = vec4(vCol, intensity * edge * fade);
      }`,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    clipping: true,
    fog: false,
  });
}
