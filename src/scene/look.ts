import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { skyCanvas } from './textures';

/** Renderer-oppsett som i Abela: filmisk tonemapping, sRGB og myke skygger. */
export function configureRenderer(renderer: THREE.WebGLRenderer) {
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
}

/** Miljøkart for refleksjoner: himmel ute, «rom» inne. */
export function makeEnvironments(renderer: THREE.WebGLRenderer) {
  const pm = new THREE.PMREMGenerator(renderer);
  const skyTex = new THREE.CanvasTexture(skyCanvas());
  skyTex.mapping = THREE.EquirectangularReflectionMapping;
  skyTex.colorSpace = THREE.SRGBColorSpace;
  const sky = pm.fromEquirectangular(skyTex).texture;
  const room = pm.fromScene(new RoomEnvironment(), 0.04).texture;
  // kveld: dypblå himmel med varm bylysglød i horisonten
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const g = c.getContext('2d')!;
  const gr = g.createLinearGradient(0, 0, 0, 256);
  gr.addColorStop(0, '#0c1830');
  gr.addColorStop(0.38, '#25446f');
  gr.addColorStop(0.5, '#b07a52');
  gr.addColorStop(0.53, '#2a2420');
  gr.addColorStop(1, '#100d0b');
  g.fillStyle = gr;
  g.fillRect(0, 0, 512, 256);
  const duskTex = new THREE.CanvasTexture(c);
  duskTex.mapping = THREE.EquirectangularReflectionMapping;
  duskTex.colorSpace = THREE.SRGBColorSpace;
  const dusk = pm.fromEquirectangular(duskTex).texture;
  pm.dispose();
  return { sky, room, dusk };
}

/** Sol, himmellys og fyll for eksteriøret. */
export function outdoorLights(center: THREE.Vector3, size: number) {
  const g = new THREE.Group();
  g.name = 'utelys';
  const hemi = new THREE.HemisphereLight(0xeef4fa, 0x6d6150, 0.65);
  hemi.name = 'hemi';
  g.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff0dc, 2.7);
  sun.name = 'sun';
  // Sola står 163° fra modellens +x (mot +z), 28° over horisonten. Modellens +x peker 20° øst for kartnord
  // (docs/omgivelser.md), så sola kommer i virkeligheten fra rett sør (ca. 183°): middagssol, som passer
  // med en lav oktobersol i Trondheim. Gir streiflys over vestfasaden mot Elgeseter gate.
  sun.position.copy(center).add(new THREE.Vector3(-72, 40, 22));
  sun.target.position.copy(center);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  const h = size * 0.75;
  Object.assign(sun.shadow.camera, { left: -h, right: h, top: h, bottom: -h, near: 1, far: 250 });
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.04;
  const fill = new THREE.DirectionalLight(0xdfe8f5, 0.45);
  fill.name = 'fill';
  fill.position.copy(center).add(new THREE.Vector3(40, 30, 50));
  g.add(sun, sun.target, fill);
  return g;
}
