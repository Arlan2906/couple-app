/* Кулик — реалистичная рисованная такса (SVG).
   Совместима с прежней таксой: тот же viewBox 200×220 у сидящей и 260×130 у спящей,
   те же группы и точки вращения (.body .head .tail .ear-l .ear-r .eyes-open .eyes-happy
   .brows .mouth-* .tongue .bowl .tag), поэтому CSS-состояния, гардероб и письмо
   продолжают работать. Внутри групп — «живые» подгруппы с data-k, их двигает kulik-life.js.

   Объём — слоями градиентов (без SVG-фильтров: в WebKit они пересчитываются каждый кадр
   и тормозят анимацию), шерсть — тысячи тонких штрихов по направлению роста. */
(function () {
  "use strict";

  /* ---------- палитры ---------- */
  const PAL = {
    red: {
      light: "#EBA56A", mid: "#C8713A", deep: "#9A4A1E", dark: "#6B2D10", shadow: "#3A1606",
      chest: "#F0B57C", muzzle: "#DB9358", ear: ["#9A4820", "#6E2C0E", "#4A1A06"], rim: "#FFDCAE",
      hairLight: "#FFD3A1", hairDark: "#5E2408", brow: null, tan: null,
    },
    blacktan: {
      light: "#6A5650", mid: "#3E2E29", deep: "#2A1E1A", dark: "#1A1210", shadow: "#0C0807",
      chest: "#D99455", muzzle: "#C98547", ear: ["#3A2B27", "#22191A", "#100B0A"], rim: "#E8C9A8",
      hairLight: "#9C8578", hairDark: "#000000", brow: "#D99254", tan: "#D99455",
    },
  };
  const palOf = (P) => (P && P.browSpot ? PAL.blacktan : PAL.red);

  /* ---------- утилиты ---------- */
  let seq = 0;
  const rng = (seed) => { let s = seed >>> 0 || 1; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); };
  // зеркальное отражение пути относительно x = 100 (только абсолютные команды M L C Q Z)
  const mir = (d) => d.replace(/(-?\d*\.?\d+),\s*(-?\d*\.?\d+)/g, (_, x, y) => `${+(200 - +x).toFixed(2)},${y}`);
  const f2 = (v) => Math.round(v * 100) / 100;

  // шерсть: короткие изогнутые штрихи по полю направлений dir(x, y) → угол
  const furCache = new Map();
  function fur(key, box, n, len, dir, seed, curl = 0.25) {
    const k = key + n;
    if (furCache.has(k)) return furCache.get(k);
    const r = rng(seed);
    let d = "";
    for (let i = 0; i < n; i++) {
      const x = box[0] + r() * (box[2] - box[0]), y = box[1] + r() * (box[3] - box[1]);
      const a = dir(x, y) + (r() - 0.5) * 0.5, l = len * (0.55 + r() * 0.7);
      const ex = Math.cos(a) * l, ey = Math.sin(a) * l, b = (r() - 0.5) * curl * l;
      d += `M${f2(x)} ${f2(y)}q${f2(ex / 2 - Math.sin(a) * b)} ${f2(ey / 2 + Math.cos(a) * b)} ${f2(ex)} ${f2(ey)}`;
    }
    furCache.set(k, d);
    return d;
  }
  const furLayers = (I, clip, d1, d2, pal, op = 1) => `
    <g clip-path="url(#${I}-${clip})" fill="none" stroke-linecap="round">
      <path d="${d1}" stroke="${pal.hairDark}" stroke-opacity="${0.17 * op}" stroke-width=".3"/>
      <path d="${d2}" stroke="${pal.hairLight}" stroke-opacity="${0.15 * op}" stroke-width=".26"/>
    </g>`;

  // контровой свет: широкая мягкая обводка внутри формы, ярче с одной стороны
  const rim = (I, clip, d, grad = "rimBoth", w = 5, op = 1) => `
    <g clip-path="url(#${I}-${clip})" fill="none">
      <path d="${d}" stroke="url(#${I}-${grad})" stroke-width="${w * 2.2}" stroke-opacity="${0.22 * op}"/>
      <path d="${d}" stroke="url(#${I}-${grad})" stroke-width="${w}" stroke-opacity="${0.3 * op}"/>
    </g>`;
  // мягкая тень по краю формы (ambient occlusion)
  const edgeShade = (I, clip, d, w = 7, op = 0.35) => `<g clip-path="url(#${I}-${clip})" fill="none"><path d="${d}" stroke="#000" stroke-opacity="${op * 0.5}" stroke-width="${w * 1.6}"/><path d="${d}" stroke="#000" stroke-opacity="${op * 0.5}" stroke-width="${w * 0.7}"/></g>`;

  /* ---------- формы (левая половина; правая — зеркалом) ---------- */
  const S = {
    haunch: "M 66,156 C 53,158 45,170 45,185 C 45,198 52,205.5 63,205.5 L 83,205.5 C 86.5,194 86.5,176 81.5,165 C 78,158.6 72.6,155.6 66,156 Z",
    hindPaw: "M 33.5,207.5 C 32.5,201 39,197 47,197 C 56,197 63.5,200.5 64.5,207.5 Z",
    torso: "M 76,104 C 66,114 59,130 59,148 C 59,168 66,184 77,196 L 123,196 C 134,184 141,168 141,148 C 141,130 134,114 124,104 Z",
    chest: "M 100,114 C 86,118 79,135 81,155 C 83,172 91,186 100,192 C 109,186 117,172 119,155 C 121,135 114,118 100,114 Z",
    leg: "M 74,144 C 65.5,148 61.5,158 62.5,168.5 C 63.5,178 69.5,185 75.5,190.5 C 78.5,193.5 79.6,197.6 78.8,203.5 L 96,203.5 C 96.6,197 94.8,190 92,184 C 89.4,175 88.4,162 86.4,152.4 C 84.6,146 80,142.4 74,144 Z",
    paw: "M 68.5,207.5 C 67,201 71.5,196.2 80,195.8 C 89,195.4 97.5,198 98.4,204 C 98.8,207.8 94,208.8 86,208.8 C 78,208.8 69.8,208.8 68.5,207.5 Z",
    neck: "M 69,90 C 66,104 68,114 73,123 L 127,123 C 132,114 134,104 131,90 Z",
    head: "M 100,23 C 83,23 70,30 66,44 C 63,55 64,67 69,77 C 73,85 78,92 81,100 C 85,109 92,115 100,116 C 108,115 115,109 119,100 C 122,92 127,85 131,77 C 136,67 137,55 134,44 C 130,30 117,23 100,23 Z",
    muzzle: "M 100,60 C 92,60 86.5,65 86,73 C 85.5,83 87,93 89,101 C 91,109 95,113.5 100,113.5 C 105,113.5 109,109 111,101 C 113,93 114.5,83 114,73 C 113.5,65 108,60 100,60 Z",
    ear: "M 71,32 C 61,33 55,41 52.6,55 C 49.4,75 48.6,100 50.4,120 C 51.8,133 57,139.6 63.4,139 C 70,138.4 73.4,130 74,117 C 75,96 75,72 73.4,52 C 72.9,44 73.4,37 71,32 Z",
    nose: "M 89.5,92.5 C 89.5,87.5 94.5,85.5 100,85.5 C 105.5,85.5 110.5,87.5 110.5,92.5 C 110.5,97 106.5,99.5 103.5,100.5 C 101.5,101.2 98.5,101.2 96.5,100.5 C 93.5,99.5 89.5,97 89.5,92.5 Z",
    nostril: "M 92.8,95.2 C 93.2,93.2 95.4,92.6 97,93.8 C 97.6,95.4 96.6,97 95,97.4 C 93.9,97.5 92.8,96.7 92.8,95.2 Z",
    lip: "M 89.5,99 C 88,103 88,107 90,110 C 92,112.6 96,112.9 100,111.6 L 100,102.5 C 97,102.8 93,101.8 89.5,99 Z",
  };
  const both = (d) => d + " " + mir(d);

  // глаз: миндалевидный, внешний угол выше внутреннего
  const eyeShape = (cx, cy, s) => {
    const X = (dx) => f2(cx + dx * s);
    return `M ${X(-9)},${f2(cy + 0.6)} C ${X(-6)},${f2(cy - 5.6)} ${X(4)},${f2(cy - 6.2)} ${X(8.6)},${f2(cy + 1.4)} C ${X(5)},${f2(cy + 5.6)} ${X(-4)},${f2(cy + 6)} ${X(-9)},${f2(cy + 0.6)} Z`;
  };

  /* ---------- хвост: цепочка звеньев, контур строится по углам (его же двигает kulik-life) ---------- */
  const TAIL = { x: 133, y: 199, seg: [12, 11.5, 11, 10, 8], w: [6.2, 5.2, 4.3, 3.3, 2.2, 0.9], a0: -0.12, bend: 0.1 };
  function tailPath(angles) {
    const pts = [[TAIL.x, TAIL.y]];
    let a = 0;
    angles.forEach((da, i) => { a += da; const [x, y] = pts[i]; pts.push([x + Math.cos(a) * TAIL.seg[i], y + Math.sin(a) * TAIL.seg[i]]); });
    const L = [], R = [];
    pts.forEach(([x, y], i) => {
      const p0 = pts[Math.max(0, i - 1)], p1 = pts[Math.min(pts.length - 1, i + 1)];
      let nx = -(p1[1] - p0[1]), ny = p1[0] - p0[0]; const l = Math.hypot(nx, ny) || 1; nx /= l; ny /= l;
      const w = TAIL.w[i] / 2;
      L.push([x + nx * w, y + ny * w]); R.push([x - nx * w, y - ny * w]);
    });
    const tip = pts[pts.length - 1], pre = pts[pts.length - 2];
    const tx = tip[0] + (tip[0] - pre[0]) * 0.22, ty = tip[1] + (tip[1] - pre[1]) * 0.22;
    const smooth = (arr) => arr.map((p, i) => (i ? `${f2((arr[i - 1][0] + p[0]) / 2)},${f2((arr[i - 1][1] + p[1]) / 2)} ` : "") ).join("");
    let d = `M ${f2(L[0][0])},${f2(L[0][1])}`;
    for (let i = 1; i < L.length; i++) d += ` Q ${f2(L[i - 1][0])},${f2(L[i - 1][1])} ${f2((L[i - 1][0] + L[i][0]) / 2)},${f2((L[i - 1][1] + L[i][1]) / 2)}`;
    d += ` Q ${f2(L[L.length - 1][0])},${f2(L[L.length - 1][1])} ${f2(tx)},${f2(ty)}`;
    d += ` Q ${f2(R[R.length - 1][0])},${f2(R[R.length - 1][1])} ${f2((R[R.length - 1][0] + R[R.length - 2][0]) / 2)},${f2((R[R.length - 1][1] + R[R.length - 2][1]) / 2)}`;
    for (let i = R.length - 2; i >= 1; i--) d += ` Q ${f2(R[i][0])},${f2(R[i][1])} ${f2((R[i][0] + R[i - 1][0]) / 2)},${f2((R[i][1] + R[i - 1][1]) / 2)}`;
    d += ` L ${f2(R[0][0])},${f2(R[0][1])} Z`;
    void smooth;
    // линия «хребта» хвоста — для блика сверху
    let spine = `M ${f2(L[0][0] * 0.7 + pts[0][0] * 0.3)},${f2(L[0][1] * 0.7 + pts[0][1] * 0.3)}`;
    for (let i = 1; i < pts.length; i++) spine += ` L ${f2(L[i][0] * 0.65 + pts[i][0] * 0.35)},${f2(L[i][1] * 0.65 + pts[i][1] * 0.35)}`;
    return { d, spine };
  }
  const tailRest = () => TAIL.seg.map((_, i) => (i ? TAIL.bend : TAIL.a0));

  /* ---------- общие определения градиентов ---------- */
  function defs(I, pal) {
    const g = (id, stops, attrs) => `<${attrs.r ? "radialGradient" : "linearGradient"} id="${I}-${id}" ${Object.entries(attrs).map(([k, v]) => `${k}="${v}"`).join(" ")}>${stops.map(([o, c, a = 1]) => `<stop offset="${o}" stop-color="${c}" stop-opacity="${a}"/>`).join("")}</${attrs.r ? "radialGradient" : "linearGradient"}>`;
    return `<defs>
      ${g("torso", [[0, pal.dark], [0.18, pal.deep], [0.42, pal.mid], [0.58, pal.mid], [0.82, pal.deep], [1, pal.dark]], { x1: 0, y1: 0, x2: 1, y2: 0 })}
      ${g("chest", [[0, pal.chest], [0.55, pal.light], [1, pal.mid, 0]], { cx: ".5", cy: ".42", r: ".62" })}
      ${g("haunch", [[0, pal.light], [0.45, pal.mid], [1, pal.dark]], { cx: ".42", cy: ".3", r: ".8" })}
      ${g("leg", [[0, pal.deep], [0.3, pal.mid], [0.6, pal.light], [1, pal.deep]], { x1: 0, y1: 0, x2: 1, y2: 0 })}
      ${g("paw", [[0, pal.light], [0.6, pal.mid], [1, pal.deep]], { cx: ".45", cy: ".25", r: ".9" })}
      ${g("neck", [[0, pal.dark], [0.25, pal.deep], [0.5, pal.mid], [0.75, pal.deep], [1, pal.dark]], { x1: 0, y1: 0, x2: 1, y2: 0 })}
      ${g("head", [[0, pal.light], [0.45, pal.mid], [0.85, pal.deep], [1, pal.dark]], { cx: ".44", cy: ".28", r: ".78" })}
      ${g("muzzle", [[0, pal.muzzle], [0.7, pal.mid, 0.6], [1, pal.mid, 0]], { cx: ".5", cy: ".55", r: ".6" })}
      ${g("earL", [[0, pal.ear[0]], [0.55, pal.ear[1]], [1, pal.ear[2]]], { x1: 0, y1: ".2", x2: 1, y2: ".4" })}
      ${g("earR", [[0, pal.ear[2]], [0.45, pal.ear[1]], [1, pal.ear[0]]], { x1: 0, y1: ".4", x2: 1, y2: ".2" })}
      ${g("earV", [[0, "#000", 0], [0.75, "#000", 0], [1, "#000", 0.35]], { x1: 0, y1: 0, x2: 0, y2: 1 })}
      ${g("tail", [[0, pal.light], [0.5, pal.mid], [1, pal.dark]], { x1: 0, y1: 0, x2: 0, y2: 1 })}
      ${g("nose", [[0, "#4a3d3a"], [0.45, "#1d1513"], [1, "#0a0605"]], { cx: ".4", cy: ".3", r: ".8" })}
      ${g("iris", [[0, "#7A4421"], [0.5, "#4A230D"], [0.85, "#2A1205"], [1, "#120703"]], { cx: ".45", cy: ".42", r: ".55" })}
      ${g("ball", [[0, "#2a160c"], [1, "#0b0503"]], { cx: ".5", cy: ".4", r: ".6" })}
      ${g("hl", [[0, "#fff", 0.55], [1, "#fff", 0]], { cx: ".5", cy: ".5", r: ".5" })}
      ${g("dk", [[0, "#000", 0.45], [1, "#000", 0]], { cx: ".5", cy: ".5", r: ".5" })}
      ${g("rimL", [[0, pal.rim, 0.85], [0.35, pal.rim, 0], [1, pal.rim, 0]], { x1: 0, y1: 0, x2: 1, y2: 0 })}
      ${g("rimR", [[0, pal.rim, 0], [0.65, pal.rim, 0], [1, pal.rim, 0.75]], { x1: 0, y1: 0, x2: 1, y2: 0 })}
      ${g("rimBoth", [[0, pal.rim, 0.12], [0.25, pal.rim, 0], [0.62, pal.rim, 0], [1, pal.rim, 0.85]], { x1: 0, y1: 0, x2: 1, y2: 0 })}
      ${g("rimTop", [[0, pal.rim, 0.8], [0.35, pal.rim, 0], [1, pal.rim, 0]], { x1: 0, y1: 0, x2: 0, y2: 1 })}
      ${g("toe", [[0, pal.light], [0.7, pal.mid], [1, pal.deep]], { cx: ".45", cy: ".3", r: ".75" })}
      ${g("floor", [[0, "#2a1408", 0.42], [0.55, "#2a1408", 0.16], [1, "#2a1408", 0]], { cx: ".5", cy: ".5", r: ".5" })}
      ${g("mouth", [[0, "#7a2a2e"], [1, "#2a0b0d"]], { cx: ".5", cy: ".3", r: ".8" })}
      ${g("tongue", [[0, "#F79AAA"], [0.6, "#E56F87"], [1, "#B9465F"]], { cx: ".5", cy: ".3", r: ".8" })}
      ${g("collar", [[0, "#1d8a5c"], [0.45, "#2FB67C"], [0.55, "#36c487"], [1, "#16704a"]], { x1: 0, y1: 0, x2: 0, y2: 1 })}
      <clipPath id="${I}-cTorso"><path d="${S.torso}"/></clipPath>
      <clipPath id="${I}-cHaunch"><path d="${both(S.haunch)}"/></clipPath>
      <clipPath id="${I}-cLeg"><path d="${both(S.leg)}"/></clipPath>
      <clipPath id="${I}-cHead"><path d="${S.head}"/></clipPath>
      <clipPath id="${I}-cNeck"><path d="${S.neck}"/></clipPath>
      <clipPath id="${I}-cEarL"><path d="${S.ear}"/></clipPath>
      <clipPath id="${I}-cEarR"><path d="${mir(S.ear)}"/></clipPath>
      <clipPath id="${I}-cNose"><path d="${S.nose}"/></clipPath>
      <clipPath id="${I}-cEyeL"><path d="${eyeShape(84, 59, 1)}"/></clipPath>
      <clipPath id="${I}-cEyeR"><path d="${eyeShape(116, 59, -1)}"/></clipPath>
    </defs>`;
  }

  /* ---------- направления шерсти ---------- */
  const DOWN = Math.PI / 2;
  const dirBody = (x, y) => DOWN + (x - 100) * 0.006 + (y < 130 ? (x - 100) * 0.012 : 0);
  const dirChest = (x, y) => DOWN - (x - 100) * 0.018;                  // сходится к грудине
  const dirLeg = (x) => DOWN + (x < 100 ? -0.08 : 0.08);
  const dirHaunch = (x, y) => DOWN + (x < 100 ? 0.5 : -0.5) * (y < 175 ? 1 : 0.3);
  const dirHead = (x, y) => {                                            // от носа вверх и в стороны
    const a = Math.atan2(y - 94, x - 100);
    return y > 84 ? a * 0.4 + (DOWN + (x - 100) * 0.03) * 0.6 : a;
  };
  const dirEar = (x) => DOWN + (x < 100 ? 0.12 : -0.12);

  /* ---------- глаза ---------- */
  function eye(I, cx, cy, s, side) {
    const shape = eyeShape(cx, cy, s);
    return `
      <ellipse cx="${cx}" cy="${cy + 0.5}" rx="13" ry="10.5" fill="url(#${I}-dk)" opacity=".55"/>
      <path d="${shape}" fill="#1a0c07" stroke="#120806" stroke-width="1.6" stroke-linejoin="round"/>
      <g clip-path="url(#${I}-cEye${side})">
        <path d="${shape}" fill="url(#${I}-ball)"/>
        <g data-k="pupil-${side.toLowerCase()}">
          <circle cx="${cx}" cy="${cy - 0.2}" r="5.3" fill="url(#${I}-iris)"/>
          <circle cx="${cx}" cy="${cy - 0.2}" r="5.3" fill="none" stroke="#0a0402" stroke-width=".7" opacity=".8"/>
          <circle cx="${cx}" cy="${cy - 0.2}" r="2.6" fill="#030100"/>
          ${[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map((k) => { const a = (k / 12) * Math.PI * 2; return `<path d="M ${f2(cx + Math.cos(a) * 2.9)},${f2(cy - 0.2 + Math.sin(a) * 2.9)} L ${f2(cx + Math.cos(a) * 4.8)},${f2(cy - 0.2 + Math.sin(a) * 4.8)}" stroke="#9a5a2c" stroke-opacity=".28" stroke-width=".35"/>`; }).join("")}
        </g>
        <path d="M ${cx - 8 * s},${cy - 1.5} C ${cx - 4 * s},${cy - 5.5} ${cx + 4 * s},${cy - 5.8} ${cx + 8 * s},${cy}" stroke="#000" stroke-opacity=".45" stroke-width="2.4" fill="none"/>
        <path d="M ${cx - 7 * s},${cy + 2.6} C ${cx - 3 * s},${cy + 5.2} ${cx + 3 * s},${cy + 5.2} ${cx + 7 * s},${cy + 2.8}" stroke="#fff" stroke-opacity=".22" stroke-width=".6" fill="none"/>
        <ellipse cx="${cx - 2.3 * s}" cy="${cy - 2.6}" rx="1.9" ry="1.4" fill="#fff" opacity=".92"/>
        <ellipse cx="${cx + 2.6 * s}" cy="${cy + 2.2}" rx=".75" ry=".5" fill="#fff" opacity=".55"/>
        <path d="M ${cx - 5 * s},${cy + 3.4} Q ${cx},${cy + 4.6} ${cx + 4.5 * s},${cy + 3.6}" stroke="#fff" stroke-opacity=".18" stroke-width=".8" fill="none"/>
        <g data-k="lid-${side.toLowerCase()}" style="transform: scale(1, 0); transform-origin: ${cx}px ${cy - 6.5}px">
          <rect x="${cx - 11}" y="${cy - 7}" width="22" height="14" fill="url(#${I}-head)"/>
          <path d="M ${cx - 10},${cy + 6.6} L ${cx + 10},${cy + 6.6}" stroke="#1a0c07" stroke-width="2"/>
        </g>
      </g>
      <path d="M ${cx - 9.4 * s},${cy + 0.4} C ${cx - 6 * s},${cy - 6.4} ${cx + 4 * s},${cy - 7} ${cx + 9 * s},${cy + 1}" stroke="${"#2a140a"}" stroke-opacity=".55" stroke-width="1.1" fill="none"/>`;
  }
  const closedEye = (cx, cy, s, pal) => `
      <path d="${eyeShape(cx, cy, s)}" fill="${pal.deep}" opacity=".9"/>
      <path d="M ${cx - 9 * s},${cy + 0.8} C ${cx - 4 * s},${cy + 4.2} ${cx + 4 * s},${cy + 4.4} ${cx + 8.6 * s},${cy + 1.6}" stroke="#140906" stroke-width="1.9" stroke-linecap="round" fill="none"/>
      <path d="M ${cx - 7 * s},${cy - 2.4} C ${cx - 2 * s},${cy - 4.8} ${cx + 4 * s},${cy - 4.4} ${cx + 7 * s},${cy - 1.6}" stroke="#000" stroke-opacity=".25" stroke-width="1" fill="none"/>
      ${[-5, -2, 1, 4].map((k) => `<path d="M ${cx + k * s},${cy + 3.2} l ${f2(-0.4 * s)},1.6" stroke="#140906" stroke-width=".6" stroke-linecap="round"/>`).join("")}`;

  // вибриссы: усы на морде и над глазами
  function whiskers() {
    const r = rng(7);
    let d = "";
    for (const s of [1, -1]) {
      for (let i = 0; i < 5; i++) {
        const x0 = 100 - s * (9 + (i % 3) * 1.3), y0 = 96 + i * 1.7;
        const len = 13 + r() * 7;
        const x1 = x0 - s * len, y1 = y0 + (i - 1.5) * 2 + r() * 1.5;
        d += `M ${f2(x0)},${f2(y0)} Q ${f2((x0 + x1) / 2)},${f2(Math.min(y0, y1) - 1.8 - r() * 1.5)} ${f2(x1)},${f2(y1)} `;
      }
      // над глазами
      for (let i = 0; i < 3; i++) {
        const x0 = 100 - s * (19 + i * 3), y0 = 49 - i * 0.6;
        d += `M ${x0},${y0} Q ${f2(x0 - s * 4)},${f2(y0 - 9)} ${f2(x0 - s * (10 + i * 2))},${f2(y0 - 15 - i * 2)} `;
      }
      // на щеке
      d += `M ${100 - s * 24},${82} Q ${100 - s * 30},${78} ${100 - s * 36},${80} `;
    }
    return d;
  }
  const whiskerDots = () => [1, -1].map((s) => [0, 1, 2, 3, 4, 5].map((i) => `<circle cx="${f2(100 - s * (8 + (i % 3) * 1.6))}" cy="${f2(95 + i * 1.7)}" r=".42" fill="#4a2410" opacity=".55"/>`).join("")).join("");

  /* ---------- голова (общая для сидящей таксы и «головы в будке») ---------- */
  function headArt(I, pal, P, simple = false) {
    const furHeadDark = fur("hd", [62, 22, 138, 116], 1400, 1.6, dirHead, 11);
    const furHeadLight = fur("hl", [62, 22, 138, 116], 900, 1.4, dirHead, 12);
    const furEarDark = fur("ed", [46, 30, 78, 142], 520, 2.4, dirEar, 13);
    const furEarLight = fur("el", [46, 30, 78, 142], 300, 2.2, dirEar, 14);
    const furEarDarkR = fur("edr", [122, 30, 154, 142], 520, 2.4, dirEar, 15);
    const furEarLightR = fur("elr", [122, 30, 154, 142], 300, 2.2, dirEar, 16);
    const noseDots = (() => { const r = rng(21); let s = ""; for (let i = 0; i < 90; i++) s += `<circle cx="${f2(89 + r() * 22)}" cy="${f2(85 + r() * 16)}" r="${f2(0.25 + r() * 0.25)}"/>`; return s; })();
    const ear = (side) => {
      const L = side === "l";
      const d = L ? S.ear : mir(S.ear);
      const m = (p) => (L ? p : mir(p));
      return `
      <g class="ear-${side}"><g data-k="ear-${side}">
        <path d="${d}" fill="url(#${I}-ear${L ? "L" : "R"})"/>
        <path d="${d}" fill="url(#${I}-earV)"/>
        ${furLayers(I, L ? "cEarL" : "cEarR", L ? furEarDark : furEarDarkR, L ? furEarLight : furEarLightR, pal, 1.1)}
        ${edgeShade(I, L ? "cEarL" : "cEarR", m("M 73.4,52 C 75,72 75,96 74,117 C 73.4,130 70,138.4 63.4,139"), 6, 0.5)}
        <path d="${m("M 70,37 C 64,41 59.5,48 57,57")}" stroke="#000" stroke-opacity=".22" stroke-width="1.6" fill="none" stroke-linecap="round"/>
        <path d="${m("M 71.2,41 C 66.4,45 62.6,52 60.8,60")}" stroke="${pal.rim}" stroke-opacity=".12" stroke-width="1.4" fill="none" stroke-linecap="round"/>
        ${rim(I, L ? "cEarL" : "cEarR", d, "rimBoth", 3, 0.7)}
      </g></g>`;
    };
    return `
      ${ear("l")}${ear("r")}
      <path d="${S.head}" fill="url(#${I}-head)"/>
      <ellipse cx="92" cy="36" rx="20" ry="11" fill="url(#${I}-hl)" opacity=".55"/>
      <ellipse cx="70" cy="56" rx="9" ry="15" fill="url(#${I}-dk)" opacity=".55"/><ellipse cx="130" cy="56" rx="9" ry="15" fill="url(#${I}-dk)" opacity=".55"/>
      <ellipse cx="77" cy="86" rx="10" ry="14" fill="url(#${I}-dk)" opacity=".45"/><ellipse cx="123" cy="86" rx="10" ry="14" fill="url(#${I}-dk)" opacity=".45"/>
      <path d="${S.muzzle}" fill="url(#${I}-muzzle)"/>
      ${pal.tan ? `<path d="${S.muzzle}" fill="${pal.tan}" opacity=".85"/>` : ""}
      <path d="M 100,58 C 97,64 96.4,76 97,86 C 98,88 102,88 103,86 C 103.6,76 103,64 100,58 Z" fill="#fff" opacity=".13"/>
      <path d="M 100,36 C 99.4,45 99.4,53 100,60" stroke="#000" stroke-opacity=".2" stroke-width="1.6" fill="none" stroke-linecap="round"/>
      ${pal.brow ? `<ellipse cx="82" cy="47.5" rx="5" ry="3.2" fill="${pal.brow}"/><ellipse cx="118" cy="47.5" rx="5" ry="3.2" fill="${pal.brow}"/>` : ""}
      ${furLayers(I, "cHead", furHeadDark, furHeadLight, pal)}
      ${both("M 75,50 C 79,46.4 87,45.8 93,49.4")
        .split(" M ").map((p, i) => `<path d="${i ? "M " + p : p}" stroke="${pal.rim}" stroke-opacity=".3" stroke-width="2" fill="none" stroke-linecap="round"/>`).join("")}
      ${both("M 77,67 C 81,69.4 88,69.4 92,66.8").split(" M ").map((p, i) => `<path d="${i ? "M " + p : p}" stroke="#000" stroke-opacity=".08" stroke-width="2.4" fill="none" stroke-linecap="round"/>`).join("")}
      ${rim(I, "cHead", S.head, "rimBoth", 3.2, 0.75)}
      ${rim(I, "cHead", S.head, "rimTop", 2.6, 0.5)}
      ${simple ? "" : `<g class="eyes-open">${eye(I, 84, 59, 1, "L")}${eye(I, 116, 59, -1, "R")}</g>`}
      <g class="eyes-happy">${closedEye(84, 59, 1, pal)}${closedEye(116, 59, -1, pal)}</g>
      <g class="brows" stroke-linecap="round" fill="none">
        <path d="M 76,50 C 80,46.5 85,44.6 91,43.6" stroke="#2a1006" stroke-opacity=".55" stroke-width="1.8"/>
        <path d="M 124,50 C 120,46.5 115,44.6 109,43.6" stroke="#2a1006" stroke-opacity=".55" stroke-width="1.8"/>
        <path d="M 89,46.5 C 92,44 95,43 97.5,44" stroke="#000" stroke-opacity=".25" stroke-width="1"/><path d="M 111,46.5 C 108,44 105,43 102.5,44" stroke="#000" stroke-opacity=".25" stroke-width="1"/>
      </g>
      <path d="${both(S.lip)}" fill="${pal.tan || pal.muzzle}" opacity=".9"/>
      <path d="${both(S.lip)}" fill="url(#${I}-dk)" opacity=".18"/>
      <path d="M 92.5,111 C 94,116 106,116 107.5,111 C 104,112.6 96,112.6 92.5,111 Z" fill="${pal.deep}" opacity=".8"/>
      ${whiskerDots()}
      ${simple ? "" : `<path class="mouth-open" d="M 89,104.5 C 94,103 106,103 111,104.5 C 110,116 106,123.5 100,124.5 C 94,123.5 90,116 89,104.5 Z" fill="url(#${I}-mouth)" stroke="#1a0807" stroke-width=".8"/>
      <path class="tongue" d="M 94,109.5 C 94,118 96.4,126.5 100,128.5 C 103.6,126.5 106,118 106,109.5 C 104,108 96,108 94,109.5 Z" fill="url(#${I}-tongue)"/>`}
      <g data-k="nose">
        <path d="${S.nose}" fill="url(#${I}-nose)"/>
        <g clip-path="url(#${I}-cNose)" fill="#fff" opacity=".09">${noseDots}</g>
        <path d="${S.nostril} ${mir(S.nostril)}" fill="#020101"/>
        <path d="M 100,96.4 L 100,101" stroke="#000" stroke-width=".9"/>
        <ellipse cx="96.4" cy="88.6" rx="3.8" ry="1.5" fill="#fff" opacity=".55" transform="rotate(-8 96.4 88.6)"/>
        <ellipse cx="104.4" cy="88.2" rx="1.4" ry=".6" fill="#fff" opacity=".35"/>
        <path d="M 93,98.6 C 96,100.6 104,100.6 107,98.6" stroke="#fff" stroke-opacity=".12" stroke-width=".6" fill="none"/>
      </g>
      <g class="mouth-smile" stroke="#1a0d09" stroke-width="1.2" stroke-linecap="round" fill="none">
        <path d="M 100,101 L 100,104.4"/><path d="M 100,104.4 C 97,107.4 92.4,108.4 87.6,106.4"/><path d="M 100,104.4 C 103,107.4 107.6,108.4 112.4,106.4"/>
      </g>
      <g class="mouth-sad" stroke="#1a0d09" stroke-width="1.2" stroke-linecap="round" fill="none">
        <path d="M 100,101 L 100,104.4"/><path d="M 100,104.4 C 96,105.8 91,108 88,111"/><path d="M 100,104.4 C 104,105.8 109,108 112,111"/>
      </g>
      <path d="${whiskers()}" stroke="#2a1810" stroke-opacity=".45" stroke-width=".3" fill="none" stroke-linecap="round"/>
      <path d="${whiskers()}" stroke="#fff" stroke-opacity=".12" stroke-width=".18" fill="none" transform="translate(.3 -.3)"/>
      <ellipse class="blush" cx="77" cy="80" rx="6" ry="3.5" fill="#E2735C" opacity="0"/>
      <ellipse class="blush" cx="123" cy="80" rx="6" ry="3.5" fill="#E2735C" opacity="0"/>`;
  }

  /* ---------- миска (та же логика .kib/.crumb, только объёмнее) ---------- */
  const bowlBack = () => `
    <g class="bowl bowl-back">
      <ellipse cx="100" cy="190" rx="33" ry="7" fill="#7a2240"/>
      <ellipse cx="100" cy="190.6" rx="29.5" ry="5.2" fill="#3e1c0e"/>
      ${[[82, 190, "#8B5A36", 0.9], [90, 187.5, "#A56C42", 1.1], [99, 186, "#7B4A2B", 1.3], [108, 187.5, "#9A6038", 1.5], [117, 190, "#8B5A36", 1.7], [95, 190.5, "#B27748", 1.95], [106, 190.5, "#7B4A2B", 2.15]]
        .map(([x, y, c, d]) => `<circle class="kib" style="--d:${d}s" cx="${x}" cy="${y}" r="4.2" fill="${c}"/><circle class="kib" style="--d:${d}s" cx="${x - 1.2}" cy="${y - 1.3}" r="1.3" fill="#fff" opacity=".18"/>`).join("")}
    </g>`;
  const bowlFront = () => `
    <g class="bowl bowl-front">
      <ellipse cx="100" cy="213.5" rx="34" ry="3.4" fill="rgba(0,0,0,.2)"/>
      <path d="M 67,190 Q 100,200 133,190 L 125,211 Q 124,213 121,213 H 79 Q 76,213 75,211 Z" fill="#C83A68"/>
      <path d="M 67,190 Q 100,200 133,190 L 125,211 Q 124,213 121,213 H 79 Q 76,213 75,211 Z" fill="url(#bowlshade)"/>
      <path d="M 72,200 Q 100,207 128,200" stroke="#fff" stroke-opacity=".28" stroke-width="2.2" fill="none" stroke-linecap="round"/>
      <path d="M 68,190.6 Q 100,199.4 132,190.6" stroke="#FF9DBB" stroke-width="1.6" fill="none" stroke-linecap="round"/>
      ${[[88, 182, -10, 0.95], [112, 182, 12, 1.2], [96, 180, -6, 1.5], [106, 181, 8, 1.8], [118, 184, 14, 2.05]]
        .map(([x, y, dx, d]) => `<circle class="crumb" style="--d:${d}s;--x:${dx}px" cx="${x}" cy="${y}" r="1.7" fill="#A56C42"/>`).join("")}
    </g>`;

  /* ---------- сидящая такса, вид спереди ---------- */
  // лапа: основание + четыре пальца-подушечки + изогнутые когти
  function pawArt(I, cx, y, w, s, pal) {
    const toes = [-1.5, -0.5, 0.5, 1.5].map((k) => {
      const x = cx + k * w * 0.235 + s * w * 0.04, ty = y - 1.6 + Math.abs(k) * 0.55, rx = w * 0.135, ry = w * 0.12;
      const clawX = x + k * 0.5 + s * 0.6;
      return `<ellipse cx="${f2(x)}" cy="${f2(ty)}" rx="${f2(rx)}" ry="${f2(ry)}" fill="url(#${I}-toe)"/>
        <ellipse cx="${f2(x - 0.5)}" cy="${f2(ty - ry * 0.45)}" rx="${f2(rx * 0.5)}" ry="${f2(ry * 0.3)}" fill="#fff" opacity=".1"/>
        <path d="M ${f2(x - rx * 0.8)},${f2(ty - ry * 0.2)} C ${f2(x - rx * 0.3)},${f2(ty + ry * 0.9)} ${f2(x + rx * 0.3)},${f2(ty + ry * 0.9)} ${f2(x + rx * 0.8)},${f2(ty - ry * 0.2)}" stroke="#2a1006" stroke-opacity=".18" stroke-width=".5" fill="none"/>
        <path d="M ${f2(clawX - 0.75)},${f2(ty + ry * 0.7)} C ${f2(clawX - 0.8)},${f2(ty + ry + 1)} ${f2(clawX + 0.2)},${f2(ty + ry + 1.7)} ${f2(clawX + 0.6)},${f2(ty + ry + 1.45)} C ${f2(clawX + 0.9)},${f2(ty + ry + 0.8)} ${f2(clawX + 0.75)},${f2(ty + ry * 0.7)} ${f2(clawX + 0.5)},${f2(ty + ry * 0.55)} Z" fill="#1d1411"/>`;
    }).join("");
    return `<ellipse cx="${f2(cx)}" cy="${f2(y - 3)}" rx="${f2(w * 0.5)}" ry="${f2(w * 0.24)}" fill="url(#${I}-paw)"/>
      <path d="M ${f2(cx - w * 0.47)},${f2(y - 1)} C ${f2(cx - w * 0.3)},${f2(y + 1.8)} ${f2(cx + w * 0.3)},${f2(y + 1.8)} ${f2(cx + w * 0.47)},${f2(y - 1)}" stroke="#000" stroke-opacity=".22" stroke-width="1.6" fill="none"/>
      ${toes}`;
  }
  function svg(P = {}) {
    const pal = palOf(P), I = "kr" + ++seq;
    const furTorsoD = fur("td", [58, 104, 142, 196], 1500, 1.8, dirBody, 1), furTorsoL = fur("tl", [58, 104, 142, 196], 900, 1.6, dirBody, 2);
    const furChestD = fur("cd", [80, 114, 120, 192], 420, 1.7, dirChest, 3), furChestL = fur("cl", [80, 114, 120, 192], 520, 1.5, dirChest, 4);
    const furLegD = fur("ld", [58, 140, 142, 206], 900, 1.6, dirLeg, 5), furLegL = fur("ll", [58, 140, 142, 206], 600, 1.5, dirLeg, 6);
    const furHaD = fur("hd2", [36, 146, 164, 208], 900, 1.9, dirHaunch, 8), furHaL = fur("hl2", [36, 146, 164, 208], 520, 1.7, dirHaunch, 9);
    const furNeckD = fur("nd", [66, 88, 134, 124], 520, 1.7, dirBody, 10), furNeckL = fur("nl", [66, 88, 134, 124], 300, 1.6, dirBody, 17);
    const t = tailPath(tailRest());
    return `
  <svg class="dog tax real${P.letter ? " has-letter" : ""}" viewBox="0 0 200 220" aria-label="такса">
    ${defs(I, pal)}
    <linearGradient id="bowlshade" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#000" stop-opacity=".35"/><stop offset=".35" stop-color="#000" stop-opacity="0"/><stop offset=".7" stop-color="#fff" stop-opacity=".1"/><stop offset="1" stop-color="#000" stop-opacity=".3"/></linearGradient>
    <ellipse class="dog-shadow" cx="100" cy="208" rx="78" ry="10" fill="url(#${I}-floor)"/>
    <ellipse cx="100" cy="207.5" rx="48" ry="4.2" fill="url(#${I}-floor)" opacity=".95"/>

    <g class="tail"><g data-k="tail">
      <path data-k="tail-shape" d="${t.d}" fill="url(#${I}-tail)"/>
      <path data-k="tail-spine" d="${t.spine}" stroke="${pal.rim}" stroke-opacity=".3" stroke-width="1.2" fill="none" stroke-linecap="round"/>
    </g></g>

    <g class="body"><g data-k="chest">
      <!-- задние лапы, на которых сидит -->
      <path d="${both(S.haunch)}" fill="url(#${I}-haunch)"/>
      <ellipse cx="58" cy="174" rx="10" ry="13" fill="url(#${I}-hl)" opacity=".3"/><ellipse cx="142" cy="174" rx="10" ry="13" fill="url(#${I}-hl)" opacity=".22"/>
      ${edgeShade(I, "cHaunch", both("M 80,160 C 86,174 86,194 82,206"), 6, 0.45)}
      ${furLayers(I, "cHaunch", furHaD, furHaL, pal)}
      ${rim(I, "cHaunch", both(S.haunch), "rimBoth", 3.5, 0.9)}
      ${pawArt(I, 54, 206.4, 22, -1, pal)}${pawArt(I, 146, 206.4, 22, 1, pal)}

      <!-- туловище и грудь -->
      <path d="${S.torso}" fill="url(#${I}-torso)"/>
      <path d="${S.chest}" fill="url(#${I}-chest)"/>
      <ellipse cx="100" cy="134" rx="9" ry="12" fill="url(#${I}-hl)" opacity=".45"/>
      <ellipse cx="100" cy="188" rx="17" ry="10" fill="url(#${I}-dk)" opacity=".6"/>
      <ellipse cx="72" cy="140" rx="9" ry="20" fill="url(#${I}-dk)" opacity=".35"/><ellipse cx="128" cy="140" rx="9" ry="20" fill="url(#${I}-dk)" opacity=".35"/>
      ${furLayers(I, "cTorso", furTorsoD, furTorsoL, pal)}
      ${furLayers(I, "cTorso", furChestD, furChestL, pal, 0.9)}
      ${rim(I, "cTorso", S.torso, "rimBoth", 3.5, 0.85)}

      <!-- передние лапы: локти, «кривые» предплечья, складки на запястье -->
      <ellipse cx="88" cy="168" rx="5" ry="22" fill="url(#${I}-dk)" opacity=".45"/><ellipse cx="112" cy="168" rx="5" ry="22" fill="url(#${I}-dk)" opacity=".45"/>
      <path d="${both(S.leg)}" fill="url(#${I}-leg)"/>
      <ellipse cx="67" cy="166" rx="5" ry="8" fill="url(#${I}-hl)" opacity=".5"/><ellipse cx="133" cy="166" rx="5" ry="8" fill="url(#${I}-hl)" opacity=".42"/>
      ${edgeShade(I, "cLeg", both("M 86.4,152.4 C 88.4,162 89.4,175 92,184 C 94.8,190 96.6,197 96,203.5"), 4, 0.4)}
      ${furLayers(I, "cLeg", furLegD, furLegL, pal)}
      <g clip-path="url(#${I}-cLeg)" fill="none" stroke-linecap="round">
        <path d="${both("M 76,187.8 C 81,190 87,190 92.4,188 M 77.6,192 C 82.4,193.8 88,193.8 93.4,192.2")}" stroke="#2a1006" stroke-opacity=".22" stroke-width=".9"/>
        <path d="${both("M 76.4,189.4 C 81.4,191.4 87,191.4 92.4,189.6")}" stroke="${pal.rim}" stroke-opacity=".16" stroke-width=".7"/>
      </g>
      ${rim(I, "cLeg", both(S.leg), "rimBoth", 3, 0.8)}
      ${pawArt(I, 86.5, 207.6, 24, -1, pal)}${pawArt(I, 113.5, 207.6, 24, 1, pal)}

      <!-- шея: складки кожи под подбородком, ошейник -->
      <path d="${S.neck}" fill="url(#${I}-neck)"/>
      ${furLayers(I, "cNeck", furNeckD, furNeckL, pal)}
      <ellipse cx="100" cy="117" rx="25" ry="9" fill="url(#${I}-dk)" opacity=".65"/>
      <g fill="none" stroke-linecap="round">
        <path d="M 86,116.4 C 93,119.8 107,119.8 114,116.4" stroke="#2a1006" stroke-opacity=".22" stroke-width="1.4"/>
        <path d="M 86.6,117.8 C 93.4,121 106.6,121 113.4,117.8" stroke="${pal.rim}" stroke-opacity=".14" stroke-width=".9"/>
        <path d="M 84.6,121 C 92.6,124.6 107.4,124.6 115.4,121" stroke="#2a1006" stroke-opacity=".18" stroke-width="1.2"/>
      </g>
      ${rim(I, "cNeck", S.neck, "rimBoth", 3, 0.6)}
      ${P.neck === "sweater" && typeof SWEATER !== "undefined" ? SWEATER : ""}
      <path d="M 75,120 Q 100,138 125,120" stroke="url(#${I}-collar)" stroke-width="8" stroke-linecap="round" fill="none"/>
      <path d="M 75.6,117.4 Q 100,135.4 124.4,117.4" stroke="#8FE6BF" stroke-opacity=".5" stroke-width="1" stroke-linecap="round" fill="none"/>
      <path d="M 76,120.4 Q 100,138.4 124,120.4" stroke="#0e4a31" stroke-opacity=".6" stroke-width=".45" stroke-dasharray="1.6 1.2" fill="none"/>
      <path d="M 76,123.6 Q 100,141.8 124,123.6" stroke="#000" stroke-opacity=".22" stroke-width="1.4" fill="none"/>
      <g class="tag">
        <circle cx="100" cy="129.6" r="2.2" fill="none" stroke="#b9b2a6" stroke-width="1.1"/>
        <circle cx="100" cy="135.5" r="5.8" fill="#E8B83E" stroke="#a87914" stroke-width="1.1"/>
        <circle cx="100" cy="135.5" r="4.2" fill="none" stroke="#fff3c2" stroke-opacity=".45" stroke-width=".6"/>
        <ellipse cx="98" cy="133.4" rx="1.8" ry="1.1" fill="#fff" opacity=".7"/>
      </g>
      ${typeof neckWear === "function" ? neckWear(P.neck) : ""}
    </g></g>

    ${bowlBack()}
    <g class="head"><g data-k="head">
      ${headArt(I, pal, P)}
      ${P.letter && typeof LETTER_SVG === "function" ? LETTER_SVG(I) : ""}
      ${typeof headWear === "function" ? headWear(P.head) : ""}
    </g></g>
    ${bowlFront()}
  </svg>`;
  }

  /* ---------- спит, свернувшись калачиком (вид сбоку чуть сверху, мордой к нам) ---------- */
  function sleepSvg(P = {}) {
    const pal = palOf(P), I = "ks" + ++seq;
    const body = "M 50,94 C 44,64 76,40 122,38 C 170,36 214,48 227,76 C 235,96 223,112 198,114 L 78,114 C 60,114 52,105 50,94 Z";
    const thigh = "M 170,62 C 198,56 222,68 224,90 C 225,106 210,114.5 190,114 C 169,113 156,101 157,86 C 158,73 162,64 170,62 Z";
    const hindPaw = "M 152,108.4 C 162,106.6 176,107 184,109.4 C 189,111 188.4,116.6 183,117.2 C 172,118.2 160,118 153,117 C 147.6,116.2 147.4,109.4 152,108.4 Z";
    const tail = "M 221,98 C 226,113 212,121.6 184,122.4 C 160,123 140,121.6 126,119.4 C 121.6,118.6 122,114.2 126.6,114.6 C 142,116 162,116.8 184,116.2 C 204,115.6 214,109 214.8,98.6 Z";
    const paws = "M 74,106.6 C 90,105 112,105.2 130,107.6 C 137,108.6 137.4,115.4 130.4,116.4 C 112,118 90,117.8 76,116.8 C 69,116.2 67.4,107.4 74,106.6 Z";
    const head = "M 58,78 C 66,62 90,58 106,66 C 116,71 124,80 134,88 C 142,94 145,101 139,105.6 C 132,110 116,110.4 100,110.2 C 82,110 64,107 57,98 C 53,92 54,84 58,78 Z";
    const muzzle = "M 100,80 C 112,80 126,86 136,93 C 142.4,97.4 141,105.4 134.6,107.6 C 124,110 110,110 100,108.6 C 93,104 92,84 100,80 Z";
    const ear = "M 68,64 C 76,60 84,64 86,74 C 88.4,86 86,100 80,110 C 75,117 64,116.6 61,108 C 58,98 59,80 62,72 C 63.4,68 65,65.6 68,64 Z";
    const g = (id, stops, attrs) => `<${attrs.r ? "radialGradient" : "linearGradient"} id="${I}-${id}" ${Object.entries(attrs).map(([k, v]) => `${k}="${v}"`).join(" ")}>${stops.map(([o, c, a = 1]) => `<stop offset="${o}" stop-color="${c}" stop-opacity="${a}"/>`).join("")}</${attrs.r ? "radialGradient" : "linearGradient"}>`;
    const fd = fur("sd", [44, 34, 236, 116], 1700, 1.8, (x, y) => Math.atan2(y - 118, x - 136) + Math.PI * 0.5 + (x < 136 ? 0.25 : -0.25), 31);
    const fl = fur("sl", [44, 34, 236, 116], 1000, 1.6, (x, y) => Math.atan2(y - 118, x - 136) + Math.PI * 0.5, 32);
    const fh = fur("sh", [52, 58, 146, 112], 700, 1.5, (x, y) => Math.atan2(y - 100, x - 140), 33);
    const fe = fur("se", [56, 58, 90, 118], 260, 2.2, () => Math.PI / 2 + 0.15, 34);
    const rimC = (clip, d, w = 3, op = 1) => `<g clip-path="url(#${I}-${clip})" fill="none"><path d="${d}" stroke="url(#${I}-rim)" stroke-width="${w * 2.2}" stroke-opacity="${0.22 * op}"/><path d="${d}" stroke="url(#${I}-rim)" stroke-width="${w}" stroke-opacity="${0.32 * op}"/></g>`;
    const claws = (pts) => pts.map(([x, y]) => `<path d="M ${x},${y} c .4,.9 1.1,1.3 1.8,1.1 c -.1,-.6 -.5,-1.1 -1,-1.4 Z" fill="#2a1a14" opacity=".85"/>`).join("");
    return `
  <svg class="dog-sleep tax real" viewBox="0 0 260 130" aria-label="такса спит">
    <defs>
      ${g("body", [[0, pal.dark], [0.22, pal.deep], [0.55, pal.mid], [0.85, pal.light], [1, pal.mid]], { x1: 0, y1: 0, x2: 0, y2: 1 })}
      ${g("thigh", [[0, pal.light], [0.5, pal.mid], [1, pal.deep]], { cx: ".42", cy: ".35", r: ".75" })}
      ${g("head", [[0, pal.light], [0.55, pal.mid], [1, pal.deep]], { cx: ".42", cy: ".3", r: ".85" })}
      ${g("muzzle", [[0, pal.muzzle, 0.9], [1, pal.mid, 0]], { cx: ".45", cy: ".45", r: ".7" })}
      ${g("ear", [[0, pal.ear[0]], [0.6, pal.ear[1]], [1, pal.ear[2]]], { x1: 0, y1: 0, x2: ".35", y2: 1 })}
      ${g("tail", [[0, pal.mid], [0.6, pal.deep], [1, pal.dark]], { x1: 0, y1: 0, x2: 0, y2: 1 })}
      ${g("paw", [[0, pal.light], [1, pal.deep]], { x1: 0, y1: 0, x2: 0, y2: 1 })}
      ${g("floor", [[0, "#2a1408", 0.4], [0.6, "#2a1408", 0.14], [1, "#2a1408", 0]], { cx: ".5", cy: ".5", r: ".5" })}
      ${g("dk", [[0, "#000", 0.45], [1, "#000", 0]], { cx: ".5", cy: ".5", r: ".5" })}
      ${g("hl", [[0, "#fff", 0.45], [1, "#fff", 0]], { cx: ".5", cy: ".5", r: ".5" })}
      ${g("rim", [[0, pal.rim, 0.8], [0.4, pal.rim, 0], [1, pal.rim, 0]], { x1: 0, y1: 0, x2: 0, y2: 1 })}
      ${g("nose", [[0, "#4a3d3a"], [0.5, "#1d1513"], [1, "#0a0605"]], { cx: ".4", cy: ".3", r: ".8" })}
      <clipPath id="${I}-cb"><path d="${body}"/></clipPath>
      <clipPath id="${I}-ct"><path d="${thigh}"/></clipPath>
      <clipPath id="${I}-ch"><path d="${head}"/></clipPath>
      <clipPath id="${I}-ce"><path d="${ear}"/></clipPath>
    </defs>
    <ellipse cx="138" cy="117" rx="116" ry="10" fill="url(#${I}-floor)"/>
    <ellipse cx="138" cy="116" rx="90" ry="4" fill="url(#${I}-floor)"/>
    <g class="ds-breath">
      <path d="${body}" fill="url(#${I}-body)"/>
      <ellipse cx="96" cy="70" rx="26" ry="16" fill="url(#${I}-hl)" opacity=".3"/>
      ${["M 112,52 C 116,70 116,90 110,108", "M 128,50 C 133,70 133,92 128,110", "M 144,52 C 148,70 148,90 144,106"].map((p) => `<path d="${p}" stroke="#000" stroke-opacity=".06" stroke-width="6" fill="none" stroke-linecap="round"/>`).join("")}
      <g clip-path="url(#${I}-cb)" fill="none" stroke-linecap="round">
        <path d="${fd}" stroke="${pal.hairDark}" stroke-opacity=".17" stroke-width=".3"/>
        <path d="${fl}" stroke="${pal.hairLight}" stroke-opacity=".15" stroke-width=".26"/>
      </g>
      ${rimC("cb", body, 3.4)}
      <path d="${thigh}" fill="url(#${I}-thigh)"/>
      <ellipse cx="188" cy="80" rx="15" ry="10" fill="url(#${I}-hl)" opacity=".4"/>
      <g clip-path="url(#${I}-ct)" fill="none"><path d="M 160,98 C 168,110 188,116 210,110" stroke="#000" stroke-opacity=".25" stroke-width="6"/>
        <path d="${fd}" stroke="${pal.hairDark}" stroke-opacity=".15" stroke-width=".3"/></g>
      ${rimC("ct", thigh, 3, 0.8)}
      <path d="${hindPaw}" fill="url(#${I}-paw)"/>
      ${claws([[149.4, 111.6], [148.6, 114.2]])}
    </g>
    <g class="ds-tail">
      <path d="${tail}" fill="url(#${I}-tail)"/>
      <path d="M 126,115 C 142,116.6 162,117.4 184,116.8 C 204,116.2 214,109.4 215,99" stroke="${pal.rim}" stroke-opacity=".32" stroke-width="1" fill="none"/>
    </g>
    <g class="ds-head">
      <path d="${paws}" fill="url(#${I}-paw)"/>
      <path d="M 76,107.6 C 92,106 112,106.2 128,108.4" stroke="${pal.rim}" stroke-opacity=".25" stroke-width="1" fill="none"/>
      ${claws([[135.2, 110.4], [135.8, 113]])}
      <path d="${head}" fill="url(#${I}-head)"/>
      <path d="${muzzle}" fill="url(#${I}-muzzle)"/>
      <ellipse cx="80" cy="94" rx="16" ry="11" fill="url(#${I}-dk)" opacity=".25"/>
      <g clip-path="url(#${I}-ch)" fill="none" stroke-linecap="round">
        <path d="${fh}" stroke="${pal.hairDark}" stroke-opacity=".17" stroke-width=".28"/>
      </g>
      ${rimC("ch", head, 2.6, 0.9)}
      ${pal.brow ? `<ellipse cx="98" cy="78" rx="3.6" ry="2.2" fill="${pal.brow}"/>` : ""}
      <path d="M 92,85.6 C 96,89 102,89.6 107,87" stroke="#140906" stroke-width="1.5" stroke-linecap="round" fill="none"/>
      ${[[94, 87.6, -0.4], [97.4, 88.6, -0.2], [101, 88.8, 0], [104.4, 88.2, 0.2]].map(([x, y, dx]) => `<path d="M ${x},${y} l ${dx},1.5" stroke="#140906" stroke-width=".5" stroke-linecap="round"/>`).join("")}
      <path d="M 90,82 C 95,80 102,80 108,83" stroke="#000" stroke-opacity=".14" stroke-width="1" fill="none"/>
      <path d="M 136.4,95.6 C 139.6,94.4 143.4,96.4 143.4,99.8 C 143.4,103 140.4,104.4 137.8,103.6 C 135,102.8 134,97 136.4,95.6 Z" fill="url(#${I}-nose)"/>
      <ellipse cx="139.4" cy="96.8" rx="1.7" ry=".7" fill="#fff" opacity=".5"/>
      <path d="M 135,104 C 128,106 118,106.6 110,105.8" stroke="#1a0d09" stroke-width=".8" fill="none" stroke-linecap="round"/>
      <path d="M 132,99 Q 142,93 152,94 M 131.6,101 Q 143,98 154,100 M 131,103 Q 142,103 152,106" stroke="#2a1810" stroke-opacity=".4" stroke-width=".3" fill="none"/>
      <g class="ds-ear-l">
        <path d="${ear}" fill="url(#${I}-ear)"/>
        <g clip-path="url(#${I}-ce)" fill="none"><path d="${fe}" stroke="${pal.hairDark}" stroke-opacity=".2" stroke-width=".32"/>
          <path d="M 86,74 C 88.4,86 86,100 80,110" stroke="#000" stroke-opacity=".25" stroke-width="5"/></g>
        ${rimC("ce", ear, 2.4, 0.8)}
      </g>
      <path d="M 104,68 C 113,76 114,94 106,106" stroke="#1d8a5c" stroke-width="4.2" stroke-linecap="round" fill="none"/>
      <path d="M 104.6,67 C 113.6,75 114.6,93 106.6,105" stroke="#8FE6BF" stroke-opacity=".4" stroke-width=".8" stroke-linecap="round" fill="none"/>
      <circle cx="112" cy="98" r="3" fill="#E8B83E" stroke="#a87914" stroke-width=".9"/>
    </g>
  </svg>`;
  }

  /* ---------- голова, выглядывающая из будки (координаты прежней taxHouseHead) ---------- */
  function houseHead(P = {}) {
    const pal = palOf(P), I = "kh" + ++seq;
    return `
      <g class="hs-head kr-house">
        ${defs(I, pal)}
        <g transform="translate(62 212) scale(.36) translate(-100 -78)">${headArt(I, pal, P, true)}</g>
      </g>`;
  }

  window.KulikArt = { svg, sleepSvg, houseHead, tailPath, tailRest, TAIL, PAL };
})();
