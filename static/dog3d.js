/* 3D-такса Кулик — реалистичная версия.
   Тело — одна сетка со скелетом (генерируется tools/dog3d/build.mjs → dog3d/kulik.bin).
   Шерсть — шейдер с волосками по направлению роста и короткими «слоями» по краю,
   глаза с радужкой и веками, уши из тонкой кожи, свет с отражениями окружения.

   Использование:
     const { createDog3D } = await import("/static/dog3d.js");
     const dog = createDog3D(el, { color: "red", mood: "happy", onTap: () => … });
     // сетка грузится из dog3d/kulik.bin; можно передать готовый ArrayBuffer: { data }
     await dog.ready;
     dog.play("spin"); dog.setMood("sleep"); dog.setColor("blacktan"); dog.dispose();
*/
import * as THREE from "./vendor/three.module.min.js";
import { RoomEnvironment } from "./vendor/RoomEnvironment.js";

// окрасы: основной, чепрак (темнее по спине), подпалины, уши
export const PALETTES = {
  red: { noBrows: true, base: "#96481B", saddle: "#3E1A0A", tan: "#C47C40", tanK: 0.5, ear: "#5A220D", lid: "#5E2410" },
  blacktan: { base: "#2B201D", saddle: "#141010", tan: "#B5672D", tanK: 1, ear: "#1E1715", lid: "#1E1715" },
  choco: { base: "#5B3321", saddle: "#341A10", tan: "#B57747", tanK: 1, ear: "#3E2215", lid: "#3E2215" },
};

const MOODS = {
  normal: { wag: 6, wagAmp: 0.22, tail: 0.12, head: 0, ear: 0, eye: 1, tongue: 0, breath: 1.3 },
  happy: { wag: 14, wagAmp: 0.45, tail: 0.75, head: 0.1, ear: 0.12, eye: 1, tongue: 1, breath: 2.6 },
  hungry: { wag: 5, wagAmp: 0.2, tail: 0.35, head: 0.14, ear: 0.08, eye: 1, tongue: 0, breath: 1.3 },
  sad: { wag: 1.5, wagAmp: 0.06, tail: -0.25, head: -0.32, ear: -0.08, eye: 0.55, tongue: 0, breath: 1 },
  bored: { wag: 2, wagAmp: 0.08, tail: -0.05, head: -0.15, ear: -0.04, eye: 0.7, tongue: 0, breath: 1.1 },
  sleep: { wag: 0, wagAmp: 0, tail: 0, head: 0, ear: -0.05, eye: 0, tongue: 0, breath: 0.75 },
};

export function isWebGLAvailable() {
  try {
    const c = document.createElement("canvas");
    return !!(window.WebGLRenderingContext && (c.getContext("webgl2") || c.getContext("webgl")));
  } catch { return false; }
}

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const sstep = (v, a, b) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const damp = (cur, target, k, dt) => cur + (target - cur) * (1 - Math.exp(-k * dt));
const rand = (a, b) => a + Math.random() * (b - a);

/* ---------- загрузка сетки ---------- */
const meshCache = new Map();
function loadMesh(url) {
  if (!meshCache.has(url)) meshCache.set(url, fetch(url).then((r) => { if (!r.ok) throw new Error("kulik.bin " + r.status); return r.arrayBuffer(); }).then(parseMesh));
  return meshCache.get(url);
}
function parseMesh(buf) {
  const dv = new DataView(buf);
  const jl = dv.getUint32(0, true);
  const meta = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, jl)).replace(/\0+$/, ""));
  let o = 4 + jl;
  const take = (Type, n) => { const a = new Type(buf, o, n); o += a.byteLength; o += (4 - (o % 4)) % 4; return a; };
  const V = meta.verts;
  const p16 = take(Int16Array, V * 3), n8 = take(Int8Array, V * 3);
  const si = take(Uint8Array, V * 4), sw = take(Uint8Array, V * 4), zone = take(Uint8Array, V * 4);
  const idx = take(meta.idx32 ? Uint32Array : Uint16Array, meta.tris * 3);
  const pos = new Float32Array(V * 3), nor = new Float32Array(V * 3);
  for (let i = 0; i < V * 3; i++) { pos[i] = p16[i] * meta.q; nor[i] = n8[i] / 127; }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.BufferAttribute(nor, 3));
  g.setAttribute("skinIndex", new THREE.Uint16BufferAttribute(Uint16Array.from(si), 4));
  g.setAttribute("skinWeight", new THREE.BufferAttribute(Float32Array.from(sw, (v) => v / 255), 4));
  g.setAttribute("color", new THREE.BufferAttribute(new Float32Array(V * 3), 3));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  g.computeBoundingSphere();
  return { meta, geo: g, zone };
}

/* ---------- шерсть: шейдер поверх физического материала ---------- */
const FUR_COMMON = `
  uniform float uH; uniform float uLen; uniform float uDens; uniform float uEar;
  varying vec3 vFP; varying vec3 vCombO; varying vec3 vCombV;`;
const NOISE = `
  float fh(vec3 p){ p = fract(p*0.3183099+0.1); p *= 17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
  float fn(vec3 x){ vec3 i=floor(x), f=fract(x); f=f*f*(3.0-2.0*f);
    return mix(mix(mix(fh(i),fh(i+vec3(1,0,0)),f.x),mix(fh(i+vec3(0,1,0)),fh(i+vec3(1,1,0)),f.x),f.y),
               mix(mix(fh(i+vec3(0,0,1)),fh(i+vec3(1,0,1)),f.x),mix(fh(i+vec3(0,1,1)),fh(i+vec3(1,1,1)),f.x),f.y),f.z); }`;
function furMaterial(h, opts = {}) {
  const m = new THREE.MeshPhysicalMaterial({
    vertexColors: !opts.color, color: opts.color || "#ffffff",
    roughness: 0.55, sheen: 0.4, sheenRoughness: 0.35, sheenColor: new THREE.Color("#d09a68"),
    envMapIntensity: 0.4, specularIntensity: 0.45,
  });
  m.userData.u = { uH: { value: h }, uLen: { value: opts.len ?? 0.0022 }, uDens: { value: opts.dens ?? 1150 }, uEar: { value: opts.ear ? 1 : 0 } };
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, m.userData.u);
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\n" + FUR_COMMON)
      .replace("#include <skinning_vertex>", `#include <skinning_vertex>
        vec3 cdir = uEar > 0.5 ? vec3(0.15,-1.0,0.0) : (position.y < 0.12 && abs(position.x) < 0.3 ? vec3(-0.1,-1.0,0.0) : normalize(vec3(-1.0,-0.4,0.0)));
        vec3 nn = normalize(objectNormal);
        vec3 cm = cdir - nn * dot(cdir, nn); cm = length(cm) > 1e-4 ? normalize(cm) : vec3(0.0,-1.0,0.0);
        transformed += nn * uLen * uH + cm * uLen * 1.4 * uH * uH;
        vFP = position; vCombO = cm; vCombV = normalize(normalMatrix * cm);`);
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", "#include <common>\n" + FUR_COMMON + NOISE)
      .replace("#include <clipping_planes_fragment>", `#include <clipping_planes_fragment>
        vec3 fq = vFP * uDens; vec3 fc = normalize(vCombO);
        vec3 fs = fq - fc * dot(fq, fc) * 0.86;
        float strand = fn(fs) * 0.62 + fn(fs * 2.7 + 11.0) * 0.38;
        if (uH > 0.0 && strand < 0.38 + uH * 0.5) discard;`)
      .replace("#include <color_fragment>", `#include <color_fragment>
        float mott = fn(vFP * 38.0) * 0.6 + fn(vFP * 95.0 + 3.0) * 0.4;   // крупные переливы окраса
        diffuseColor.rgb *= (0.92 + 0.14 * strand) * (0.9 + 0.2 * mott) * (uH > 0.0 ? 0.9 + 0.2 * uH : 1.0);`)
      .replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>
        { vec3 bt = cross(normal, normalize(vCombV)); normal = normalize(normal + bt * (strand - 0.5) * 0.32); }`)
      .replace("#include <opaque_fragment>", `
        { // пушок по контуру: короткая шерсть светится на просвет
          float ndv = clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0);
          float rimF = pow(1.0 - ndv, 2.6);
          outgoingLight += diffuseColor.rgb * vec3(1.1, 0.95, 0.8) * rimF * 0.2; }
        #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => "kulik-fur";
  return m;
}

/* ---------- текстуры ---------- */
function canvasTex(w, h, draw) {
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  draw(c.getContext("2d"), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}
// глаз: верхний полюс сферы (после поворота смотрит вперёд) — зрачок и радужка
const irisTex = () => canvasTex(256, 256, (g, w, h) => {
  g.fillStyle = "#1c0f08"; g.fillRect(0, 0, w, h);
  const pupil = h * 0.15, iris = h * 0.4;
  for (let x = 0; x < w; x++) {
    const a = (x / w) * Math.PI * 2, n = 0.5 + 0.35 * Math.sin(a * 31) * Math.sin(a * 9 + 1) + (Math.random() - 0.5) * 0.5;
    const grd = g.createLinearGradient(0, pupil, 0, iris);
    grd.addColorStop(0, `rgb(${60 + 26 * n},${30 + 12 * n},${10 + 4 * n})`);
    grd.addColorStop(0.5, `rgb(${120 + 45 * n},${64 + 22 * n},${22 + 8 * n})`);
    grd.addColorStop(1, `rgb(${30 + 8 * n},${15 + 4 * n},7)`);
    g.fillStyle = grd; g.fillRect(x, pupil, 1, iris - pupil);
  }
  g.fillStyle = "#030201"; g.fillRect(0, 0, w, pupil);
});
const shadowTex = () => canvasTex(128, 128, (g, w) => {
  const gr = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2);
  gr.addColorStop(0, "rgba(30,15,8,.5)"); gr.addColorStop(0.6, "rgba(30,15,8,.18)"); gr.addColorStop(1, "rgba(30,15,8,0)");
  g.fillStyle = gr; g.fillRect(0, 0, w, w);
});
const heartTex = () => canvasTex(128, 128, (g, s) => {
  g.translate(s / 2, s / 2 + 6); g.scale(s / 64, s / 64);
  g.beginPath(); g.moveTo(0, 20);
  g.bezierCurveTo(-30, 2, -26, -24, -8, -22); g.bezierCurveTo(-3, -21, 0, -17, 0, -13);
  g.bezierCurveTo(0, -17, 3, -21, 8, -22); g.bezierCurveTo(26, -24, 30, 2, 0, 20); g.closePath();
  g.fillStyle = "#FF5F7E"; g.fill(); g.lineWidth = 3; g.strokeStyle = "#fff"; g.stroke();
});
const zTex = () => canvasTex(128, 128, (g, s) => {
  g.font = `800 ${s * 0.8}px Nunito, system-ui, sans-serif`; g.textAlign = "center"; g.textBaseline = "middle";
  g.lineWidth = 12; g.strokeStyle = "rgba(70,90,170,.85)"; g.strokeText("z", s / 2, s / 2);
  g.fillStyle = "#fff"; g.fillText("z", s / 2, s / 2);
});

/* ---------- ухо: тонкий кожаный «лист», огибает щёку ---------- */
function earGeometry(side) {
  const g = new THREE.SphereGeometry(1, 44, 32);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const t = (1 - y) / 2;                                   // 0 — у основания, 1 — кончик
    // контур: узко у основания, широкая округлая «лопасть» книзу
    const width = 0.041 * (0.42 + 0.58 * Math.sin(Math.min(1, t * 1.3) * Math.PI * 0.5)) * Math.sqrt(Math.max(0.0, 1 - Math.max(0, (t - 0.72) / 0.28) ** 2.2));
    const X = x * width - 0.016 * t + 0.008;                 // висит за глазом, чуть назад
    const Y = -t * 0.132 + 0.006 * x * x * t;
    const thick = 0.0018 + 0.0045 * (1 - t) ** 2;
    let Z = z * thick;
    Z += -2.5 * X * X * (1 - t * 0.5) + 0.008 * Math.sin(t * Math.PI * 0.9) + 0.004 * t;   // огибает щёку, низ чуть наружу
    if (t < 0.18) Z -= (0.18 - t) * 0.06 * (x > 0 ? 1 : 0.3);  // складка у основания
    p.setXYZ(i, X, Y, Z * side);
  }
  g.computeVertexNormals();
  return g;
}

/* ---------- сборка ---------- */
function buildDog({ meta, geo, zone }, furLayers) {
  const model = new THREE.Group();
  const bones = {}, boneWorld = {};
  for (const b of meta.bones) {
    const bone = new THREE.Bone(); bone.name = b.n;
    boneWorld[b.n] = new THREE.Vector3(b.x, b.y, b.z);
    if (b.p) { bone.position.copy(boneWorld[b.n]).sub(boneWorld[b.p]); bones[b.p].add(bone); }
    else { bone.position.copy(boneWorld[b.n]); model.add(bone); }
    bones[b.n] = bone;
  }
  const skeleton = new THREE.Skeleton(meta.bones.map((b) => bones[b.n]));
  model.updateMatrixWorld(true);

  const shells = [];
  const mats = [];
  for (let i = 0; i <= furLayers; i++) {
    const mat = furMaterial(furLayers ? i / furLayers : 0);
    const m = new THREE.SkinnedMesh(geo, mat);
    m.bind(skeleton);
    m.frustumCulled = false;
    m.castShadow = i === 0; m.receiveShadow = i === 0;
    m.renderOrder = i;
    model.add(m); shells.push(m); mats.push(mat);
  }
  // положить объект на кость по мировой точке (в позе покоя кости не повёрнуты)
  const attach = (obj, bone, world) => { obj.position.copy(world).sub(boneWorld[bone]); bones[bone].add(obj); return obj; };

  // глаза: глазное яблоко с радужкой, блестящая роговица, веки
  const iris = irisTex();
  const eyeMat = new THREE.MeshPhysicalMaterial({ map: iris, roughness: 0.6, clearcoat: 0.45, clearcoatRoughness: 0.06, envMapIntensity: 0.04, specularIntensity: 0.6 });
  const lidMat = new THREE.MeshStandardMaterial({ color: "#7A3416", roughness: 0.8 });
  const eyes = [];
  const er = meta.eye.r;
  for (const s of [1, -1]) {
    const c = new THREE.Vector3(meta.eye.c[0], meta.eye.c[1], meta.eye.c[2] * s);
    const holder = attach(new THREE.Group(), "head", c);
    holder.quaternion.setFromUnitVectors(new THREE.Vector3(1, 0, 0), new THREE.Vector3(0.8, 0.04, 0.6 * s).normalize());
    const ballG = new THREE.SphereGeometry(er, 40, 28); ballG.rotateZ(-Math.PI / 2);
    const ball = new THREE.Mesh(ballG, eyeMat);
    ball.position.x = -er * 0.18;   // глаз чуть глубже в глазнице
    holder.add(ball);
    const lidR = er * 1.1;
    const upper = new THREE.Group(), lower = new THREE.Group();
    upper.add(new THREE.Mesh(new THREE.SphereGeometry(lidR, 32, 12, 0, Math.PI * 2, 0, 0.86), lidMat));
    lower.add(new THREE.Mesh(new THREE.SphereGeometry(lidR, 32, 10, 0, Math.PI * 2, Math.PI - 0.6, 0.6), lidMat));
    holder.add(upper, lower);
    eyes.push({ holder, ball, upper, lower });
  }

  // уши — на голове, качаются пружиной
  const ears = [];
  const earLayers = Math.min(furLayers, 3);
  const earMats = [];
  for (let i = 0; i <= earLayers; i++) earMats.push(furMaterial(earLayers ? i / earLayers : 0, { color: new THREE.Color("#6E2C12"), ear: true, len: 0.0014 }));
  for (const s of [1, -1]) {
    const pivot = attach(new THREE.Group(), "head", new THREE.Vector3(meta.ear.c[0], meta.ear.c[1], meta.ear.c[2] * s));
    const geoE = earGeometry(s);
    for (const [i, mat] of earMats.entries()) {
      const m = new THREE.Mesh(geoE, mat); m.castShadow = i === 0; m.renderOrder = i; pivot.add(m);
    }
    pivot.userData = { side: s, v: 0, a: 0, vx: 0, ax: 0 };
    ears.push(pivot);
  }

  // пасть изнутри и язык
  const mouth = attach(new THREE.Mesh(new THREE.SphereGeometry(1, 24, 12), new THREE.MeshStandardMaterial({ color: "#3a1216", roughness: 0.8 })), "head", new THREE.Vector3(0.288, 0.352, 0));
  mouth.scale.set(0.034, 0.005, 0.01);
  const tongueG = new THREE.SphereGeometry(1, 32, 16);
  { const p = tongueG.attributes.position; for (let i = 0; i < p.count; i++) { const z = p.getZ(i), y = p.getY(i); if (y > 0) p.setY(i, y - 0.18 * (1 - z * z)); } tongueG.computeVertexNormals(); }
  const tongue = attach(new THREE.Mesh(tongueG, new THREE.MeshPhysicalMaterial({ color: "#D9607A", roughness: 0.35, clearcoat: 0.6, clearcoatRoughness: 0.2 })), "jaw", new THREE.Vector3(0.318, 0.343, 0));
  tongue.scale.set(0.028, 0.0045, 0.012); tongue.rotation.z = -0.35;

  // вибриссы: усы на морде и пара волосков над глазами — тонкие тёмные изогнутые волоски
  const whiskerMat = new THREE.MeshStandardMaterial({ color: "#2a1c15", roughness: 0.5, transparent: true, opacity: 0.75 });
  const whisker = (root, dir, len, bend, r0) => {
    const pts = [];
    for (let i = 0; i <= 8; i++) { const t = i / 8; pts.push(new THREE.Vector3(dir.x * len * t, dir.y * len * t - bend * t * t, dir.z * len * t)); }
    const m = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 8, r0, 4), whiskerMat);
    m.geometry.translate(root.x, root.y, root.z);
    return m;
  };
  const wg = new THREE.Group();
  for (const s of [1, -1]) {
    for (let i = 0; i < 6; i++) {
      const root = new THREE.Vector3(0.318 + (i % 3) * 0.008, 0.37 - Math.floor(i / 3) * 0.008, 0.0185 * s);
      const dir = new THREE.Vector3(0.35 - (i % 3) * 0.25, 0.05 - Math.floor(i / 3) * 0.12, 0.92 * s).normalize();
      wg.add(whisker(root, dir, 0.02 + (i % 3) * 0.005, 0.004, 0.0002));
    }
    wg.add(whisker(new THREE.Vector3(0.262, 0.442, 0.028 * s), new THREE.Vector3(0.6, 0.55, 0.55 * s).normalize(), 0.011, 0.002, 0.00017));
  }
  attach(wg, "head", new THREE.Vector3(0, 0, 0));

  return { model, bones, skeleton, shells, mats, eyes, ears, earMats, lidMat, tongue, zone, geo, meta };
}

function paint(dog, pal) {
  const base = new THREE.Color(pal.base), saddle = new THREE.Color(pal.saddle), tan = new THREE.Color(pal.tan), black = new THREE.Color("#120c0a");
  const col = dog.geo.attributes.color, z = dog.zone, c = new THREE.Color(), P = dog.geo.attributes.position.array;
  for (let i = 0; i < col.count; i++) {
    const s = z[i * 4] / 255, b = z[i * 4 + 2] / 255, ao = z[i * 4 + 3] / 255;
    let t = z[i * 4 + 1] / 255;
    if (pal.noBrows) {   // у рыжей таксы нет подпалых «бровей»
      const d = Math.hypot(P[i * 3] - 0.258, P[i * 3 + 1] - 0.446, Math.abs(P[i * 3 + 2]) - 0.025);
      t *= sstep(d, 0.008, 0.016);
    }
    c.copy(base).lerp(saddle, s * 0.95).lerp(tan, t * pal.tanK).lerp(black, b);
    c.multiplyScalar(0.3 + 0.7 * ao * ao);
    col.setXYZ(i, c.r, c.g, c.b);
  }
  col.needsUpdate = true;
  for (const m of dog.earMats) m.color.set(pal.ear);
  dog.lidMat.color.set(pal.lid);
}

/* ---------- сцена и поведение ---------- */
export function createDog3D(container, opts = {}) {
  const coarse = window.matchMedia?.("(pointer: coarse)").matches;
  const o = { headScale: 1.17, color: "red", mood: "normal", yaw: -0.55, interactive: true, onTap: null, fur: 0, shadows: true,
    src: new URL("./dog3d/kulik.bin", import.meta.url).href, ...opts };
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "high-performance" });
  const DPR = Math.min(window.devicePixelRatio || 1, 2.5);
  renderer.setPixelRatio(DPR);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.95;
  renderer.shadowMap.enabled = o.shadows;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const canvas = renderer.domElement;
  canvas.style.cssText = "display:block;width:100%;height:100%;touch-action:pan-y;-webkit-tap-highlight-color:transparent";
  container.appendChild(canvas);

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  const env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = env;
  const camera = o.camera || new THREE.PerspectiveCamera(17, 1, 0.05, 20);

  scene.add(new THREE.HemisphereLight("#fff3e3", "#6b4330", 0.55));
  const key = new THREE.DirectionalLight("#fff0dc", 2.3);
  key.position.set(0.9, 1.6, 1.2); key.castShadow = o.shadows;
  key.shadow.mapSize.set(1024, 1024); key.shadow.bias = -0.0004; key.shadow.normalBias = 0.002; key.shadow.radius = 4;
  Object.assign(key.shadow.camera, { left: -0.55, right: 0.55, top: 0.55, bottom: -0.55, near: 0.5, far: 4 });
  scene.add(key, key.target);
  const rim = new THREE.DirectionalLight("#d8e6ff", 1.5); rim.position.set(-1.2, 0.9, -1.0); scene.add(rim);
  const fill = new THREE.DirectionalLight("#ffe2d0", 0.45); fill.position.set(-0.8, 0.3, 1.2); scene.add(fill);

  const ground = new THREE.Mesh(new THREE.PlaneGeometry(3, 3), new THREE.ShadowMaterial({ opacity: 0.22 }));
  ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);
  const blob = new THREE.Mesh(new THREE.PlaneGeometry(0.95, 0.36), new THREE.MeshBasicMaterial({ map: shadowTex(), transparent: true, depthWrite: false }));
  blob.rotation.x = -Math.PI / 2; blob.position.y = 0.0008;

  const world = new THREE.Group(); scene.add(world);   // поворот пальцем
  world.add(blob);

  const hTex = heartTex(), zT = zTex(), sprites = [];
  const spawn = (tex, at, life, vel, size) => {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
    s.position.copy(at); s.scale.setScalar(size); scene.add(s);
    sprites.push({ s, life, age: 0, vel, size });
  };

  let dog = null, mood = MOODS[o.mood] ? o.mood : "normal", palette = PALETTES[o.color] ? o.color : "red";
  let alive = true;
  const M = { ...MOODS[mood] };
  const st = {
    t: 0, yaw: o.yaw, yawV: 0, lastDrag: -9, lie: mood === "sleep" ? 1 : 0,
    headYaw: 0, headPitch: 0, headTilt: 0, tgtYaw: 0, tgtPitch: 0, tgtTilt: 0, nextIdle: 2,
    blink: 0, nextBlink: 1.5, eye: 1, jaw: 0, tongue: 0, pointer: null, pointerAt: -9, zTimer: 0,
    action: null, queue: [], wag: 0, boost: 0, prevY: 0, prevP: 0, sniff: 0, nextTwitch: 4,
  };
  // пружина второго порядка: частота f (Гц), демпфирование z (<1 — с лёгким перелётом)
  const springs = {};
  function spring(key, target, f, z, dt) {
    const sp = springs[key] || (springs[key] = { x: target, v: 0 });
    const w = 2 * Math.PI * f, n = dt > 0.02 ? 3 : 1, h = dt / n;
    for (let i = 0; i < n; i++) { sp.v += (w * w * (target - sp.x) - 2 * z * w * sp.v) * h; sp.x += sp.v * h; }
    return sp.x;
  }
  const headWorld = () => dog.bones.head.localToWorld(new THREE.Vector3(0.03, 0.07, 0));

  /* трюки: каждый задаёт части позы по прогрессу k = 0…1 */
  let pose = {};
  // «горб» от 0 до 1 до 0 на отрезке [a, b]
  const bump = (k, a, b) => (k <= a || k >= b ? 0 : Math.sin(((k - a) / (b - a)) * Math.PI));
  const ACTIONS = {
    // прыжок по фазам: присел → толчок → в воздухе поджал лапы → мягко приземлился
    hop: { dur: 1.05, run(k) {
      const crouch = bump(k, 0, 0.27), air = bump(k, 0.25, 0.68), land = bump(k, 0.64, 0.9);
      pose.y = 0.085 * air - 0.02 * crouch - 0.017 * land;
      pose.pitch = -0.06 * crouch + 0.15 * bump(k, 0.2, 0.47) - 0.11 * bump(k, 0.45, 0.7) + 0.03 * land;
      pose.front = 0.6 * air - 0.12 * crouch; pose.hind = -0.55 * air;
      pose.bend = crouch * 0.9 + land * 0.7;                // сгибаем колени и скакательные суставы
      pose.headDip = -0.2 * crouch + 0.1 * bump(k, 0.28, 0.55) - 0.22 * land;
      st.boost = 1;
    } },
    // кружится: голова ведёт, тело наклоняется в поворот, лапы семенят
    spin: { dur: 1.6, run(k) {
      const e = k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2;
      pose.spin = e * Math.PI * 2;
      pose.y = 0.01 * Math.abs(Math.sin(k * Math.PI * 7));
      pose.roll = 0.1 * Math.sin(k * Math.PI);
      pose.lead = 0.55 * Math.sin(k * Math.PI);
      pose.trot = Math.sin(k * Math.PI) ** 0.5; st.boost = 1;
    } },
    bark: { dur: 1.0, run(k) {
      const b = Math.max(0, Math.sin(k * Math.PI * 3)) ** 2 * (k < 0.7 ? 1 : 0);
      st.jaw = Math.max(st.jaw, 0.45 * b); pose.bark = b; pose.y = -0.004 * b; pose.headDip = 0.06 * b; st.boost = 0.6;
    } },
    // лапу: сначала переносит вес на другую сторону, потом поднимает лапу
    paw: { dur: 2.0, run(k) {
      const shift = sstep(k, 0, 0.18) * (1 - sstep(k, 0.85, 1));
      const up = sstep(k, 0.12, 0.32) * (1 - sstep(k, 0.78, 0.94));
      pose.roll = -0.06 * shift; pose.paw = up; pose.headDip = 0.06 * up;
      st.tgtTilt = 0.32 * up;
    } },
    // радостно виляет всей задней частью
    wiggle: { dur: 1.3, run(k) { pose.wiggle = bump(k, 0, 1) ** 0.6; st.boost = 1; } },
    // отряхивается: волна от головы к хвосту
    shake: { dur: 1.1, run(k) {
      pose.shake = bump(k, 0, 1) ** 0.6;
      if (dog) for (const e of dog.ears) e.userData.vx += Math.sin(st.t * 38) * pose.shake * 1.8;
    } },
  };
  function play(name) {
    if (!ACTIONS[name]) return;
    if (mood === "sleep") setMood("normal");
    if (st.action) { if (st.queue.length < 3) st.queue.push(name); } else st.action = { name, t: 0 };
  }
  function setMood(m) { if (MOODS[m]) mood = m; }
  function setColor(name) { if (PALETTES[name] && name !== palette) { palette = name; if (dog) paint(dog, PALETTES[name]); } }
  function hearts(n = 3) {
    if (!dog) return;
    const h = headWorld();
    for (let i = 0; i < n; i++) spawn(hTex, h.clone().add(new THREE.Vector3(rand(-0.03, 0.03), rand(0, 0.02), rand(-0.03, 0.03))), 1.4 + i * 0.15, new THREE.Vector3(rand(-0.03, 0.03), rand(0.12, 0.17), 0), rand(0.035, 0.05));
  }

  /* ввод */
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  let drag = null;
  const toNdc = (e) => { const r = canvas.getBoundingClientRect(); ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1); return ndc; };
  const onDown = (e) => { drag = { y: e.clientY, moved: 0, id: e.pointerId, last: e.clientX, time: performance.now() }; };
  const onMove = (e) => {
    toNdc(e); st.pointer = ndc.clone(); st.pointerAt = st.t;
    if (!drag || e.pointerId !== drag.id) return;
    const dx = e.clientX - drag.last; drag.last = e.clientX;
    drag.moved += Math.abs(dx) + Math.abs(e.clientY - drag.y) * 0.2;
    if (drag.moved > 6) {
      if (!drag.captured) { try { canvas.setPointerCapture(e.pointerId); } catch {} drag.captured = true; }
      const w = canvas.clientWidth || 300;
      st.yaw += (dx / w) * 4; st.yawV = (dx / w) * 4 * 60; st.lastDrag = st.t;
    }
  };
  const box = new THREE.Box3(new THREE.Vector3(-0.38, 0, -0.1), new THREE.Vector3(0.38, 0.48, 0.1)), inv = new THREE.Matrix4();
  const onUp = (e) => {
    if (!drag) return;
    const tap = drag.moved < 8 && performance.now() - drag.time < 450;
    drag = null;
    if (!tap || !dog) return;
    ray.setFromCamera(toNdc(e), camera);
    const local = ray.ray.clone().applyMatrix4(inv.copy(world.matrixWorld).invert());
    if (local.intersectsBox(box)) {
      hearts(); play(mood === "sad" ? "wiggle" : "hop");
      o.onTap?.();
      container.dispatchEvent(new CustomEvent("dogtap", { bubbles: true }));
    }
  };
  if (o.interactive) {
    canvas.addEventListener("pointerdown", onDown);
    canvas.addEventListener("pointermove", onMove);
    canvas.addEventListener("pointerup", onUp);
    canvas.addEventListener("pointercancel", () => { drag = null; });
    canvas.addEventListener("pointerleave", () => { st.pointer = null; });
  }

  /* камера: такса целиком в кадре */
  const target = new THREE.Vector3(0, 0.2, 0);
  function resize() {
    const w = container.clientWidth || 300, h = container.clientHeight || 300;
    renderer.setSize(w, h, false);
    if (o.camera) return;
    camera.aspect = w / h;
    const tan = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const dist = Math.max(0.33 / tan, 0.47 / (tan * camera.aspect)) * 1.04;
    const dir = new THREE.Vector3(0, o.elev ?? 0.3, 1).normalize();
    camera.position.copy(target).addScaledVector(dir, dist);
    camera.lookAt(target); camera.updateProjectionMatrix();
  }
  const ro = new ResizeObserver(resize); ro.observe(container); resize();

  const tmp = new THREE.Vector3();
  function update(dt) {
    st.t += dt;
    const T = st.t, mt = MOODS[mood];
    for (const k in M) M[k] = damp(M[k], mt[k], 2.5, dt);
    if (!drag) { st.yaw += st.yawV * dt; st.yawV = damp(st.yawV, 0, 4, dt); }
    if (o.freeze) { world.rotation.y = o.yaw; }
    if (T - st.lastDrag > 4 && !drag && !o.freeze) st.yaw = damp(st.yaw, o.yaw + Math.round((st.yaw - o.yaw) / (Math.PI * 2)) * Math.PI * 2, 1.2, dt);
    world.rotation.y = st.yaw;
    if (!dog) return;
    const B = dog.bones;

    st.lie = damp(st.lie, mood === "sleep" ? 1 : 0, 1.8, dt);
    const lie = st.lie, awake = 1 - lie;

    pose = { y: 0, front: 0, hind: 0, pitch: 0, spin: 0, trot: 0, bark: 0, paw: 0, wiggle: 0, shake: 0, roll: 0, lead: 0, bend: 0, headDip: 0 };
    st.boost = damp(st.boost, 0, 2, dt);
    if (st.action) {
      const a = ACTIONS[st.action.name];
      st.action.t += dt;
      a.run(Math.min(1, st.action.t / a.dur));
      if (st.action.t >= a.dur) st.action = st.queue.length ? { name: st.queue.shift(), t: 0 } : null;
    }

    // корпус: дыхание, перенос веса с лапы на лапу, наклоны
    const br = Math.sin(T * M.breath * Math.PI * 0.5);
    const sway = (Math.sin(T * 0.73) * 0.6 + Math.sin(T * 0.29 + 1) * 0.4) * awake * (o.still ? 0 : 1);
    const spinV = (pose.spin - (st.prevSpin ?? 0)) / Math.max(dt, 1e-3); st.prevSpin = pose.spin;
    B.root.position.y = spring("y", pose.y - 0.052 * lie, 6, 0.75, dt);
    dog.model.rotation.y = pose.spin;
    const pitch = spring("pitch", pose.pitch, 4, 0.6, dt), roll = spring("roll", pose.roll + 0.016 * sway, 2.2, 0.6, dt);
    B.root.rotation.set(roll, 0, pitch);
    // тело изгибается дугой вслед за головой
    const wig = pose.wiggle * Math.sin(T * 16);
    B.spine.rotation.set(0.06 * pose.shake * Math.sin(T * 38 - 1.2), st.headYaw * 0.05 + 0.08 * wig, 0.012 * br);
    B.chest.rotation.set(0.07 * pose.shake * Math.sin(T * 38 - 0.6), st.headYaw * 0.1, -0.01 * br);
    B.chest.scale.set(1, 1 + 0.018 * br, 1 + 0.024 * br);
    B.hips.rotation.set(0.05 * pose.shake * Math.sin(T * 38 - 1.8), -st.headYaw * 0.04 - 0.16 * wig, 0);
    B.pelvis.rotation.set(0.04 * pose.shake * Math.sin(T * 38 - 2.4), -0.1 * wig, 0);

    // лапы
    const trot = (ph) => pose.trot * 0.4 * Math.sin(T * 19 + ph);
    const lift = (ph) => pose.trot * 0.3 * Math.max(0, Math.sin(T * 19 + ph));
    for (const s of ["l", "r"]) {
      const ph = s === "l" ? 0 : Math.PI;
      const pawUp = s === "l" ? pose.paw : 0;
      const bend = pose.bend;
      B[`shoulder_${s}`].rotation.set(0, 0, 1.25 * lie + pose.front + trot(ph) + pawUp * (1.5 + 0.1 * Math.sin(T * 8)) - 0.12 * bend);
      B[`elbow_${s}`].rotation.set(0, 0, -0.15 * lie - pawUp * 0.6 - lift(ph) * 1.2 + 0.18 * bend);
      B[`wrist_${s}`].rotation.set(0, 0, 0.2 * lie + pawUp * 0.5 + lift(ph) * 0.8 - 0.08 * bend);
      B[`hip_${s}`].rotation.set(0, 0, 0.95 * lie + pose.hind + trot(ph + Math.PI) + 0.22 * bend);
      B[`stifle_${s}`].rotation.set(0, 0, -1.35 * lie - 0.4 * bend - lift(ph + Math.PI) * 0.8);
      B[`hock_${s}`].rotation.set(0, 0, 1.0 * lie + 0.32 * bend + lift(ph + Math.PI) * 0.5);
    }

    // голова: смотрит на палец или на нас, оглядывается, принюхивается
    if (mood !== "sleep" && T > st.nextIdle && !st.action && !o.still) {
      st.nextIdle = T + rand(2.5, 6);
      const r = Math.random();
      st.sniff = 0;
      if (r < 0.3) { st.tgtYaw = rand(-0.75, 0.75); st.tgtPitch = rand(-0.2, 0.15); st.tgtTilt = 0; }
      else if (r < 0.5) { st.tgtYaw = 0; st.tgtPitch = 0.05; st.tgtTilt = rand(0.2, 0.35) * (Math.random() < 0.5 ? -1 : 1); }
      else if (r < 0.65) { st.tgtYaw = rand(-0.3, 0.3); st.tgtPitch = -0.38; st.tgtTilt = 0; st.sniff = T + rand(1.5, 2.5); }
      else if (r < 0.72 && mood !== "sad") { st.tgtTilt = 0; play("shake"); }
      else { st.tgtYaw = st.tgtPitch = st.tgtTilt = 0; }
    }
    if (T > st.nextTwitch) {   // ухо дёрнулось
      st.nextTwitch = T + rand(3, 8);
      if (dog.ears.length && !lie) dog.ears[Math.random() < 0.5 ? 0 : 1].userData.v += rand(1.5, 3);
    }
    let lookYaw = st.tgtYaw, lookPitch = st.tgtPitch;
    const watching = st.pointer && T - st.pointerAt < 2.5;
    if (o.still) lookYaw = lookPitch = 0;
    else if (watching || (!st.tgtYaw && !st.tgtPitch)) {
      if (watching) { ray.setFromCamera(st.pointer, camera); tmp.copy(ray.ray.origin).addScaledVector(ray.ray.direction, camera.position.distanceTo(target) * 0.75); }
      else tmp.copy(camera.position);
      B.neck2.worldToLocal(tmp);
      tmp.sub(B.head.position);
      lookYaw = Math.atan2(-tmp.z, tmp.x);
      lookPitch = clamp(Math.atan2(tmp.y, Math.hypot(tmp.x, tmp.z)) * 0.35, -0.3, 0.2);
    }
    const sniffing = st.sniff && T < st.sniff;
    const sniffJit = sniffing ? 0.025 * Math.sin(T * 31) * (0.5 + 0.5 * Math.sin(T * 5)) : 0;
    // пружины: поворот головы с небольшим «перелётом» и затуханием
    st.headYaw = spring("hy", clamp(lookYaw, -1.1, 1.1) * awake + pose.lead, 1.5, 0.62, dt);
    st.headPitch = spring("hp", clamp(lookPitch, -0.45, 0.4) * awake + M.head + pose.headDip, 1.7, 0.62, dt) + sniffJit;
    st.headTilt = spring("ht", st.tgtTilt * awake + 0.15 * lie, 1.3, 0.5, dt);
    const neckLag = spring("nl", st.headPitch, 1.1, 0.8, dt);   // шея догоняет голову чуть позже
    B.neck1.rotation.set(0, st.headYaw * 0.15, -0.55 * lie + neckLag * 0.3 + 0.12 * pose.bark + 0.01 * br);
    B.neck2.rotation.set(-0.32 * pose.shake * Math.sin(T * 38), st.headYaw * 0.3, -0.35 * lie + neckLag * 0.3);
    B.head.rotation.set(st.headTilt + 0.45 * pose.shake * Math.sin(T * 38 + 0.6), st.headYaw * 0.55, st.headPitch * 0.4 + 0.55 * lie, "YZX");

    // уши: пружина — отстают от головы и тела
    const vy = (B.root.position.y - st.prevY) / Math.max(dt, 1e-3); st.prevY = B.root.position.y;
    const vp = (st.headPitch - st.prevP) / Math.max(dt, 1e-3); st.prevP = st.headPitch;
    const vyaw = (st.headYaw - (st.prevYaw ?? 0)) / Math.max(dt, 1e-3); st.prevYaw = st.headYaw;
    for (const e of dog.ears) {
      const u = e.userData;
      const tgt = M.ear + clamp(-vy * 3.5, -0.4, 1) + clamp(-vp * 0.12, -0.35, 0.35) - 0.25 * lie;
      u.v += ((tgt - u.a) * 95 - u.v * 7) * dt; u.a += u.v * dt;
      u.vx += ((clamp(-vyaw * 0.12 - spinV * 0.05, -0.6, 0.6) - u.ax) * 80 - u.vx * 6) * dt; u.ax += u.vx * dt;
      e.rotation.set(-u.side * (0.1 + Math.max(-0.05, u.a) * 0.9) + u.ax * 0.35 * u.side, 0.22 * u.side, -0.1 + u.a * 0.3 + u.ax * 0.15 + 0.02 * Math.sin(T * 1.6 + u.side), "YXZ");
    }

    // хвост — цепочка: основание задаёт ритм, остальные звенья догоняют с запаздыванием
    st.wag += dt * (M.wag + st.boost * 10);
    const amp = M.wagAmp + st.boost * 0.25 + 0.12 * pose.wiggle;
    let prev = amp * 0.9 * Math.sin(st.wag) + clamp(-spinV * 0.06, -0.6, 0.6) + 0.9 * lie;
    const lift1 = spring("tl", -M.tail * 1.1 + 0.25 * lie + 0.25 * pose.y * 4, 2.5, 0.7, dt);
    B.tail1.rotation.set(0, prev, lift1);
    for (let i = 2; i <= 5; i++) {
      const a = spring("tw" + i, prev + 0.3 * lie, 4.2 - i * 0.35, 0.38, dt);
      const droop = spring("td" + i, -M.tail * 0.12 + 0.05 + clamp(vy * 0.05, -0.15, 0.15), 3, 0.5, dt);
      B[`tail${i}`].rotation.set(0, a - prev, droop);
      prev = a;
    }

    // глаза: моргание, взгляд
    if (T > st.nextBlink) { st.blink = 0.16; st.nextBlink = T + rand(2, 5.5); if (Math.random() < 0.2) st.nextBlink = T + 0.35; }
    st.blink = Math.max(0, st.blink - dt);
    const bk = st.blink > 0 ? 1 - Math.abs(st.blink / 0.08 - 1) : 0;
    st.eye = damp(st.eye, M.eye, 6, dt);
    const close = clamp(Math.max(bk, 1 - st.eye), 0, 1);
    for (const e of dog.eyes) {
      e.upper.rotation.z = -1.3 * close;
      e.lower.rotation.z = 0.3 * close;
    }

    // пасть, язык
    const pant = M.tongue * (0.12 + 0.05 * Math.sin(T * 13)) * awake;
    st.jaw = damp(st.jaw, pant, 12, dt);
    B.jaw.rotation.z = -st.jaw * 0.45;
    st.tongue = damp(st.tongue, M.tongue * awake, 4, dt);
    dog.tongue.visible = st.tongue > 0.05;
    dog.tongue.scale.set(0.012 + 0.02 * st.tongue, 0.0045, 0.011);

    // спит — «z»
    if (lie > 0.9) {
      st.zTimer -= dt;
      if (st.zTimer <= 0) { st.zTimer = 1.2; spawn(zT, headWorld().add(new THREE.Vector3(0, 0.02, 0)), 2.4, new THREE.Vector3(rand(0.01, 0.03), 0.07, 0), 0.05); }
    }
    for (let i = sprites.length - 1; i >= 0; i--) {
      const p = sprites[i]; p.age += dt;
      p.s.position.addScaledVector(p.vel, dt);
      const k = p.age / p.life;
      p.s.material.opacity = k < 0.15 ? k / 0.15 : 1 - sstep(k, 0.6, 1);
      p.s.scale.setScalar(p.size * (0.6 + 0.6 * Math.min(1, k * 3)));
      if (p.age >= p.life) { scene.remove(p.s); p.s.material.dispose(); sprites.splice(i, 1); }
    }
    blob.scale.setScalar(1 - Math.min(0.4, pose.y * 4));
    blob.material.opacity = 1 - Math.min(0.6, Math.max(0, pose.y) * 6);
  }

  /* адаптивное качество: если кадры стабильно медленные — сначала убираем слои шерсти,
     потом мягкую тень; чёткость (разрешение) не опускаем ниже 2× — иначе такса «мылится» */
  let slow = 0;
  function adapt(dt) {
    if (!dog) return;
    slow = dt > 0.034 ? slow + 1 : Math.max(0, slow - 2);
    if (slow > 90) {
      slow = 0;
      const vis = dog.shells.filter((m) => m.visible);
      if (vis.length > 1) { vis[vis.length - 1].visible = false; if (vis.length > 2) vis[vis.length - 2].visible = false; }
      else if (renderer.shadowMap.enabled) { renderer.shadowMap.enabled = false; ground.visible = false; scene.traverse((m) => { if (m.material) m.material.needsUpdate = true; }); }
      else if (renderer.getPixelRatio() > 2) { renderer.setPixelRatio(2); resize(); }
    }
  }

  let raf = 0, last = 0, visible = true;
  const loop = (now) => {
    raf = 0;
    if (!alive || !visible || document.hidden) return;
    const dt = Math.min(0.05, last ? (now - last) / 1000 : 0.016); last = now;
    update(dt); adapt(dt);
    renderer.render(scene, camera);
    raf = requestAnimationFrame(loop);
  };
  const kick = () => { if (!raf && alive && visible && !document.hidden) { last = 0; raf = requestAnimationFrame(loop); } };
  const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; kick(); });
  io.observe(container);
  document.addEventListener("visibilitychange", kick);

  const ready = (o.data ? Promise.resolve(o.data).then(parseMesh) : loadMesh(o.src)).then((data) => {
    if (!alive) return;
    dog = buildDog(data, o.fur);
    paint(dog, PALETTES[palette]);
    world.add(dog.model);
    dog.bones.head.scale.set(o.headScale * 1.04, o.headScale * 0.97, o.headScale * 0.97);
    kick();
  });
  kick();

  function dispose() {
    alive = false; cancelAnimationFrame(raf);
    ro.disconnect(); io.disconnect();
    document.removeEventListener("visibilitychange", kick);
    scene.traverse((ob) => { if (ob.geometry && ob.geometry !== dog?.geo) ob.geometry.dispose(); const m = ob.material; if (m) { m.map?.dispose(); m.dispose(); } });
    env.dispose(); pmrem.dispose(); hTex.dispose(); zT.dispose();
    renderer.dispose(); canvas.remove();
  }

  return { ready, play, setMood, setColor, hearts, dispose, canvas, get mood() { return mood; }, get color() { return palette; } };
}
