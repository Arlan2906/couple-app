/* 3D-такса Кулик.
   Вся геометрия собирается из примитивов прямо в коде — без внешних моделей,
   поэтому окрас, настроение и трюки меняются на лету.

   Использование (из обычного скрипта):
     const { createDog3D } = await import("/static/dog3d.js");
     const dog = createDog3D(el, { color: "red", mood: "happy", onTap: () => … });
     dog.play("spin"); dog.setMood("sleep"); dog.setColor("blacktan"); dog.dispose();
*/
import * as THREE from "./vendor/three.module.min.js";

// те же окрасы, что и у SVG-таксы (TAX_COLORS в app.js)
export const PALETTES = {
  red: { fur: ["#E3904F", "#BC5E2C", "#7C3717"], tan: ["#F6B87C", "#D88A4E"], tanK: 0.6, ear: ["#B35A2E", "#6E2C12"], brow: null },
  blacktan: { fur: ["#4A3B37", "#2A201D", "#141010"], tan: ["#E0A062", "#B8733A"], tanK: 1, ear: ["#2E2320", "#120D0C"], brow: "#D99254" },
  choco: { fur: ["#7A4A32", "#5A3222", "#2E1810"], tan: ["#E3A56C", "#BD7A44"], tanK: 1, ear: ["#5A3222", "#2A150C"], brow: "#D99A5E" },
};

// настроение → поза и характер движений
const MOODS = {
  normal: { wag: 7, wagAmp: 0.35, tail: 0, head: 0, ear: 0, eye: 1, tongue: 0, breath: 1.4 },
  happy: { wag: 15, wagAmp: 0.55, tail: 0.25, head: 0.08, ear: 0.18, eye: 1, tongue: 1, breath: 2.6 },
  hungry: { wag: 5, wagAmp: 0.25, tail: 0.05, head: 0.12, ear: 0.1, eye: 1.08, tongue: 0, breath: 1.4 },
  sad: { wag: 2, wagAmp: 0.12, tail: -0.55, head: -0.32, ear: -0.12, eye: 0.62, tongue: 0, breath: 1.1 },
  bored: { wag: 2.5, wagAmp: 0.15, tail: -0.25, head: -0.12, ear: -0.05, eye: 0.75, tongue: 0, breath: 1.2 },
  sleep: { wag: 0, wagAmp: 0, tail: -0.3, head: 0, ear: -0.1, eye: 0, tongue: 0, breath: 0.8 },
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

/* ---------- текстуры-спрайты: тень, сердечко, Z ---------- */
function canvasTex(size, draw) {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  draw(c.getContext("2d"), size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
const shadowTex = () => canvasTex(128, (g, s) => {
  const gr = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  gr.addColorStop(0, "rgba(40,20,10,.55)"); gr.addColorStop(.55, "rgba(40,20,10,.22)"); gr.addColorStop(1, "rgba(40,20,10,0)");
  g.fillStyle = gr; g.fillRect(0, 0, s, s);
});
const heartTex = () => canvasTex(128, (g, s) => {
  g.translate(s / 2, s / 2 + 6); g.scale(s / 64, s / 64);
  g.beginPath(); g.moveTo(0, 20);
  g.bezierCurveTo(-30, 2, -26, -24, -8, -22); g.bezierCurveTo(-3, -21, 0, -17, 0, -13);
  g.bezierCurveTo(0, -17, 3, -21, 8, -22); g.bezierCurveTo(26, -24, 30, 2, 0, 20); g.closePath();
  g.fillStyle = "#FF5F7E"; g.fill(); g.lineWidth = 3; g.strokeStyle = "#fff"; g.stroke();
});
const zTex = () => canvasTex(128, (g, s) => {
  g.font = `800 ${s * 0.8}px Nunito, system-ui, sans-serif`; g.textAlign = "center"; g.textBaseline = "middle";
  g.lineWidth = 12; g.strokeStyle = "rgba(70,90,170,.85)"; g.strokeText("z", s / 2, s / 2);
  g.fillStyle = "#fff"; g.fillText("z", s / 2, s / 2);
});

/* ---------- сборка таксы ---------- */
function buildDog() {
  const furMat = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.68, sheen: 0.55, sheenRoughness: 0.55, sheenColor: new THREE.Color("#ffe6cc") });
  const darkMat = new THREE.MeshPhysicalMaterial({ color: "#1d1210", roughness: 0.28, clearcoat: 0.8, clearcoatRoughness: 0.25 });
  const eyeMat = new THREE.MeshPhysicalMaterial({ color: "#2a150b", roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.05 });
  const glintMat = new THREE.MeshBasicMaterial({ color: "#ffffff" });
  const mouthMat = new THREE.MeshStandardMaterial({ color: "#5a1d24", roughness: 0.7 });
  const tongueMat = new THREE.MeshPhysicalMaterial({ color: "#F07C93", roughness: 0.4, clearcoat: 0.5 });
  const collarMat = new THREE.MeshPhysicalMaterial({ color: "#2FB67C", roughness: 0.45, clearcoat: 0.4 });
  const tagMat = new THREE.MeshPhysicalMaterial({ color: "#F5C44E", metalness: 0.85, roughness: 0.25 });

  const furMeshes = [];
  const fur = (geo, tag, parent, pos, scale) => {
    const m = new THREE.Mesh(geo, furMat);
    m.userData.tag = tag;
    if (pos) m.position.copy(pos);
    if (scale) m.scale.copy(scale);
    parent.add(m); furMeshes.push(m);
    return m;
  };
  const sph = (r = 1, w = 48, h = 32) => new THREE.SphereGeometry(r, w, h);
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  // капсула между двумя точками
  const limb = (a, b, r, tag, parent) => {
    const dir = b.clone().sub(a), len = dir.length();
    const m = fur(new THREE.CapsuleGeometry(r, len, 12, 32), tag, parent, a.clone().add(b).multiplyScalar(0.5));
    m.quaternion.setFromUnitVectors(V(0, 1, 0), dir.normalize());
    return m;
  };

  const root = new THREE.Group();          // поворот по Y (крутим пальцем)
  const body = new THREE.Group();          // прыжки, кувырки
  root.add(body);

  // туловище — отдельная группа, чтобы «дышать»
  const torso = new THREE.Group();
  torso.position.set(0, 0.56, 0);
  body.add(torso);
  const trunk = fur(new THREE.CapsuleGeometry(0.33, 1.15, 16, 40), "torso", torso);
  trunk.rotation.z = Math.PI / 2; trunk.scale.set(1.05, 1, 0.92);
  fur(sph(0.3), "torso", torso, V(0.5, -0.12, 0), V(1.2, 1, 0.95));            // глубокая грудь — киль
  fur(sph(0.3), "torso", torso, V(0.78, 0.02, 0), V(0.9, 1, 0.92));            // грудь спереди
  for (const s of [1, -1]) {
    fur(sph(0.15), "torso", torso, V(0.55, -0.12, 0.18 * s), V(1.05, 1.25, 0.85));  // плечи
    fur(sph(0.2), "torso", torso, V(-0.62, -0.08, 0.15 * s), V(1.15, 1.2, 0.8));   // бёдра
  }

  // лапы: группа-шарнир сверху, внутри — короткая лапа и подушечка
  const legs = [];
  for (const [x, front] of [[0.55, true], [-0.62, false]]) {
    for (const s of [1, -1]) {
      const pivot = new THREE.Group();
      pivot.position.set(x, 0.37, 0.19 * s);
      body.add(pivot);
      limb(V(front ? 0.02 : -0.03, 0, 0), V(0.03, -0.24, 0), front ? 0.1 : 0.105, "leg", pivot);
      fur(sph(0.11, 32, 20), "leg", pivot, V(0.07, -0.31, 0), V(1.35, 0.6, 1.05));
      pivot.userData = { front, side: s, base: 0 };
      legs.push(pivot);
    }
  }

  // хвост — цепочка сегментов
  const tailBase = new THREE.Group();
  tailBase.position.set(-0.92, 0.66, 0);
  body.add(tailBase);
  const tail = [];
  let parent = tailBase;
  const TN = 9, tailR = [...Array(TN)].map((_, i) => 0.072 - i * 0.0055), tailL = [...Array(TN)].map((_, i) => 0.075 - i * 0.002);
  for (let i = 0; i < tailR.length; i++) {
    const seg = new THREE.Group();
    if (i > 0) seg.position.set(-tailL[i - 1], 0, 0);
    parent.add(seg);
    const m = fur(new THREE.CapsuleGeometry(tailR[i], tailL[i], 8, 24), "tail", seg, V(-tailL[i] / 2, 0, 0));
    m.rotation.z = Math.PI / 2;
    seg.userData.rest = i === 0 ? -0.6 : -0.055;
    tail.push(seg); parent = seg;
  }

  // шея + голова — поворачиваются вместе, когда такса ложится
  const neckG = new THREE.Group();
  neckG.position.set(0.66, 0.66, 0);
  body.add(neckG);
  const HEAD = V(0.42, 0.33, 0);
  limb(V(-0.04, -0.04, 0), HEAD.clone().multiplyScalar(0.8), 0.19, "neck", neckG).scale.set(1, 1, 0.9);
  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.19, 0.035, 16, 48), collarMat);
  collar.position.copy(HEAD.clone().multiplyScalar(0.47));
  collar.quaternion.setFromUnitVectors(V(0, 0, 1), HEAD.clone().normalize());
  collar.scale.set(1.04, 1.04, 1);
  neckG.add(collar);
  const tag = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.018, 28), tagMat);
  tag.rotation.x = Math.PI / 2;
  const tagPivot = new THREE.Group();
  tagPivot.position.copy(collar.position).add(V(0.13, -0.15, 0));
  tag.position.set(0, -0.05, 0);
  tagPivot.add(tag); neckG.add(tagPivot);

  const head = new THREE.Group();
  head.position.copy(HEAD);
  head.scale.setScalar(1.08);
  neckG.add(head);
  fur(sph(0.27), "head", head, V(0, 0, 0), V(1.05, 0.95, 0.92));               // череп
  fur(sph(0.18), "head", head, V(0.16, -0.03, 0), V(1, 0.92, 1.08));           // переход ко лбу
  fur(sph(1), "head", head, V(0.32, -0.075, 0), V(0.3, 0.135, 0.145));         // морда — длинная, как у таксы
  fur(sph(0.1), "head", head, V(0.12, -0.12, 0.1), V(1.3, 0.8, 0.9));          // щёки
  fur(sph(0.1), "head", head, V(0.12, -0.12, -0.1), V(1.3, 0.8, 0.9));
  const nose = new THREE.Mesh(sph(0.065, 32, 20), darkMat);
  nose.position.set(0.615, -0.045, 0); nose.scale.set(0.8, 0.85, 1.15);
  head.add(nose);

  // нижняя челюсть открывается: лай, дыхание с языком
  const jaw = new THREE.Group();
  jaw.position.set(0.08, -0.13, 0);
  head.add(jaw);
  const mouth = new THREE.Mesh(sph(1, 32, 16), mouthMat);
  mouth.position.set(0.24, 0.0, 0); mouth.scale.set(0.24, 0.05, 0.1);
  jaw.add(mouth);
  fur(sph(1), "jaw", jaw, V(0.2, -0.03, 0), V(0.27, 0.075, 0.115));
  const tongue = new THREE.Mesh(sph(1, 32, 16), tongueMat);
  tongue.position.set(0.36, -0.01, 0); tongue.scale.set(0.13, 0.025, 0.065);
  jaw.add(tongue);

  // глаза: блеск — отдельная белая точка, моргаем масштабом по Y
  const eyes = [];
  for (const s of [1, -1]) {
    const e = new THREE.Group();
    e.position.set(0.19, 0.05, 0.168 * s);
    e.rotation.y = -0.55 * s;
    head.add(e);
    const ball = new THREE.Mesh(sph(0.056, 32, 24), eyeMat);
    ball.scale.set(0.9, 1, 1);
    e.add(ball);
    const g = new THREE.Mesh(sph(0.015, 12, 8), glintMat);
    g.position.set(0.04, 0.025, 0.012 * s);
    e.add(g);
    eyes.push(e);
  }

  // висячие уши, слегка изогнутые вдоль головы
  const ears = [];
  for (const s of [1, -1]) {
    const pivot = new THREE.Group();
    pivot.position.set(-0.03, 0.15, 0.2 * s);
    head.add(pivot);
    const geo = sph(1, 40, 28);
    geo.scale(0.15, 0.27, 0.042);
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i);
      const x = p.getX(i);
      p.setZ(i, p.getZ(i) + s * (0.9 * y * y * (y < 0 ? 0.1 : 0.6) - 2.2 * x * x));   // огибает череп и щёки
      p.setX(i, p.getX(i) * (1 + 0.35 * clamp(-y / 0.27, 0, 1)));      // книзу ухо шире
    }
    geo.computeVertexNormals();
    fur(geo, "ear", pivot, V(0.03, -0.21, 0.025 * s));
    pivot.userData = { side: s, v: 0, a: 0 };
    ears.push(pivot);
  }

  return { root, body, torso, legs, tail, tailBase, neckG, head, jaw, tongue, eyes, ears, tagPivot, furMeshes, HEAD };
}

/* ---------- окрас: вершинные цвета по зонам (живот, грудь, морда, брови, лапы) ---------- */
function paintCache(dog) {
  dog.root.updateMatrixWorld(true);
  const headPos = new THREE.Vector3();
  dog.head.getWorldPosition(headPos);
  const v = new THREE.Vector3(), n = new THREE.Vector3(), nm = new THREE.Matrix3();
  for (const m of dog.furMeshes) {
    const pos = m.geometry.attributes.position, nor = m.geometry.attributes.normal;
    nm.getNormalMatrix(m.matrixWorld);
    const P = new Float32Array(pos.count * 3), N = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld);
      n.fromBufferAttribute(nor, i).applyMatrix3(nm).normalize();
      if (m.userData.tag === "head" || m.userData.tag === "jaw") v.sub(headPos);   // для головы — координаты от центра черепа
      P.set([v.x, v.y, v.z], i * 3); N.set([n.x, n.y, n.z], i * 3);
    }
    m.userData.P = P; m.userData.N = N;
    m.geometry.setAttribute("color", new THREE.BufferAttribute(new Float32Array(pos.count * 3), 3));
  }
}
function paint(dog, pal) {
  const F = pal.fur.map((c) => new THREE.Color(c)), T = pal.tan.map((c) => new THREE.Color(c));
  const E = pal.ear.map((c) => new THREE.Color(c)), B = pal.brow ? new THREE.Color(pal.brow) : null;
  const c = new THREE.Color(), t = new THREE.Color();
  for (const m of dog.furMeshes) {
    const { P, N, tag } = m.userData, col = m.geometry.attributes.color;
    for (let i = 0; i < col.count; i++) {
      const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2], nx = N[i * 3], ny = N[i * 3 + 1], nz = N[i * 3 + 2];
      if (tag === "ear") {
        c.copy(E[0]).lerp(E[1], sstep(-ny, -0.2, 0.9) * 0.5 + sstep(-y, -0.62, -0.42) * 0.5);
        col.setXYZ(i, c.r, c.g, c.b); continue;
      }
      // основной цвет: спина чуть темнее (чепрак), бока светлее
      c.copy(F[0]).lerp(F[1], 0.3 + sstep(ny, 0.2, 1) * 0.45);
      if (tag === "tail") c.lerp(F[1], sstep(-x, 1.1, 1.5) * 0.6);
      let w = 0;
      if (tag === "torso") w = Math.max(sstep(-ny, 0.15, 0.7) * sstep(0.6, 0.62, 0.35), sstep(x, 0.62, 0.95) * sstep(nx, 0.05, 0.6) * sstep(y, 0.85, 0.55));
      if (tag === "neck") w = sstep(-ny, -0.1, 0.5) * sstep(nx, -0.2, 0.4);
      if (tag === "leg") w = sstep(y, 0.2, 0.07);
      if (tag === "tail") w = sstep(-ny, 0.2, 0.8) * 0.7;
      if (tag === "jaw") w = 1;
      if (tag === "head") {
        const muzzle = sstep(x, 0.2, 0.34) * (1 - sstep(ny, 0.45, 0.95) * 0.75);
        const cheek = sstep(x, 0.02, 0.16) * sstep(-y, 0.02, 0.12) * sstep(Math.abs(nz) + Math.max(0, -ny), 0.3, 0.8);
        const brow = Math.max(0, 1 - Math.hypot(x - 0.19, y - 0.155, Math.abs(z) - 0.115) / 0.055);
        w = Math.max(muzzle, cheek, B ? sstep(brow, 0, 0.5) : 0);
        if (B && brow > 0.01) { t.copy(B); c.lerp(t, sstep(brow, 0, 0.5)); col.setXYZ(i, c.r, c.g, c.b); continue; }
      }
      if (w > 0) {
        t.copy(T[0]).lerp(T[1], sstep(-ny, -0.5, 1) * 0.5);
        c.lerp(t, w * pal.tanK);
      }
      col.setXYZ(i, c.r, c.g, c.b);
    }
    col.needsUpdate = true;
  }
}

/* ---------- сцена, анимации, управление ---------- */
export function createDog3D(container, opts = {}) {
  const o = { color: "red", mood: "normal", yaw: -0.75, interactive: true, onTap: null, ...opts };
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "low-power" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.95;
  const canvas = renderer.domElement;
  canvas.style.cssText = "display:block;width:100%;height:100%;touch-action:pan-y;-webkit-tap-highlight-color:transparent";
  container.appendChild(canvas);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(28, 1, 0.1, 50);
  scene.add(new THREE.HemisphereLight("#fff4e6", "#8a5a3c", 1.15));
  const key = new THREE.DirectionalLight("#fff1dd", 2.4);
  key.position.set(2.5, 4, 3.5); scene.add(key);
  const rim = new THREE.DirectionalLight("#cfe0ff", 1.6);
  rim.position.set(-3, 2.5, -3); scene.add(rim);
  const fill = new THREE.DirectionalLight("#ffd9e4", 0.6);
  fill.position.set(-2, 0.5, 3); scene.add(fill);

  const dog = buildDog();
  paintCache(dog);
  let palette = o.color;
  paint(dog, PALETTES[palette] || PALETTES.red);
  scene.add(dog.root);

  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 1.5), new THREE.MeshBasicMaterial({ map: shadowTex(), transparent: true, depthWrite: false }));
  shadow.rotation.x = -Math.PI / 2; shadow.position.set(0.05, 0.002, 0);
  dog.root.add(shadow);

  // частицы: сердечки и «z»
  const hTex = heartTex(), zT = zTex(), sprites = [];
  const spawn = (tex, at, life, vel, size) => {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
    s.position.copy(at); s.scale.setScalar(size); scene.add(s);
    sprites.push({ s, life, age: 0, vel, size });
  };
  const headWorld = () => dog.head.localToWorld(new THREE.Vector3(0.1, 0.25, 0));

  /* состояние */
  let mood = MOODS[o.mood] ? o.mood : "normal";
  const st = {
    t: 0, yaw: o.yaw, yawV: 0, yawHome: o.yaw, lastDrag: -9,
    lie: mood === "sleep" ? 1 : 0, headYaw: 0, headPitch: 0, headTilt: 0,
    tgtYaw: 0, tgtPitch: 0, tgtTilt: 0, nextIdle: 2, blink: 0, nextBlink: 2,
    jaw: 0, tongue: 0, eye: 1, pointer: null, pointerAt: -9, zTimer: 0,
    action: null, queue: [], tailWag: 0, tailBoost: 0,
  };
  const M = { ...MOODS[mood] };   // плавно перетекающие параметры настроения

  /* трюки: каждый — функция от времени, возвращает true, когда закончился */
  const ACTIONS = {
    hop: { dur: 0.75, run(t, d) {
      const k = t / d, air = sstep(k, 0.15, 0.25) * (1 - sstep(k, 0.75, 0.85));
      const h = Math.sin(clamp((k - 0.18) / 0.62, 0, 1) * Math.PI);
      dog.body.position.y = 0.42 * h;
      const squash = k < 0.18 ? Math.sin(k / 0.18 * Math.PI) : k > 0.8 ? Math.sin((k - 0.8) / 0.2 * Math.PI) : 0;
      dog.body.scale.set(1 + 0.06 * squash, 1 - 0.1 * squash, 1 + 0.06 * squash);
      dog.body.rotation.z = 0.12 * Math.sin(k * Math.PI * 2) * air;
      legPose = (L) => (L.userData.front ? 0.55 : -0.55) * air;
      st.tailBoost = 1;
    } },
    spin: { dur: 1.3, run(t, d) {
      const k = t / d, e = k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2;
      dog.body.rotation.y = e * Math.PI * 2;
      dog.body.position.y = 0.12 * Math.abs(Math.sin(k * Math.PI * 4));
      legPose = (L) => 0.45 * Math.sin(st.t * 22 + (L.userData.front ? 0 : Math.PI) + (L.userData.side > 0 ? 0 : Math.PI));
      st.tailBoost = 1;
    }, end() { dog.body.rotation.y = 0; } },
    bark: { dur: 0.9, run(t, d) {
      const k = t / d, b = Math.max(0, Math.sin(k * Math.PI * 2 * 1.5)) ** 2 * (k < 0.68 ? 1 : 0);
      st.jaw = Math.max(st.jaw, 0.55 * b);
      dog.neckG.rotation.z = 0.12 * b; dog.body.position.y = 0.03 * b;
      st.tailBoost = 0.6;
    }, end() { dog.neckG.rotation.z = 0; } },
    paw: { dur: 1.6, run(t, d) {
      const k = t / d, up = sstep(k, 0, 0.2) * (1 - sstep(k, 0.8, 1));
      legPose = (L) => (L.userData.front && L.userData.side > 0 ? up * (1.75 + 0.12 * Math.sin(st.t * 9)) : 0);
      dog.body.rotation.x = -0.06 * up; dog.body.rotation.z = 0.06 * up;
      st.tgtTilt = 0.25 * up;
    }, end() { dog.body.rotation.x = dog.body.rotation.z = 0; } },
    wiggle: { dur: 1.1, run(t, d) {
      const k = t / d, a = Math.sin(k * Math.PI);
      dog.body.rotation.y = 0.16 * Math.sin(st.t * 18) * a;
      dog.body.rotation.x = 0.05 * Math.sin(st.t * 18 + 1) * a;
      st.tailBoost = 1;
    }, end() { dog.body.rotation.set(0, 0, 0); } },
    shake: { dur: 1, run(t, d) {
      const k = t / d, a = Math.sin(k * Math.PI) ** 0.7;
      dog.body.rotation.x = 0.22 * Math.sin(st.t * 38) * a;
      dog.neckG.rotation.x = -0.35 * Math.sin(st.t * 38 + 0.6) * a;
      for (const e of dog.ears) e.userData.v += 40 * Math.sin(st.t * 38) * a * 0.05;
    }, end() { dog.body.rotation.x = 0; dog.neckG.rotation.x = 0; } },
  };
  let legPose = null;

  function play(name) {
    if (!ACTIONS[name]) return;
    if (mood === "sleep") setMood("normal");
    if (st.action) st.queue.push(name); else st.action = { name, t: 0 };
  }
  function setMood(m) {
    if (!MOODS[m]) return;
    mood = m;
  }
  function setColor(name) {
    if (!PALETTES[name] || name === palette) return;
    palette = name; paint(dog, PALETTES[name]);
  }
  function hearts(n = 3) {
    const h = headWorld();
    for (let i = 0; i < n; i++) spawn(hTex, h.clone().add(new THREE.Vector3(rand(-0.15, 0.15), rand(0, 0.1), rand(-0.15, 0.15))), 1.4 + i * 0.15, new THREE.Vector3(rand(-0.15, 0.15), rand(0.55, 0.8), 0), rand(0.16, 0.24));
  }

  /* ввод: тянем — крутится, тапнули по собаке — радуется */
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  let drag = null;
  const toNdc = (e) => { const r = canvas.getBoundingClientRect(); ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1); return ndc; };
  const onDown = (e) => { drag = { x: e.clientX, y: e.clientY, moved: 0, id: e.pointerId, last: e.clientX, time: performance.now() }; };
  const onMove = (e) => {
    toNdc(e); st.pointer = ndc.clone(); st.pointerAt = st.t;
    if (!drag || e.pointerId !== drag.id) return;
    const dx = e.clientX - drag.last; drag.last = e.clientX;
    drag.moved += Math.abs(dx) + Math.abs(e.clientY - drag.y) * 0.2;
    if (drag.moved > 6) {
      if (!drag.captured) { try { canvas.setPointerCapture(e.pointerId); } catch {} drag.captured = true; }
      const w = canvas.clientWidth || 300;
      st.yaw += dx / w * 4; st.yawV = dx / w * 4 * 60; st.lastDrag = st.t;
    }
  };
  const onUp = (e) => {
    if (!drag) return;
    const tap = drag.moved < 8 && performance.now() - drag.time < 450;
    drag = null;
    if (!tap) return;
    ray.setFromCamera(toNdc(e), camera);
    if (ray.intersectObject(dog.root, true).some((h) => h.object !== shadow)) {
      hearts(); play(mood === "sad" ? "wiggle" : "hop");
      o.onTap?.();
      container.dispatchEvent(new CustomEvent("dogtap", { bubbles: true }));
    }
  };
  const onLeave = () => { st.pointer = null; };
  if (o.interactive) {
    canvas.addEventListener("pointerdown", onDown);
    canvas.addEventListener("pointermove", onMove);
    canvas.addEventListener("pointerup", onUp);
    canvas.addEventListener("pointercancel", () => { drag = null; });
    canvas.addEventListener("pointerleave", onLeave);
  }

  /* размер и камера — такса всегда целиком в кадре */
  const target = new THREE.Vector3(0.12, 0.52, 0);
  function resize() {
    const w = container.clientWidth || 300, h = container.clientHeight || 300;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    const tan = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const dist = Math.max(1.05 / tan, 1.55 / (tan * camera.aspect)) * 1.08;
    const dir = new THREE.Vector3(0, 0.32, 1).normalize();
    camera.position.copy(target).addScaledVector(dir, dist);
    camera.lookAt(target);
    camera.updateProjectionMatrix();
  }
  const ro = new ResizeObserver(resize); ro.observe(container); resize();

  /* кадр */
  const tmp = new THREE.Vector3(), tmp2 = new THREE.Vector3();
  function update(dt) {
    st.t += dt;
    const T = st.t, mt = MOODS[mood];
    for (const k in M) M[k] = damp(M[k], mt[k], 3, dt);

    // поворот пальцем с инерцией, потом медленно возвращается
    if (!drag) { st.yaw += st.yawV * dt; st.yawV = damp(st.yawV, 0, 4, dt); }
    if (T - st.lastDrag > 4 && !drag) st.yaw = damp(st.yaw, st.yawHome + Math.round((st.yaw - st.yawHome) / (Math.PI * 2)) * Math.PI * 2, 1.2, dt);
    dog.root.rotation.y = st.yaw;

    // лечь / встать
    st.lie = damp(st.lie, mood === "sleep" ? 1 : 0, 2.2, dt);
    const lie = st.lie;

    // сброс поз, которые задают трюки
    legPose = null; st.tailBoost = damp(st.tailBoost, 0, 2, dt);
    dog.body.position.y = 0; dog.body.scale.set(1, 1, 1);
    if (!st.action) { dog.body.rotation.set(0, 0, 0); dog.neckG.rotation.x = 0; }
    if (st.action) {
      const a = ACTIONS[st.action.name];
      st.action.t += dt;
      a.run(Math.min(st.action.t, a.dur), a.dur);
      if (st.action.t >= a.dur) {
        a.end?.(); dog.body.position.y = 0; dog.body.scale.set(1, 1, 1);
        st.action = st.queue.length ? { name: st.queue.shift(), t: 0 } : null;
      }
    }

    // дыхание
    const br = Math.sin(T * M.breath * Math.PI * 0.5);
    dog.torso.scale.set(1, 1 + 0.025 * br, 1 + 0.03 * br);
    dog.body.position.y -= 0.17 * lie;

    // лапы
    for (const L of dog.legs) {
      const liePose = (L.userData.front ? 1.38 : -1.42) * lie;
      L.rotation.z = liePose + (legPose ? legPose(L) : 0);
      L.rotation.x = (L.userData.front ? 0 : 0.25 * L.userData.side) * lie;
    }

    // шея и голова: смотрит на палец / на зрителя, иногда оглядывается
    dog.neckG.rotation.z = (st.action?.name === "bark" ? dog.neckG.rotation.z : 0) - 0.8 * lie + M.head * 0.6;
    if (mood !== "sleep" && T > st.nextIdle && !st.action) {
      st.nextIdle = T + rand(2.5, 6);
      const r = Math.random();
      if (r < 0.35) { st.tgtYaw = rand(-0.7, 0.7); st.tgtPitch = rand(-0.2, 0.25); st.tgtTilt = 0; }
      else if (r < 0.6) { st.tgtYaw = 0; st.tgtPitch = 0.05; st.tgtTilt = rand(0.25, 0.4) * (Math.random() < 0.5 ? -1 : 1); }
      else if (r < 0.72 && mood !== "sad") { st.tgtTilt = 0; play("shake"); }
      else { st.tgtYaw = st.tgtPitch = st.tgtTilt = 0; }
    }
    let lookYaw = st.tgtYaw, lookPitch = st.tgtPitch;
    const watching = st.pointer && T - st.pointerAt < 2.5;
    if (watching || (!st.tgtYaw && !st.tgtPitch)) {
      // направление на палец или на камеру — в системе координат шеи
      if (watching) { ray.setFromCamera(st.pointer, camera); tmp.copy(ray.ray.origin).addScaledVector(ray.ray.direction, camera.position.distanceTo(target) * 0.75); }
      else tmp.copy(camera.position);
      dog.neckG.worldToLocal(tmp);
      tmp2.copy(tmp).sub(dog.head.position);
      lookYaw = Math.atan2(-tmp2.z, tmp2.x);
      lookPitch = Math.atan2(tmp2.y, Math.hypot(tmp2.x, tmp2.z)) * 0.6;
    }
    const sleepy = 1 - lie;
    st.headYaw = damp(st.headYaw, clamp(lookYaw, -1, 1) * sleepy, 5, dt);
    st.headPitch = damp(st.headPitch, clamp(lookPitch, -0.5, 0.45) * sleepy + M.head * 0.6, 5, dt);
    st.headTilt = damp(st.headTilt, st.tgtTilt * sleepy + 0.25 * lie, 4, dt);
    dog.head.rotation.set(st.headTilt, st.headYaw * 0.85, st.headPitch + 0.68 * lie, "YZX");
    dog.neckG.rotation.y = st.headYaw * 0.15;

    // уши: пружина — отстают от движений головы и тела
    const bodyVy = (dog.body.position.y - (st.prevY ?? 0)) / Math.max(dt, 1e-3); st.prevY = dog.body.position.y;
    const headVy = (st.headPitch - (st.prevP ?? 0)) / Math.max(dt, 1e-3); st.prevP = st.headPitch;
    for (const e of dog.ears) {
      const u = e.userData;
      const tgt = M.ear + clamp(-bodyVy * 0.35, -0.3, 0.9) + clamp(-headVy * 0.08, -0.3, 0.3) - 0.15 * lie;
      u.v += ((tgt - u.a) * 90 - u.v * 9) * dt; u.a += u.v * dt;
      e.rotation.x = -u.side * (0.02 + Math.max(-0.06, u.a) * 0.9);
      e.rotation.z = 0.08 + u.a * 0.25 + 0.03 * Math.sin(T * 1.7 + u.side);
    }

    // хвост
    const wagSpd = M.wag + st.tailBoost * 10, wagAmp = M.wagAmp + st.tailBoost * 0.25;
    st.tailWag += dt * wagSpd;
    dog.tail.forEach((seg, i) => {
      const rest = seg.userData.rest;
      seg.rotation.z = i === 0 ? rest - M.tail * 0.9 + 0.9 * lie : rest + (M.tail < 0 ? 0.03 : -0.015);
      seg.rotation.y = wagAmp * (0.5 + i * 0.08) * 0.5 * Math.sin(st.tailWag - i * 0.25) + (i ? 0.17 * lie : 0.9 * lie);
    });
    dog.tagPivot.rotation.x = 0.25 * Math.sin(T * 3 + 1) * (st.action ? 1.5 : 0.4);

    // глаза: моргание
    if (T > st.nextBlink) { st.blink = 0.14; st.nextBlink = T + rand(2, 5.5); if (Math.random() < 0.2) st.nextBlink = T + 0.3; }
    st.blink = Math.max(0, st.blink - dt);
    const blinkK = st.blink > 0 ? Math.abs(st.blink / 0.07 - 1) : 1;
    st.eye = damp(st.eye, M.eye, 6, dt);
    const ey = Math.max(0.08, st.eye * blinkK);
    for (const e of dog.eyes) e.scale.set(1, ey, Math.min(1.1, st.eye));

    // пасть и язык
    const pant = M.tongue * (0.18 + 0.05 * Math.sin(T * 14)) * sleepy;
    st.jaw = damp(st.jaw, pant, 12, dt);
    dog.jaw.rotation.z = -st.jaw * 0.55;
    st.tongue = damp(st.tongue, M.tongue * sleepy, 4, dt);
    dog.tongue.position.set(0.32 + 0.1 * st.tongue, -0.012 - 0.02 * st.tongue, 0);
    dog.tongue.scale.set(0.13 + 0.03 * st.tongue, 0.025, 0.065);
    dog.tongue.visible = st.jaw > 0.03 || st.tongue > 0.1;

    // спит — летят «z»
    if (lie > 0.9) {
      st.zTimer -= dt;
      if (st.zTimer <= 0) { st.zTimer = 1.1; const h = headWorld(); spawn(zT, h.add(new THREE.Vector3(0, 0.05, 0)), 2.4, new THREE.Vector3(rand(0.05, 0.15), 0.32, 0), 0.3); }
    }
    for (let i = sprites.length - 1; i >= 0; i--) {
      const p = sprites[i]; p.age += dt;
      p.s.position.addScaledVector(p.vel, dt);
      const k = p.age / p.life;
      p.s.material.opacity = k < 0.15 ? k / 0.15 : 1 - sstep(k, 0.6, 1);
      p.s.scale.setScalar(p.size * (0.6 + 0.6 * Math.min(1, k * 3)));
      if (p.age >= p.life) { scene.remove(p.s); p.s.material.dispose(); sprites.splice(i, 1); }
    }

    shadow.scale.setScalar(1 - Math.min(0.45, dog.body.position.y * 0.9 + 0.2 * lie * 0));
    shadow.material.opacity = 1 - Math.min(0.6, Math.max(0, dog.body.position.y) * 1.3);
  }

  /* цикл: рисуем только когда видно */
  let raf = 0, last = 0, visible = true, alive = true;
  const loop = (now) => {
    raf = 0;
    if (!alive || !visible || document.hidden) return;
    const dt = Math.min(0.05, last ? (now - last) / 1000 : 0.016); last = now;
    update(dt);
    renderer.render(scene, camera);
    raf = requestAnimationFrame(loop);
  };
  const kick = () => { if (!raf && alive && visible && !document.hidden) { last = 0; raf = requestAnimationFrame(loop); } };
  const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; kick(); });
  io.observe(container);
  document.addEventListener("visibilitychange", kick);
  kick();

  function dispose() {
    alive = false; cancelAnimationFrame(raf);
    ro.disconnect(); io.disconnect();
    document.removeEventListener("visibilitychange", kick);
    scene.traverse((ob) => { ob.geometry?.dispose(); const m = ob.material; if (m) { m.map?.dispose(); m.dispose(); } });
    hTex.dispose(); zT.dispose();
    renderer.dispose(); canvas.remove();
  }

  return { play, setMood, setColor, hearts, dispose, canvas, get mood() { return mood; }, get color() { return palette; } };
}
