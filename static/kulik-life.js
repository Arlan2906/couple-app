/* Кулик — «жизнь» рисованной таксы: пружинная физика ушей и хвоста, дыхание, моргание,
   подёргивание носа, глаза следят за пальцем, реакция на касание.
   Двигает только подгруппы с data-k внутри svg.dog.tax.real; внешние группы (.head, .ear-l …)
   по-прежнему анимирует CSS по классам состояний, поэтому движения складываются.

   KulikLife.attach(корень) — найти и оживить всех такс внутри корня (повторный вызов безопасен). */
(function () {
  "use strict";
  const items = new Set();
  const ptr = { x: 0, y: 0, t: -1e9 };
  let raf = 0, last = 0;
  const now = () => performance.now() / 1000;
  const rand = (a, b) => a + Math.random() * (b - a);
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;

  const onPtr = (e) => { ptr.x = e.clientX; ptr.y = e.clientY; ptr.t = now(); };
  addEventListener("pointerdown", onPtr, { passive: true });
  addEventListener("pointermove", (e) => { if (e.pointerType !== "mouse" || e.buttons) onPtr(e); }, { passive: true });
  addEventListener("touchmove", (e) => { const t = e.touches[0]; if (t) onPtr(t); }, { passive: true });

  // пружина второго порядка: f — частота (Гц), z — демпфирование (<1 — с перелётом)
  function spring(s, target, f, z, dt) {
    const w = 2 * Math.PI * f, n = Math.ceil(dt / 0.008), h = dt / n;
    for (let i = 0; i < n; i++) { s.v += (w * w * (target - s.x) - 2 * z * w * s.v) * h; s.x += s.v * h; }
    return s.x;
  }
  const S = (x = 0) => ({ x, v: 0 });

  function mood(svg) {
    let el = svg;
    while (el && el !== document.body) {
      for (const c of el.classList || []) if (c.startsWith("st-")) return c.slice(3);
      el = el.parentElement;
    }
    return "normal";
  }
  const actOf = (svg) => {
    const w = svg.closest(".pet-emoji, .dogwrap, .resident");
    if (!w) return "";
    if (w.classList.contains("act-feed")) return "feed";
    if (w.classList.contains("act-pet")) return "pet";
    if (w.classList.contains("act-walk") || w.classList.contains("trick")) return "excited";
    if (w.classList.contains("bark")) return "bark";
    return "";
  };
  const rotOf = (el) => {   // текущий угол CSS-анимации группы (для инерции ушей)
    const m = getComputedStyle(el).transform;
    if (!m || m === "none") return 0;
    const v = m.match(/matrix\(([^)]+)\)/);
    if (!v) return 0;
    const [a, b] = v[1].split(",").map(Number);
    return Math.atan2(b, a);
  };

  function make(svg) {
    const q = (k) => svg.querySelector(`[data-k="${k}"]`);
    const parts = {
      chest: q("chest"), head: q("head"), nose: q("nose"), tail: q("tail-shape"), spine: q("tail-spine"),
      earL: q("ear-l"), earR: q("ear-r"), pupL: q("pupil-l"), pupR: q("pupil-r"), lidL: q("lid-l"), lidR: q("lid-r"),
      headOuter: svg.querySelector(".head"),
    };
    if (!parts.chest || !parts.head || !window.KulikArt) return null;
    const set = (el, origin, tf) => { if (!el) return; if (origin && !el.__o) { el.style.transformOrigin = origin; el.__o = 1; } el.style.transform = tf; };
    const t0 = rand(0, 10);
    const L = {
      svg, parts, t: t0,
      breath: 0, wag: 0, boost: 0,
      headTurn: S(), headTilt: S(), headLift: S(),
      earL: S(), earR: S(), prevHead: 0,
      tail: KulikArt.tailRest().map((a) => S(a)), tailDrive: 0,
      pupX: S(), pupY: S(), wanderX: 0, wanderY: 0, nextWander: t0 + rand(1, 3),
      lid: 0, blinkT: -1, nextBlink: t0 + rand(1.5, 4.5), lidHold: S(),
      noseT: -1, nextNose: t0 + rand(2, 5),
      stretch: -1, tapT: -9, tapDir: 0,
    };
    svg.addEventListener("pointerdown", (e) => {
      const r = svg.getBoundingClientRect();
      L.tapDir = clamp((e.clientX - (r.left + r.width / 2)) / (r.width / 2), -1, 1);
      L.tapT = L.t; L.boost = 1;
      if (Math.random() < 0.28 && mood(svg) !== "sleep") L.stretch = L.t;
    }, { passive: true });
    L.step = (dt) => {
      L.t += dt;
      const T = L.t, m = mood(svg), act = actOf(svg);
      const sleep = m === "sleep", sad = m === "sad" || m === "worried", hungry = m === "hungry", happy = m === "happy";
      L.boost = Math.max(0, L.boost - dt * 0.6);
      const excited = act === "pet" || act === "feed" || act === "excited" || act === "bark";

      // дыхание: грудь и живот поднимаются; у радостной — частое, с языком
      const rate = sleep ? 0.2 : happy || excited ? 0.85 : sad ? 0.22 : 0.3;
      L.breath += dt * rate * Math.PI * 2;
      const b = Math.sin(L.breath);
      const stretching = L.stretch >= 0 && T - L.stretch < 1.8;
      const st = stretching ? Math.sin(((T - L.stretch) / 1.8) * Math.PI) : 0;
      set(parts.chest, "100px 204px", `translateY(${(-b * 0.5 - st * 2).toFixed(2)}px) scale(${(1 + st * 0.02).toFixed(4)}, ${(1 + b * (sleep ? 0.016 : 0.011) + st * 0.025).toFixed(4)})`);

      // голова: поворот к месту касания, наклон, на потягивании — вверх
      const tapAge = T - L.tapT;
      const turnT = tapAge < 2.2 ? L.tapDir * 7 : 0, tiltT = tapAge < 2.2 ? -L.tapDir * 6 : 0;
      const ht = spring(L.headTurn, turnT, 1.6, 0.55, dt), hl = spring(L.headTilt, tiltT, 1.3, 0.5, dt);
      const lift = spring(L.headLift, st * -4, 2, 0.7, dt);
      set(parts.head, "100px 112px", `translate(${(ht * 0.25).toFixed(2)}px, ${lift.toFixed(2)}px) rotate(${(hl + ht * 0.2).toFixed(2)}deg)`);
      svg.classList.toggle("kr-yawn", stretching && T - L.stretch > 0.35 && T - L.stretch < 1.5);

      // уши: пружина, отстают от движений головы и встряхиваются при касании
      const headAng = rotOf(parts.headOuter) * 57.3 + hl;
      const hv = (headAng - L.prevHead) / Math.max(dt, 1e-3); L.prevHead = headAng;
      if (Math.random() < dt * 0.12 && !sleep) L.earL.v += rand(-60, 60);
      if (Math.random() < dt * 0.12 && !sleep) L.earR.v += rand(-60, 60);
      const eL = spring(L.earL, clamp(-hv * 0.08, -9, 9) + (happy ? -2 : 0), 1.9, 0.18, dt);
      const eR = spring(L.earR, clamp(-hv * 0.08, -9, 9) + (happy ? 2 : 0), 1.8, 0.18, dt);
      set(parts.earL, "68px 36px", `rotate(${eL.toFixed(2)}deg)`);
      set(parts.earR, "132px 36px", `rotate(${eR.toFixed(2)}deg)`);

      // хвост: основание задаёт ритм, звенья догоняют с запаздыванием — получается волна
      const amp = sleep ? 0 : (happy ? 0.32 : sad ? 0.03 : hungry ? 0.08 : 0.14) + (excited ? 0.3 : 0) + L.boost * 0.3;
      const freq = happy || excited || L.boost > 0.2 ? 3.2 : sad ? 0.5 : 1.3;
      L.wag += dt * freq * Math.PI * 2;
      const rest = KulikArt.tailRest();
      const lower = sad ? 0.18 : sleep ? 0.1 : 0;
      const drive = rest[0] + lower + amp * Math.sin(L.wag) - (happy ? 0.12 : 0);
      const ang = [spring(L.tail[0], drive, 5, 0.5, dt)];
      let acc = L.tail[0].x;
      for (let i = 1; i < L.tail.length; i++) {
        const abs = spring(L.tail[i], acc + rest[i], 4.2 - i * 0.45, 0.32, dt);   // абсолютный угол звена догоняет предыдущее
        ang.push(abs - acc); acc = abs;
      }
      const tp = KulikArt.tailPath(ang);
      parts.tail.setAttribute("d", tp.d);
      parts.spine?.setAttribute("d", tp.spine);

      // глаза: следят за пальцем, иначе спокойно смотрят по сторонам
      let tx = L.wanderX, ty = L.wanderY;
      if (T > L.nextWander) { L.nextWander = T + rand(1.8, 4.5); L.wanderX = Math.random() < 0.5 ? 0 : rand(-1.2, 1.2); L.wanderY = rand(-0.4, 0.5); }
      if (now() - ptr.t < 3) {
        const ctm = svg.getScreenCTM();
        if (ctm) {
          const c = new DOMPoint(100, 59).matrixTransform(ctm);
          const scale = Math.hypot(ctm.a, ctm.b) || 1;
          tx = clamp((ptr.x - c.x) / (scale * 60), -1, 1) * 1.9;
          ty = clamp((ptr.y - c.y) / (scale * 60), -1, 1) * 1.3;
        }
      }
      if (hungry) ty += 0.8;
      const px = spring(L.pupX, tx, 3.5, 0.75, dt), py = spring(L.pupY, ty, 3.5, 0.75, dt);
      const ptf = `translate(${px.toFixed(2)}px, ${py.toFixed(2)}px)`;
      set(parts.pupL, null, ptf); set(parts.pupR, null, ptf);

      // моргание раз в 3–6 секунд, иногда дважды; у грустной веки приопущены
      if (T > L.nextBlink && L.blinkT < 0) { L.blinkT = T; L.nextBlink = T + rand(3, 6); if (Math.random() < 0.18) L.nextBlink = T + 0.42; }
      let blink = 0;
      if (L.blinkT >= 0) { const k = (T - L.blinkT) / 0.17; blink = k >= 1 ? 0 : Math.sin(k * Math.PI); if (k >= 1) L.blinkT = -1; }
      const hold = spring(L.lidHold, sad ? 0.38 : hungry ? 0.12 : stretching ? 0.9 : 0, 2, 0.9, dt);
      const lid = Math.max(blink, hold).toFixed(3);
      set(parts.lidL, null, `scale(1, ${lid})`); set(parts.lidR, null, `scale(1, ${lid})`);

      // нос подёргивается — принюхивается
      if (T > L.nextNose && L.noseT < 0) { L.noseT = T; L.nextNose = T + rand(2.5, 6); }
      let nz = 0;
      if (L.noseT >= 0) { const k = (T - L.noseT) / 0.55; nz = k >= 1 ? 0 : Math.sin(k * Math.PI * 6) * Math.sin(k * Math.PI); if (k >= 1) L.noseT = -1; }
      set(parts.nose, "100px 94px", `translateY(${(-nz * 0.45).toFixed(2)}px) scale(${(1 + Math.abs(nz) * 0.035).toFixed(3)}, ${(1 - Math.abs(nz) * 0.02).toFixed(3)})`);
    };
    return L;
  }

  function loop(ms) {
    raf = 0;
    const t = ms / 1000, dt = Math.min(0.05, last ? t - last : 0.016); last = t;
    for (const L of items) {
      if (!L.svg.isConnected) { items.delete(L); continue; }
      L.step(dt);
    }
    if (items.size) raf = requestAnimationFrame(loop);
    else last = 0;
  }

  function attach(root = document) {
    if (reduce || !window.KulikArt) return;
    root.querySelectorAll("svg.dog.tax.real").forEach((svg) => {
      if (svg.__life || svg.closest(".pol-dog")) return;
      const L = make(svg);
      if (L) { svg.__life = L; items.add(L); }
    });
    if (items.size && !raf) raf = requestAnimationFrame(loop);
  }
  document.addEventListener("visibilitychange", () => { if (!document.hidden && items.size && !raf) { last = 0; raf = requestAnimationFrame(loop); } });

  window.KulikLife = { attach };
})();
