/* Генератор 3D-таксы.
   Анатомия задаётся примитивами (эллипсоиды, скруглённые конусы), которые
   плавно сливаются в одну поверхность (signed distance field). Дальше:
   surface nets → сетка, нормали по градиенту поля, мягкие тени (AO),
   веса костей и зоны окраса. Результат — static/dog3d/kulik.bin.

   Размеры — в «метрах» модели, сняты с референса (вид сбоку/спереди/сзади):
   X — вперёд к носу, Y — вверх, Z — влево. Земля — Y = 0.

   Запуск: node tools/dog3d/build.mjs  */
import { writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const OUT = join(dirname(fileURLToPath(import.meta.url)), "../../static/dog3d/kulik.bin");
const VOX = +(process.env.VOX || 0.0021);

/* ---------- скелет ---------- */
// [имя, родитель, x, y, z]
const BONES = [
  ["root", null, 0, 0, 0],
  ["spine", "root", -0.05, 0.22, 0],
  ["chest", "spine", 0.08, 0.2, 0],
  ["neck1", "chest", 0.14, 0.26, 0],
  ["neck2", "neck1", 0.18, 0.32, 0],
  ["head", "neck2", 0.21, 0.4, 0],
  ["jaw", "head", 0.235, 0.36, 0],
  ["hips", "spine", -0.13, 0.225, 0],
  ["pelvis", "hips", -0.2, 0.225, 0],
];
for (const [s, z] of [["l", 1], ["r", -1]]) {
  BONES.push([`shoulder_${s}`, "chest", 0.1, 0.17, 0.048 * z], [`elbow_${s}`, `shoulder_${s}`, 0.087, 0.088, 0.054 * z], [`wrist_${s}`, `elbow_${s}`, 0.125, 0.03, 0.047 * z]);
  BONES.push([`hip_${s}`, "pelvis", -0.21, 0.19, 0.045 * z], [`stifle_${s}`, `hip_${s}`, -0.205, 0.1, 0.053 * z], [`hock_${s}`, `stifle_${s}`, -0.28, 0.048, 0.05 * z]);
}
const TAIL = [[-0.278, 0.252, 0.022], [-0.298, 0.208, 0.018], [-0.313, 0.164, 0.0145], [-0.326, 0.124, 0.0112], [-0.338, 0.089, 0.0082], [-0.348, 0.058, 0.0052]];
TAIL.slice(0, -1).forEach(([x, y], i) => BONES.push([`tail${i + 1}`, i ? `tail${i}` : "pelvis", x, y, 0]));
const BONE_ID = Object.fromEntries(BONES.map((b, i) => [b[0], i]));

/* ---------- примитивы ---------- */
const P = [];
// rot: поворот вокруг Z (наклон в боковой проекции), sz — сплющивание по Z
const ell = (c, r, bone, k = 0.03, o = {}) => P.push({ t: "e", c, r, bone, k, rot: o.rot || 0, zone: o.zone || "fur", sub: !!o.sub });
const cone = (a, b, ra, rb, bone, k = 0.03, o = {}) => P.push({ t: "c", a, b, ra, rb, bone, k, sz: o.sz || 1, zone: o.zone || "fur", sub: !!o.sub });

// туловище: вытянутый «бочонок» грудной клетки, киль за передними лапами
cone([0.12, 0.195, 0], [-0.1, 0.216, 0], 0.093, 0.07, "chest", 0.035, { sz: 0.84 });
ell([0.07, 0.142, 0], [0.085, 0.05, 0.054], "chest", 0.04);       // киль — самая низкая точка
ell([0.198, 0.2, 0], [0.04, 0.06, 0.048], "chest", 0.03);          // форбруст
ell([-0.02, 0.206, 0], [0.11, 0.077, 0.072], "spine", 0.04);
ell([-0.125, 0.226, 0], [0.095, 0.061, 0.062], "hips", 0.04);        // подтянутая поясница
ell([-0.218, 0.222, 0], [0.078, 0.071, 0.066], "pelvis", 0.04);       // круп
for (const z of [1, -1]) {
  const s = z > 0 ? "l" : "r";
  // передние: лопатка, плечо, предплечье чуть внутрь, пясть, лапа с пальцами
  ell([0.11, 0.19, 0.046 * z], [0.048, 0.088, 0.03], `shoulder_${s}`, 0.03, { rot: -0.45 });
  ell([0.087, 0.115, 0.055 * z], [0.036, 0.046, 0.029], `elbow_${s}`, 0.022);
  cone([0.088, 0.092, 0.054 * z], [0.125, 0.033, 0.046 * z], 0.022, 0.016, `elbow_${s}`, 0.018);
  cone([0.125, 0.033, 0.046 * z], [0.139, 0.016, 0.049 * z], 0.016, 0.0145, `wrist_${s}`, 0.01);
  ell([0.146, 0.0125, 0.05 * z], [0.029, 0.0125, 0.024], `wrist_${s}`, 0.011);
  for (const dz of [-0.0165, -0.0055, 0.0055, 0.0165]) {
    const fx = 0.163 - Math.abs(dz) * 0.35, zz = 0.05 * z + dz * 1.05 + 0.004 * z;   // лапы чуть врозь
    ell([fx, 0.0105, zz], [0.0108, 0.0105, 0.0084], `wrist_${s}`, 0.005);
    ell([fx + 0.0108, 0.0058, zz], [0.0075, 0.0042, 0.0031], `wrist_${s}`, 0.003, { rot: -0.4, zone: "claw" });
  }
  // задние: мощное бедро, сухая голень, скакательный сустав, плюсна, лапа
  ell([-0.215, 0.172, 0.045 * z], [0.064, 0.088, 0.037], `hip_${s}`, 0.035, { rot: 0.35 });
  ell([-0.2, 0.12, 0.05 * z], [0.04, 0.034, 0.03], `hip_${s}`, 0.025);
  cone([-0.205, 0.1, 0.053 * z], [-0.28, 0.048, 0.05 * z], 0.027, 0.0145, `stifle_${s}`, 0.02);
  cone([-0.28, 0.048, 0.05 * z], [-0.264, 0.015, 0.052 * z], 0.0145, 0.014, `hock_${s}`, 0.01);
  ell([-0.253, 0.0122, 0.053 * z], [0.027, 0.012, 0.022], `hock_${s}`, 0.011);
  for (const dz of [-0.015, -0.005, 0.005, 0.015]) {
    const fx = -0.235 - Math.abs(dz) * 0.35, zz = 0.053 * z + dz * 1.05;
    ell([fx, 0.0102, zz], [0.0102, 0.0098, 0.0079], `hock_${s}`, 0.005);
    ell([fx + 0.0102, 0.0056, zz], [0.007, 0.004, 0.003], `hock_${s}`, 0.003, { rot: -0.4, zone: "claw" });
  }
  // рельеф: суставы и мышцы, которые видны под короткой шерстью
  ell([0.088, 0.262, 0.036 * z], [0.042, 0.018, 0.014], `shoulder_${s}`, 0.03, { rot: -0.5 });   // верх лопатки у холки
  ell([0.163, 0.198, 0.045 * z], [0.026, 0.03, 0.021], `shoulder_${s}`, 0.022);                // плечевой сустав
  ell([0.07, 0.142, 0.05 * z], [0.032, 0.04, 0.021], `shoulder_${s}`, 0.022, { rot: -0.25 });  // трицепс
  ell([0.07, 0.097, 0.051 * z], [0.014, 0.013, 0.013], `elbow_${s}`, 0.01);                    // локоть
  ell([0.11, 0.06, 0.049 * z], [0.016, 0.03, 0.017], `elbow_${s}`, 0.015, { rot: 0.5 });      // мышцы предплечья
  ell([-0.245, 0.168, 0.047 * z], [0.034, 0.06, 0.023], `hip_${s}`, 0.022, { rot: 0.5 });      // задняя поверхность бедра
  ell([-0.192, 0.155, 0.047 * z], [0.028, 0.042, 0.02], `hip_${s}`, 0.02, { rot: -0.2 });       // передняя мышца бедра
  ell([-0.186, 0.103, 0.052 * z], [0.016, 0.017, 0.017], `stifle_${s}`, 0.011);               // колено
  ell([-0.235, 0.085, 0.049 * z], [0.022, 0.026, 0.017], `stifle_${s}`, 0.015, { rot: 0.7 });    // икра
  ell([-0.291, 0.056, 0.05 * z], [0.011, 0.014, 0.011], `hock_${s}`, 0.009);                  // пяточный бугор
  ell([-0.16, 0.165, 0.046 * z], [0.026, 0.022, 0.017], "hips", 0.025);                         // складка паха
}
ell([0.05, 0.288, 0], [0.06, 0.016, 0.03], "chest", 0.035);       // холка

// шея — длинная, сухая, поднимается от холки
cone([0.135, 0.24, 0], [0.185, 0.318, 0], 0.068, 0.055, "neck1", 0.035, { sz: 0.8 });
cone([0.185, 0.318, 0], [0.218, 0.388, 0], 0.055, 0.043, "neck2", 0.03, { sz: 0.82 });
ell([0.214, 0.33, 0], [0.032, 0.045, 0.034], "neck2", 0.03);                 // горло
// голова: вытянутый череп, плавный стоп, длинная сужающаяся морда
ell([0.212, 0.421, 0], [0.058, 0.036, 0.054], "head", 0.025);
ell([0.25, 0.421, 0], [0.036, 0.029, 0.04], "head", 0.025);
ell([0.228, 0.396, 0], [0.045, 0.031, 0.047], "head", 0.025);          // скулы
cone([0.265, 0.394, 0], [0.34, 0.376, 0], 0.033, 0.017, "head", 0.025, { sz: 0.92 });
ell([0.3, 0.356, 0], [0.044, 0.012, 0.017], "head", 0.012);         // верхняя губа (брыли)
ell([0.344, 0.381, 0], [0.012, 0.0115, 0.0135], "head", 0.006, { zone: "nose" });
cone([0.24, 0.356, 0], [0.322, 0.345, 0], 0.022, 0.0105, "jaw", 0.012, { sz: 0.75 });
for (const z of [1, -1]) {
  ell([0.256, 0.438, 0.03 * z], [0.015, 0.007, 0.012], "head", 0.01);      // надбровья
  ell([0.256, 0.422, 0.035 * z], [0.0126, 0.0118, 0.0126], "head", 0.005, { sub: true });  // глазницы
  ell([0.3545, 0.377, 0.0058 * z], [0.0036, 0.0026, 0.0032], "head", 0.003, { sub: true, zone: "nose" });  // ноздри
}
// хвост
for (let i = 0; i < TAIL.length - 1; i++) {
  const [ax, ay, ar] = TAIL[i], [bx, by, br] = TAIL[i + 1];
  cone([ax, ay, 0], [bx, by, 0], ar, br, `tail${i + 1}`, 0.015);
}

/* ---------- поле расстояний ---------- */
const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };
const smax = (a, b, k) => -smin(-a, -b, k);
for (const p of P) {
  if (p.t === "e") { p.cs = Math.cos(-p.rot); p.sn = Math.sin(-p.rot); }
  else {
    p.ba = [p.b[0] - p.a[0], p.b[1] - p.a[1], (p.b[2] - p.a[2]) / p.sz];
    p.l2 = p.ba[0] ** 2 + p.ba[1] ** 2 + p.ba[2] ** 2;
    p.rr = p.ra - p.rb; p.a2 = p.l2 - p.rr * p.rr; p.il2 = 1 / p.l2;
  }
  const r = p.t === "e" ? Math.max(...p.r) : Math.max(p.ra, p.rb);
  const lo = p.t === "e" ? p.c.map((v) => v - r) : p.a.map((v, i) => Math.min(v, p.b[i]) - r);
  const hi = p.t === "e" ? p.c.map((v) => v + r) : p.a.map((v, i) => Math.max(v, p.b[i]) + r);
  p.lo = lo.map((v) => v - p.k - 0.01); p.hi = hi.map((v) => v + p.k + 0.01);
}
function primDist(p, x, y, z) {
  if (p.t === "e") {
    let dx = x - p.c[0], dy = y - p.c[1]; const dz = z - p.c[2];
    if (p.rot) { const t = dx * p.cs - dy * p.sn; dy = dx * p.sn + dy * p.cs; dx = t; }
    const ax = dx / p.r[0], ay = dy / p.r[1], az = dz / p.r[2];
    const k0 = Math.sqrt(ax * ax + ay * ay + az * az);
    const bx = ax / p.r[0], by = ay / p.r[1], bz = az / p.r[2];
    const k1 = Math.sqrt(bx * bx + by * by + bz * bz);
    return k1 < 1e-9 ? -Math.min(...p.r) : (k0 * (k0 - 1)) / k1;
  }
  const px = x - p.a[0], py = y - p.a[1], pz = (z - p.a[2]) / p.sz, ba = p.ba, l2 = p.l2, rr = p.rr;
  const yy = px * ba[0] + py * ba[1] + pz * ba[2], zz = yy - l2;
  const xv0 = px * l2 - ba[0] * yy, xv1 = py * l2 - ba[1] * yy, xv2 = pz * l2 - ba[2] * yy;
  const x2 = xv0 * xv0 + xv1 * xv1 + xv2 * xv2, y2 = yy * yy * l2, z2 = zz * zz * l2;
  const k = Math.sign(rr) * rr * rr * x2;
  let d;
  if (Math.sign(zz) * p.a2 * z2 > k) d = Math.sqrt(x2 + z2) * p.il2 - p.rb;
  else if (Math.sign(yy) * p.a2 * y2 < k) d = Math.sqrt(x2 + y2) * p.il2 - p.ra;
  else d = (Math.sqrt(x2 * p.a2 * p.il2) + yy * rr) * p.il2 - p.ra;
  return d * Math.min(1, p.sz);
}
const ADD = P.filter((p) => !p.sub), SUB = P.filter((p) => p.sub);
function sdf(x, y, z) {
  let d = 1;
  for (const p of ADD) {
    if (x < p.lo[0] || x > p.hi[0] || y < p.lo[1] || y > p.hi[1] || z < p.lo[2] || z > p.hi[2]) continue;
    d = smin(d, primDist(p, x, y, z), p.k);
  }
  if (d > 0.02) return d;
  for (const p of SUB) {
    if (x < p.lo[0] || x > p.hi[0] || y < p.lo[1] || y > p.hi[1] || z < p.lo[2] || z > p.hi[2]) continue;
    d = smax(d, -primDist(p, x, y, z), p.k);
  }
  return d;
}
const grad = (x, y, z, e = 0.0006) => {
  const gx = sdf(x + e, y, z) - sdf(x - e, y, z), gy = sdf(x, y + e, z) - sdf(x, y - e, z), gz = sdf(x, y, z + e) - sdf(x, y, z - e);
  const l = Math.hypot(gx, gy, gz) || 1;
  return [gx / l, gy / l, gz / l];
};

/* ---------- surface nets ---------- */
const B0 = [-0.39, -0.004, -0.1], B1 = [0.375, 0.485, 0.1];
const N = B0.map((v, i) => Math.ceil((B1[i] - v) / VOX) + 1);
const [NX, NY, NZ] = N;
console.log("grid", N.join("×"), (NX * NY * NZ / 1e6).toFixed(1) + "M");
let t0 = Date.now();
const F = new Float32Array(NX * NY * NZ);
const idx = (i, j, k) => (k * NY + j) * NX + i;
for (let k = 0; k < NZ; k++) for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++)
  F[idx(i, j, k)] = sdf(B0[0] + i * VOX, B0[1] + j * VOX, B0[2] + k * VOX);
console.log("field", Date.now() - t0, "ms");

const vmap = new Int32Array((NX - 1) * (NY - 1) * (NZ - 1)).fill(-1);
const cidx = (i, j, k) => (k * (NY - 1) + j) * (NX - 1) + i;
const pos = [];
const EDGES = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
for (let k = 0; k < NZ - 1; k++) for (let j = 0; j < NY - 1; j++) for (let i = 0; i < NX - 1; i++) {
  const c = [];
  let neg = 0;
  for (let n = 0; n < 8; n++) { const v = F[idx(i + (n & 1), j + ((n >> 1) & 1), k + ((n >> 2) & 1))]; c.push(v); if (v < 0) neg++; }
  if (neg === 0 || neg === 8) continue;
  let sx = 0, sy = 0, sz = 0, cnt = 0;
  for (const [a, b] of EDGES) {
    if ((c[a] < 0) === (c[b] < 0)) continue;
    const t = c[a] / (c[a] - c[b]);
    const ax = a & 1, ay = (a >> 1) & 1, az = (a >> 2) & 1, bx = b & 1, by = (b >> 1) & 1, bz = (b >> 2) & 1;
    sx += ax + (bx - ax) * t; sy += ay + (by - ay) * t; sz += az + (bz - az) * t; cnt++;
  }
  vmap[cidx(i, j, k)] = pos.length / 3;
  pos.push(B0[0] + (i + sx / cnt) * VOX, B0[1] + (j + sy / cnt) * VOX, B0[2] + (k + sz / cnt) * VOX);
}
const tris = [];
const quad = (a, b, c, d, flip) => { if ([a, b, c, d].some((v) => v < 0)) return; flip ? tris.push(a, c, b, a, d, c) : tris.push(a, b, c, a, c, d); };
for (let k = 1; k < NZ - 1; k++) for (let j = 1; j < NY - 1; j++) for (let i = 1; i < NX - 1; i++) {
  const v0 = F[idx(i, j, k)] < 0;
  if (i < NX - 1 && v0 !== (F[idx(i + 1, j, k)] < 0)) quad(vmap[cidx(i, j - 1, k - 1)], vmap[cidx(i, j, k - 1)], vmap[cidx(i, j, k)], vmap[cidx(i, j - 1, k)], !v0);
  if (j < NY - 1 && v0 !== (F[idx(i, j + 1, k)] < 0)) quad(vmap[cidx(i - 1, j, k - 1)], vmap[cidx(i - 1, j, k)], vmap[cidx(i, j, k)], vmap[cidx(i, j, k - 1)], !v0);
  if (k < NZ - 1 && v0 !== (F[idx(i, j, k + 1)] < 0)) quad(vmap[cidx(i - 1, j - 1, k)], vmap[cidx(i, j - 1, k)], vmap[cidx(i, j, k)], vmap[cidx(i - 1, j, k)], !v0);
}
console.log("raw verts", pos.length / 3, "tris", tris.length / 3, Date.now() - t0, "ms");
const TARGET = +(process.env.TRIS || 85000);
const dec = decimate(pos, tris, TARGET);
pos.length = 0; for (const v of dec.pos) pos.push(v); tris.length = 0; for (const v of dec.tris) tris.push(v);
const VC = pos.length / 3;
console.log("verts", VC, "tris", tris.length / 3, Date.now() - t0, "ms");

/* ---------- уточнение позиций и нормали ---------- */
const nor = new Float32Array(VC * 3);
for (let v = 0; v < VC; v++) {
  let x = pos[v * 3], y = pos[v * 3 + 1], z = pos[v * 3 + 2];
  for (let it = 0; it < 3; it++) { const d = sdf(x, y, z), g = grad(x, y, z); x -= g[0] * d; y -= g[1] * d; z -= g[2] * d; }
  pos[v * 3] = x; pos[v * 3 + 1] = y; pos[v * 3 + 2] = z;
  const g = grad(x, y, z, 0.0015);
  nor.set(g, v * 3);
}

/* ---------- AO, веса костей, зоны ---------- */
const sdfAO = (x, y, z) => Math.min(sdf(x, y, z), y + 0.001);
const smooth = (v, a, b) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
const skinI = new Uint8Array(VC * 4), skinW = new Uint8Array(VC * 4), zone = new Uint8Array(VC * 4);
const SIG = 0.0075;
for (let v = 0; v < VC; v++) {
  const x = pos[v * 3], y = pos[v * 3 + 1], z = pos[v * 3 + 2], nx = nor[v * 3], ny = nor[v * 3 + 1], nz = nor[v * 3 + 2];
  // AO: шаги вдоль нормали + пара наклонных направлений
  let occ = 0;
  const dirs = [[nx, ny, nz]];
  for (const [ax, ay, az] of [[0, 1, 0], [1, 0, 0], [0, 0, 1]]) {
    let tx = ny * az - nz * ay, ty = nz * ax - nx * az, tz = nx * ay - ny * ax; const l = Math.hypot(tx, ty, tz);
    if (l < 0.3) continue; tx /= l; ty /= l; tz /= l;
    for (const s of [0.6, -0.6]) { const dx = nx + tx * s, dy = ny + ty * s, dz = nz + tz * s, m = Math.hypot(dx, dy, dz); dirs.push([dx / m, dy / m, dz / m]); }
    if (dirs.length >= 5) break;
  }
  for (const [dx, dy, dz] of dirs) {
    let o = 0, w = 1;
    for (let s = 1; s <= 5; s++) { const h = 0.006 * s * s * 0.7 + 0.002; o += w * Math.max(0, h - sdfAO(x + dx * h, y + dy * h, z + dz * h)) / h; w *= 0.7; }
    occ += o;
  }
  const ao = Math.max(0, Math.min(1, 1 - (occ / dirs.length) * 0.75));

  // влияние примитивов → кости и зоны
  const ds = [];
  let dmin = 1e9;
  for (const p of ADD) { const d = primDist(p, x, y, z); ds.push(d); if (d < dmin) dmin = d; }
  const bw = new Float64Array(BONES.length);
  let claw = 0, nose = 0, tot = 0;
  ADD.forEach((p, i) => {
    const w = Math.exp(-(ds[i] - dmin) / SIG);
    bw[BONE_ID[p.bone]] += w; tot += w;
    if (p.zone === "claw") claw += w;
    if (p.zone === "nose") nose += w;
  });
  claw = 0; nose = 0;
  ADD.forEach((p, i) => {
    if (p.zone === "claw") claw = Math.max(claw, 1 - smooth(ds[i], 0.0006, 0.0022));
    if (p.zone === "nose") nose = Math.max(nose, 1 - smooth(ds[i], 0.0016, 0.0045));
  });
  for (const p of SUB) if (p.zone === "nose") { const d = primDist(p, x, y, z); if (d < 0.002) nose = 1; }
  const top = [...bw.keys()].sort((a, b) => bw[b] - bw[a]).slice(0, 4);
  const sum = top.reduce((s, b) => s + bw[b], 0);
  let acc = 0;
  top.forEach((b, n) => {
    skinI[v * 4 + n] = b;
    const q = n === top.length - 1 ? 255 - acc : Math.floor((bw[b] / sum) * 255);
    skinW[v * 4 + n] = q; acc += q;
  });

  // зона 0: чепрак (тёмная спина) · 1: подпалины · 2: чёрное (нос, ободок глаз, когти) · 3: AO
  const az = Math.abs(z);
  const isHead = x > 0.15 && y > 0.33;
  let saddle = smooth(ny, 0.15, 0.85) * smooth(y, 0.2, 0.28) * (x < 0.2 ? 1 : 0.6);
  saddle = Math.max(saddle, smooth(ny, 0.0, 0.8) * (isHead ? 0.45 : 0));
  if (x < -0.26) saddle = Math.max(saddle, smooth(ny, -0.2, 0.6) * 0.7);           // хвост сверху
  saddle = Math.max(saddle, isHead ? smooth(x, 0.29, 0.34) * 0.5 : 0);             // морда к носу темнее
  let tan = 0;
  if (isHead) {
    tan = Math.max(tan, smooth(x, 0.275, 0.3) * (1 - smooth(ny, 0.4, 0.9)) * 0.9);   // бока морды и губы
    tan = Math.max(tan, smooth(-ny, -0.1, 0.5) * smooth(x, 0.2, 0.26));               // низ челюсти
    tan = Math.max(tan, 1 - smooth(Math.hypot(x - 0.258, y - 0.446, az - 0.025), 0.006, 0.011)); // «брови»
    tan = Math.max(tan, smooth(x, 0.215, 0.25) * smooth(-y, -0.4, -0.375) * smooth(az, 0.02, 0.035) * 0.8); // щёки
  }
  tan = Math.max(tan, smooth(x, 0.15, 0.2) * smooth(-y, -0.26, -0.16) * smooth(nx, -0.1, 0.4));       // грудь
  tan = Math.max(tan, smooth(-y, -0.075, -0.035));                                                 // низ лап
  if (y < 0.13 && y > 0.03) tan = Math.max(tan, smooth(-nz * Math.sign(z), 0.1, 0.7) * 0.8);        // лапы изнутри
  if (x < -0.27) tan = Math.max(tan, smooth(-ny, 0.0, 0.6) * 0.8);                                 // хвост снизу
  tan = Math.max(tan, smooth(-ny, 0.3, 0.85) * smooth(-y, -0.17, -0.1) * 0.6);                     // живот
  let black = Math.max(claw, nose);
  if (isHead) {
    const de = Math.hypot(x - 0.256, y - 0.422, az - 0.035);
    black = Math.max(black, (1 - smooth(de, 0.0128, 0.0152)) * 0.85);                               // ободок глаза
    black = Math.max(black, (1 - smooth(Math.abs(y - 0.3465 - (0.33 - x) * 0.08), 0.0012, 0.0035)) * smooth(x, 0.27, 0.3) * smooth(az, 0.004, 0.012) * 0.8); // линия губ
  }
  zone[v * 4] = Math.round(saddle * 255); zone[v * 4 + 1] = Math.round(Math.min(1, tan) * 255);
  zone[v * 4 + 2] = Math.round(black * 255); zone[v * 4 + 3] = Math.round(ao * 255);
}
console.log("attrs", Date.now() - t0, "ms");

/* ---------- запись: [u32 длина JSON][JSON][int16 pos][int8 nor][u8 skinI][u8 skinW][u8 zone][u16|u32 index] ---------- */
const Q = 32767 / 0.5;   // координаты в пределах ±0.5
const meta = {
  v: 1, verts: VC, tris: tris.length / 3, q: 1 / Q, idx32: VC > 65535,
  bones: BONES.map(([n, p, x, y, z]) => ({ n, p, x, y, z })),
  tail: TAIL,
  // где крепятся уши и глаза (рисуются отдельно в браузере)
  eye: { c: [0.256, 0.422, 0.035], r: 0.0118 }, ear: { c: [0.2, 0.447, 0.05] },
};
const js = Buffer.from(JSON.stringify(meta));
const pad = (n) => (4 - (n % 4)) % 4;
const parts = [];
const head = Buffer.alloc(4); head.writeUInt32LE(js.length + pad(js.length)); parts.push(head, js, Buffer.alloc(pad(js.length)));
const p16 = new Int16Array(VC * 3); for (let i = 0; i < VC * 3; i++) p16[i] = Math.round(pos[i] * Q);
const n8 = new Int8Array(VC * 3); for (let i = 0; i < VC * 3; i++) n8[i] = Math.round(nor[i] * 127);
const ib = meta.idx32 ? new Uint32Array(tris) : new Uint16Array(tris);
for (const a of [p16, n8, skinI, skinW, zone, ib]) { const b = Buffer.from(a.buffer, a.byteOffset, a.byteLength); parts.push(b, Buffer.alloc(pad(b.length))); }
mkdirSync(dirname(OUT), { recursive: true });
writeFileSync(OUT, Buffer.concat(parts));
console.log("written", OUT, (Buffer.concat(parts).length / 1024).toFixed(0) + " KB", Date.now() - t0, "ms");

/* ---------- упрощение сетки: схлопывание рёбер по квадрикам (Garland–Heckbert) ---------- */
function decimate(P0, T0, target) {
  const V = P0.length / 3, Fn = T0.length / 3;
  const px = Float64Array.from(P0);
  const F = Int32Array.from(T0);
  const fAlive = new Uint8Array(Fn).fill(1);
  const vAlive = new Uint8Array(V).fill(1);
  const vf = Array.from({ length: V }, () => []);
  for (let f = 0; f < Fn; f++) for (let c = 0; c < 3; c++) vf[F[f * 3 + c]].push(f);
  const Q = new Float64Array(V * 10);
  const fnorm = (f, out, ov = -1, op = null) => {
    const p = (c) => { const v = F[f * 3 + c]; return v === ov ? op : [px[v * 3], px[v * 3 + 1], px[v * 3 + 2]]; };
    const a = p(0), b = p(1), c = p(2);
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], wx = c[0] - a[0], wy = c[1] - a[1], wz = c[2] - a[2];
    out[0] = uy * wz - uz * wy; out[1] = uz * wx - ux * wz; out[2] = ux * wy - uy * wx;
    const l = Math.hypot(out[0], out[1], out[2]); out[3] = l;
    if (l > 0) { out[0] /= l; out[1] /= l; out[2] /= l; }
    out[4] = -(out[0] * a[0] + out[1] * a[1] + out[2] * a[2]);
    return out;
  };
  const tmp = new Float64Array(5);
  for (let f = 0; f < Fn; f++) {
    fnorm(f, tmp);
    const [a, b, c, , d] = tmp, w = tmp[3] * 0.5;
    const q = [a * a, a * b, a * c, a * d, b * b, b * c, b * d, c * c, c * d, d * d];
    for (let k = 0; k < 3; k++) { const v = F[f * 3 + k]; for (let i = 0; i < 10; i++) Q[v * 10 + i] += q[i] * w; }
  }
  const qerr = (q, x, y, z) => q[0] * x * x + 2 * q[1] * x * y + 2 * q[2] * x * z + 2 * q[3] * x + q[4] * y * y + 2 * q[5] * y * z + 2 * q[6] * y + q[7] * z * z + 2 * q[8] * z + q[9];
  const qs = new Float64Array(10);
  const best = (a, b) => {
    for (let i = 0; i < 10; i++) qs[i] = Q[a * 10 + i] + Q[b * 10 + i];
    let bc = Infinity, bp = null;
    for (const t of [0, 0.5, 1]) {
      const x = px[a * 3] + (px[b * 3] - px[a * 3]) * t, y = px[a * 3 + 1] + (px[b * 3 + 1] - px[a * 3 + 1]) * t, z = px[a * 3 + 2] + (px[b * 3 + 2] - px[a * 3 + 2]) * t;
      const e = qerr(qs, x, y, z);
      if (e < bc) { bc = e; bp = [x, y, z]; }
    }
    const len2 = (px[a * 3] - px[b * 3]) ** 2 + (px[a * 3 + 1] - px[b * 3 + 1]) ** 2 + (px[a * 3 + 2] - px[b * 3 + 2]) ** 2;
    return [bc + len2 * 1e-7, bp];   // слабый штраф за длину — треугольники ровнее
  };
  // куча (минимум) с «версиями» вершин для ленивого удаления
  const ver = new Uint32Array(V);
  const hc = [], ha = [], hb = [], hva = [], hvb = [];
  const swap = (i, j) => { for (const h of [hc, ha, hb, hva, hvb]) { const t = h[i]; h[i] = h[j]; h[j] = t; } };
  const push = (c, a, b) => {
    hc.push(c); ha.push(a); hb.push(b); hva.push(ver[a]); hvb.push(ver[b]);
    let i = hc.length - 1;
    while (i > 0) { const p = (i - 1) >> 1; if (hc[p] <= hc[i]) break; swap(i, p); i = p; }
  };
  const pop = () => {
    const r = [hc[0], ha[0], hb[0], hva[0], hvb[0]];
    const last = hc.length - 1; swap(0, last); for (const h of [hc, ha, hb, hva, hvb]) h.pop();
    let i = 0;
    for (;;) { const l = 2 * i + 1, rr = l + 1; let m = i; if (l < hc.length && hc[l] < hc[m]) m = l; if (rr < hc.length && hc[rr] < hc[m]) m = rr; if (m === i) break; swap(i, m); i = m; }
    return r;
  };
  const nbrs = (v) => { const s = new Set(); for (const f of vf[v]) if (fAlive[f]) for (let c = 0; c < 3; c++) { const u = F[f * 3 + c]; if (u !== v) s.add(u); } return s; };
  for (let f = 0; f < Fn; f++) for (let c = 0; c < 3; c++) {
    const a = F[f * 3 + c], b = F[f * 3 + (c + 1) % 3];
    if (a < b) push(best(a, b)[0], a, b);
  }
  let alive = Fn;
  const n0 = new Float64Array(5), n1 = new Float64Array(5);
  while (alive > target && hc.length) {
    const [, a, b, va, vb] = pop();
    if (!vAlive[a] || !vAlive[b] || ver[a] !== va || ver[b] !== vb) continue;
    const na = nbrs(a);
    if (!na.has(b)) continue;
    const nb = nbrs(b);
    let common = 0; for (const u of na) if (nb.has(u)) common++;
    if (common !== 2) continue;                                   // сохраняем многообразие
    const [, p] = best(a, b);
    let bad = false;
    for (const v of [a, b]) for (const f of vf[v]) {
      if (!fAlive[f]) continue;
      const fa = F.subarray(f * 3, f * 3 + 3);
      if (fa.includes(a) && fa.includes(b)) continue;
      fnorm(f, n0); fnorm(f, n1, v, p);
      if (n1[3] < 1e-12 || n0[0] * n1[0] + n0[1] * n1[1] + n0[2] * n1[2] < 0.3) { bad = true; break; }
    }
    if (bad) { ver[a]++; continue; }   // попробуем позже с новыми соседями
    px[a * 3] = p[0]; px[a * 3 + 1] = p[1]; px[a * 3 + 2] = p[2];
    for (let i = 0; i < 10; i++) Q[a * 10 + i] += Q[b * 10 + i];
    for (const f of vf[b]) {
      if (!fAlive[f]) continue;
      const fa = F.subarray(f * 3, f * 3 + 3);
      if (fa.includes(a)) { fAlive[f] = 0; alive--; continue; }
      for (let c = 0; c < 3; c++) if (F[f * 3 + c] === b) F[f * 3 + c] = a;
      vf[a].push(f);
    }
    vAlive[b] = 0; vf[b] = [];
    vf[a] = vf[a].filter((f) => fAlive[f]);
    ver[a]++;
    for (const u of nbrs(a)) ver[u]++;
    for (const u of nbrs(a)) for (const w of nbrs(u)) if (w !== u) { const x = Math.min(u, w), y = Math.max(u, w); if (x === a || y === a || x === u) push(best(x, y)[0], x, y); }
  }
  const remap = new Int32Array(V).fill(-1), outP = [], outT = [];
  for (let f = 0; f < Fn; f++) {
    if (!fAlive[f]) continue;
    for (let c = 0; c < 3; c++) {
      const v = F[f * 3 + c];
      if (remap[v] < 0) { remap[v] = outP.length / 3; outP.push(px[v * 3], px[v * 3 + 1], px[v * 3 + 2]); }
      outT.push(remap[v]);
    }
  }
  return { pos: outP, tris: outT };
}
