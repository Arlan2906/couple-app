/* Рисованная графика интерфейса: сцена на главном экране, мордочки настроения, банка копилки, картинки меню. */
const ART = (() => {
  /* ---------- главный экран: Алматы, горы, Кок-Тобе, лавочка с двумя стаканами кофе ---------- */
  const SKY = {
    night: { top: "#17193F", mid: "#33386F", low: "#7D74A8", far: "#4A5288", cap: "#C3CBEA", near: "#2C3465", fir: "#1C2550", snow1: "#8E97C4", snow2: "#C9C6E2", win: 1 },
    dawn: { top: "#5B4A86", mid: "#B8799B", low: "#FFCBAE", far: "#8E7DAE", cap: "#FFE6E0", near: "#6D6496", fir: "#4A4A78", snow1: "#D9C2DA", snow2: "#F3DDE6", win: .7 },
    day: { top: "#3E7FBE", mid: "#7FB4DE", low: "#DCEEF8", far: "#7FA3CB", cap: "#FFFFFF", near: "#55799F", fir: "#2F5E5B", snow1: "#D3E2F0", snow2: "#F0F3F9", win: 0 },
    dusk: { top: "#3D2560", mid: "#A34C7C", low: "#FFB489", far: "#7A5590", cap: "#FFD9CC", near: "#51386F", fir: "#38285A", snow1: "#C79DBE", snow2: "#EDCBD9", win: 1 },
  };
  const phase = (h, winter) => (h < 6 || h >= (winter ? 19 : 21)) ? "night" : h < 9 ? "dawn" : h < (winter ? 16 : 18) ? "day" : "dusk";
  const rnd = (seed) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;

  const fir = (x, y, h, c, snow) => {
    const w = h * .46, t = (k0, k1, kw) => `M${x} ${y - h * k0} L${x + w * kw} ${y - h * k1} L${x - w * kw} ${y - h * k1}Z`;
    return `<path d="${t(1, .58, .55)} ${t(.78, .3, .8)} ${t(.5, 0, 1)}" fill="${c}"/>`
      + (snow ? `<path d="${t(1, .8, .28)} M${x - w * .5} ${y - h * .33} q${w * .5} ${-h * .16} ${w * .9} ${-h * .02} q${-w * .4} ${h * .05} ${-w * .9} ${h * .02}Z" fill="${snow}" opacity=".85"/>` : "");
  };

  function hero(hour, winter) {
    const ph = phase(hour, winter), S = SKY[ph], r = rnd(11), W = winter;
    const g1 = W ? S.snow1 : { night: "#2F4A54", dawn: "#7C9A78", day: "#7DB574", dusk: "#6B7560" }[ph];
    const g2 = W ? S.snow2 : { night: "#46675F", dawn: "#A9C08F", day: "#A4D08B", dusk: "#9A9A74" }[ph];
    const stars = ph === "night" ? Array.from({ length: 34 }, (_, i) => `<circle ${i % 4 ? "" : `class="h-tw" style="animation-delay:-${(r() * 4).toFixed(1)}s"`} cx="${(r() * 393).toFixed(0)}" cy="${(r() * 210).toFixed(0)}" r="${(.6 + r() * 1).toFixed(1)}" fill="#fff" opacity="${(.35 + r() * .6).toFixed(2)}"/>`).join("") : "";
    const disc = ph === "night" ? `<circle cx="322" cy="86" r="21" fill="#FFF3D2"/><circle cx="331" cy="80" r="18" fill="#20234E"/>`
      : ph === "day" ? `<circle cx="318" cy="84" r="34" fill="#fff" opacity=".22"/><circle cx="318" cy="84" r="20" fill="#FFF4CF"/>`
      : `<circle cx="292" cy="238" r="58" fill="#FFE3B8" opacity=".28"/><circle cx="292" cy="238" r="25" fill="#FFE9C4"/>`;
    const lights = S.win ? Array.from({ length: 54 }, () => { const x = r() * 393, y = 330 + r() * 17; return `<rect x="${x.toFixed(0)}" y="${y.toFixed(0)}" width="2.2" height="2.2" rx=".6" fill="${r() > .3 ? "#FFD98A" : "#FFB36B"}" opacity="${(.5 + r() * .5).toFixed(2)}"/>`; }).join("") : "";
    const city = Array.from({ length: 24 }, (_, i) => { const h = 8 + r() * 20; return `M${i * 17 - 4} 352 v${-h.toFixed(0)} h${(9 + r() * 7).toFixed(0)} V352z`; }).join(" ");
    const flakes = W ? Array.from({ length: 26 }, () => `<circle class="h-snow" style="animation-duration:${(7 + r() * 8).toFixed(1)}s;animation-delay:-${(r() * 15).toFixed(1)}s" cx="${(r() * 420).toFixed(0)}" cy="-8" r="${(1 + r() * 1.9).toFixed(1)}" fill="#fff" opacity="${(.5 + r() * .45).toFixed(2)}"/>`).join("") : "";
    const cup = (x) => `<path d="M${x} 418 h11 l-1.5 15 h-8z" fill="#FFF7EE"/><path d="M${x + .7} 423.500 h9.700 l-.6 5 h-8.400z" fill="#C4683A"/><rect x="${x - 1}" y="415.500" width="13" height="3.400" rx="1.500" fill="#5B2B22"/><path class="h-steam" d="M${x + 5.500} 412 q-4 -5 0 -9 q4 -4 0 -9" stroke="#fff" stroke-width="1.600" fill="none" stroke-linecap="round" opacity=".7"/>`;
    return `<svg class="hero-art" viewBox="0 0 393 500" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
      <defs><linearGradient id="hSky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${S.top}"/><stop offset=".5" stop-color="${S.mid}"/><stop offset=".74" stop-color="${S.low}"/></linearGradient>
        <linearGradient id="hGround" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${g2}"/><stop offset="1" stop-color="#FBE9EF"/></linearGradient></defs>
      <rect y="-400" width="393" height="401" fill="${S.top}"/><rect width="393" height="500" fill="url(#hSky)"/>${stars}${disc}
      <path d="M-10 352 V304 L28 286 L52 300 L92 270 L118 288 L140 276 L186 300 L214 262 L244 274 L286 206 L318 246 L340 230 L403 284 V352Z" fill="${S.far}"/>
      <path d="M92 270 L118 288 L140 276 L160 286.500 L149 287 L141 292 L131 287 L119 297 L107 289 L98 295 L89 286 L76 293 L62 290.500Z M286 206 L318 246 L340 230 L362 249 L350 248 L340 258 L330 247 L318 262 L306 246 L296 256 L286 236 L272 250 L262 241Z M28 286 L44 295 L35 297 L27 293 L18 297 L10 294Z M214 262 L236 270 L226 276 L216 270 L207 280 L199 281.500Z" fill="${S.cap}" opacity=".92"/>
      <path d="M-10 356 V312 Q40 288 92 306 Q134 320 176 306 Q250 268 316 292 Q356 306 403 300 V356Z" fill="${S.near}"/>
      <path d="M262 283 l3.600 -58 h1.800 l3.600 58z" fill="${S.cap}" opacity=".9"/><rect x="262.500" y="243" width="8" height="8" rx="2" fill="${S.cap}"/><path d="M266.500 226 v-26" stroke="${S.cap}" stroke-width="1.300"/><circle class="h-tw" cx="266.500" cy="199" r="2" fill="#FF5470"/>
      <path d="${city}" fill="${S.fir}" opacity=".75"/>${lights}
      <path d="M-10 510 V352 Q60 334 150 350 Q260 370 403 338 V510Z" fill="${g1}"/>
      ${[[12, 372, 52], [40, 380, 40], [356, 372, 62], [384, 384, 46], [330, 372, 36], [70, 366, 26]].map(([x, y, h]) => fir(x, y, h, S.fir, W ? "#F4F2FA" : "")).join("")}
      <path d="M-10 510 V424 Q70 388 190 402 Q310 416 403 392 V510Z" fill="url(#hGround)"/>
      <ellipse cx="290" cy="462" rx="66" ry="7" fill="#4A2340" opacity=".14"/>
      <g><path d="M240 437 v24 M340 437 v24" stroke="#5B2B2E" stroke-width="5" stroke-linecap="round"/><path d="M242 400 v36 M338 400 v36" stroke="#5B2B2E" stroke-width="4" stroke-linecap="round"/>
        <rect x="232" y="398" width="116" height="8" rx="3" fill="#A65A3C"/><rect x="232" y="411" width="116" height="8" rx="3" fill="#94492F"/><rect x="229" y="433" width="122" height="8" rx="3" fill="#B7694A"/>
        ${W ? `<path d="M231 399 q8 -8 22 -5 q16 -7 34 -2 q18 -6 32 0 q18 -5 30 7z" fill="#fff"/><path d="M302 433.500 q10 -6 24 -3 q14 -4 25 3z" fill="#fff"/>` : ""}
        ${cup(254)}${cup(272)}</g>
      ${flakes}</svg>`;
  }

  /* ---------- настроение: мордочки таксы вместо смайликов ---------- */
  const MOOD = {
    "🥰": ["Люблю", "#FFC2D3"], "😊": ["Радуюсь", "#FFE08A"], "🙂": ["Нормально", "#FFD0AE"], "😐": ["Так себе", "#DDD5DA"],
    "😔": ["Грущу", "#BFD3EE"], "😢": ["Плачу", "#9DC3EE"], "😤": ["Злюсь", "#FF9C8C"], "😴": ["Сплю", "#C5BCEB"],
    "🤒": ["Болею", "#C3DFB4"], "🥳": ["Праздную", "#F6B6E4"], "🤯": ["В шоке", "#FFBE7A"], "🫠": ["Без сил", "#A9DDD6"],
  };
  const INK = "#321511";
  const dot = (x, y, r = 3.4) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${INK}"/><circle cx="${x - 1}" cy="${y - 1.2}" r="${r * .34}" fill="#fff"/>`;
  const line = (d, w = 2.4, c = INK) => `<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
  const smile = line("M26 45.500 Q29 49 32 45.800 Q35 49 38 45.500"), flat = line("M28 47 H36"), frown = line("M27 49 Q32 44.500 37 49");
  const heart = (x, y, s, c = "#E23D6D") => `<path transform="translate(${x} ${y}) scale(${s})" d="M0 4 C-6 -1 -4.500 -6 -1.500 -5 Q0 -4.500 0 -3 Q0 -4.500 1.500 -5 C4.500 -6 6 -1 0 4Z" fill="${c}"/>`;
  const EXPR = {
    "🥰": heart(23, 27, 1.05) + heart(41, 27, 1.05) + smile + heart(55, 12, .9) + heart(9, 17, .65),
    "😊": line("M19.500 28 Q23 23 26.500 28") + line("M37.500 28 Q41 23 44.500 28") + `<path d="M27 45.500 H37 Q36.500 53 32 53 Q27.500 53 27 45.500Z" fill="#7C2230"/><path d="M29 50 Q32 47.500 35 50 Q34 53 32 53 Q30 53 29 50Z" fill="#FF8FA6"/>`,
    "🙂": dot(23, 27) + dot(41, 27) + smile,
    "😐": dot(23, 27.5) + dot(41, 27.5) + flat + line("M19 21.500 H26", 2, "#7C3717") + line("M38 21.500 H45", 2, "#7C3717"),
    "😔": line("M19.500 27 Q23 30.500 26.500 27") + line("M37.500 27 Q41 30.500 44.500 27") + frown + line("M19 22 L25.500 19.500", 2, "#7C3717") + line("M45 22 L38.500 19.500", 2, "#7C3717"),
    "😢": dot(23, 27, 3.8) + dot(41, 27, 3.8) + frown + `<path d="M44 32 Q48.500 39 44.500 41 Q40 40 44 32Z M20 32 Q15.500 39 19.500 41 Q24 40 20 32Z" fill="#4E9BE6"/>` + line("M19 21.500 L25.500 18.500", 2, "#7C3717") + line("M45 21.500 L38.500 18.500", 2, "#7C3717"),
    "😤": dot(23, 28) + dot(41, 28) + line("M18 20 L27 24.500", 3, "#6A2A10") + line("M46 20 L37 24.500", 3, "#6A2A10") + line("M27 48 L29.500 46 L32 48 L34.500 46 L37 48") + `<path d="M52 44 q6 -3 9 0 q-3 4 -9 0z M12 44 q-6 -3 -9 0 q3 4 9 0z" fill="#fff"/>`,
    "😴": line("M19.500 27 Q23 30.500 26.500 27") + line("M37.500 27 Q41 30.500 44.500 27") + `<ellipse cx="32" cy="48" rx="2.600" ry="2.200" fill="#7C2230"/>` + line("M50 9 H56 L50 16 H56", 2.2, "#5B4A9A") + line("M43 4 H46.500 L43 8 H46.500", 1.7, "#5B4A9A"),
    "🤒": line("M19.500 26 L26 28 L19.500 30") + line("M44.500 26 L38 28 L44.500 30") + line("M27 47.500 Q29.500 45.500 32 47.500 Q34.500 49.500 37 47.500") + `<path d="M36 46 L50 53" stroke="#fff" stroke-width="4" stroke-linecap="round"/><path d="M42 49 L50 53" stroke="#E2483D" stroke-width="1.800" stroke-linecap="round"/><path d="M18 14 Q32 6 46 14 L46 18.500 Q32 11 18 18.500Z" fill="#7DB7E8"/>`,
    "🥳": line("M19.500 28 Q23 23 26.500 28") + line("M37.500 28 Q41 23 44.500 28") + `<path d="M27 45.500 H37 Q36.500 53 32 53 Q27.500 53 27 45.500Z" fill="#7C2230"/><path d="M24 14 L33 -5 L41 13 Q32 9 24 14Z" fill="#5FA8E0"/><path d="M27.500 6.500 L37.500 5 M30 1.500 L35.500 .8" stroke="#FFE08A" stroke-width="2.200"/><circle cx="33" cy="-5" r="3" fill="#E23D6D"/><path d="M7 12 l3 4 M56 11 l-3 4" stroke="#E23D6D" stroke-width="2.400" stroke-linecap="round"/><circle cx="58" cy="22" r="1.800" fill="#2C8A62"/><circle cx="5" cy="24" r="1.800" fill="#5FA8E0"/>`,
    "🤯": `<circle cx="23" cy="27" r="5.400" fill="#fff"/><circle cx="41" cy="27" r="5.400" fill="#fff"/><circle cx="23" cy="27" r="1.900" fill="${INK}"/><circle cx="41" cy="27" r="1.900" fill="${INK}"/><ellipse cx="32" cy="49" rx="3.600" ry="4" fill="#7C2230"/>` + line("M24 7 L21 0 M32 5 V-3 M40 7 L43 0", 2.6, "#E2583D"),
    "🫠": line("M19 29 Q23 25.500 27 29") + line("M37 29.500 H45") + `<path d="M29 46.500 Q32 48.500 35.500 46.500 V52.500 Q32.500 56 30 52.500Z" fill="#FF8FA6"/>` + line("M27 46.500 Q32 49 37 46.500"),
  };
  // для незнакомой отметки из старых записей показываем её как есть
  function face(e, cls = "") {
    const m = MOOD[e];
    if (!m) return `<span class="face-txt">${esc(e || "")}</span>`;
    const droop = e === "🫠" || e === "😔" || e === "😢", up = e === "🤯" || e === "🥳";
    const ear = (s) => `<path transform="translate(32 0) scale(${s} 1) translate(-32 0)" d="${up ? "M17 16 C6 12 -1 20 2 33 C4 41 12 40 14 32 Z" : droop ? "M18 15 C7 17 3 30 5 45 C6 56 15 57 17 47 L17.500 30Z" : "M18 15 C7 15 2 27 4 40 C5 50 14 51 16.500 42 L17.500 28Z"}" fill="#86391A"/>`;
    return `<svg class="face ${cls}" viewBox="-4 -9 72 72" role="img" aria-label="${m[0]}"><circle cx="32" cy="29" r="34" fill="${m[1]}"/>
      <path d="M32 9 C46 9 50 19 48.500 31 C47.500 38 46 42 44 47 C41 57 23 57 20 47 C18 42 16.500 38 15.500 31 C14 19 18 9 32 9Z" fill="#C4683A"/>
      <path d="M32 31 C39 31 44 38 43.500 45 C43 55 21 55 20.500 45 C20 38 25 31 32 31Z" fill="#EFAE77"/>${ear(1)}${ear(-1)}
      <path d="M26.500 38 Q26.500 34 32 34 Q37.500 34 37.500 38 Q36.500 43 32 43 Q27.500 43 26.500 38Z" fill="${INK}"/><ellipse cx="30" cy="36.500" rx="1.800" ry="1" fill="#fff" opacity=".6"/>${EXPR[e]}</svg>`;
  }

  /* ---------- копилка: банка наполняется по проценту цели ---------- */
  function jar(pct, id) {
    const p = Math.max(0, Math.min(100, pct)), top = 70 - p * .5, r = rnd(id * 97 + 5);
    const coins = p > 3 ? Array.from({ length: Math.round(4 + p / 5) }, () => { const y = top + 4 + r() * Math.max(1, 66 - top); return `<ellipse cx="${(13 + r() * 34).toFixed(0)}" cy="${y.toFixed(0)}" rx="5.500" ry="3.200" fill="#FFDE8A" stroke="#D98E2B" stroke-width="1.100"/>`; }).join("") : "";
    return `<svg class="jar" viewBox="0 0 60 82" aria-hidden="true"><defs><clipPath id="jar${id}"><path d="M12 18 H48 Q54 22 54 30 V66 Q54 76 44 76 H16 Q6 76 6 66 V30 Q6 22 12 18Z"/></clipPath></defs>
      <g clip-path="url(#jar${id})"><rect width="60" height="82" fill="#E9F1F8"/>${p ? `<rect y="${top}" width="60" height="82" fill="#F2B24C"/><ellipse cx="30" cy="${top}" rx="27" ry="3.500" fill="#FFD27A"/>` : ""}${coins}</g>
      <path d="M12 18 H48 Q54 22 54 30 V66 Q54 76 44 76 H16 Q6 76 6 66 V30 Q6 22 12 18Z" fill="none" stroke="#B9CBDD" stroke-width="2.200"/><path d="M12.500 32 V58" stroke="#fff" stroke-width="3.400" stroke-linecap="round" opacity=".85"/>
      <rect x="10" y="7" width="40" height="11" rx="3.500" fill="#A65A3C"/><rect x="10" y="7" width="40" height="4" rx="2" fill="#C77B57"/></svg>`;
  }

  /* ---------- картинки разделов «Ещё» ---------- */
  const TILE = {
    notes: `<svg viewBox="0 0 120 84"><path d="M12 30 L60 4 L108 30 V78 H12Z" fill="#C22F5C"/><rect x="24" y="12" width="72" height="50" rx="3" fill="#FFFDFB"/><path d="M34 24 H82 M34 33 H74 M34 42 H80" stroke="#E7C6D1" stroke-width="3.600" stroke-linecap="round"/><path d="M12 30 L60 60 L108 30 V78 Q108 82 104 82 H16 Q12 82 12 78Z" fill="#EE6C92"/><path d="M13 80 L50 53 M107 80 L70 53" stroke="#C22F5C" stroke-width="2" opacity=".5"/><g transform="translate(60 62) scale(2.200)"><path d="M0 4 C-6 -1 -4.500 -6 -1.500 -5 Q0 -4.500 0 -3 Q0 -4.500 1.500 -5 C4.500 -6 6 -1 0 4Z" fill="#fff"/></g></svg>`,
    bucket: `<svg viewBox="0 0 120 84"><circle cx="86" cy="24" r="13" fill="#FFE08A"/><path d="M2 84 L40 26 L58 50 L74 32 L118 84Z" fill="#6F8FC4"/><path d="M40 26 L58 50 L48 47 L41 55 L33 46 L27 46Z M74 32 L91 52 L82 50 L75 57 L67 49 L62 46Z" fill="#fff"/><path d="M14 84 Q34 70 52 74 Q68 78 76 66" stroke="#fff" stroke-width="3" stroke-dasharray="1 7" stroke-linecap="round" fill="none"/><path d="M76 66 V44" stroke="#5B2B2E" stroke-width="2.600" stroke-linecap="round"/><path d="M77 44 L94 49 L77 55Z" fill="#E23D6D"/></svg>`,
    contracts: `<svg viewBox="0 0 120 84"><path d="M30 4 H84 L98 18 V82 H30Z" fill="#FFFDFB"/><path d="M84 4 V18 H98Z" fill="#CFE3D8"/><path d="M42 22 H72 M42 33 H84 M42 44 H80" stroke="#C5DACE" stroke-width="3.600" stroke-linecap="round"/><path d="M40 66 q6 -10 10 0 q4 6 8 -4 q3 -4 8 3" stroke="#3A1828" stroke-width="2.200" fill="none" stroke-linecap="round"/><path d="M80 66 l-5 17 l9 -5 l9 5 l-5 -17z" fill="#A92550"/><circle cx="84" cy="62" r="12" fill="#E23D6D"/><path d="M79 62 l3.500 3.500 l6.500 -7" stroke="#fff" stroke-width="2.800" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  };
  TILE.hidden = `<svg viewBox="0 0 120 84"><ellipse cx="60" cy="78" rx="50" ry="6" fill="#57270F" opacity=".16"/><path d="M64 50 L112 58 L106 80 L58 72Z" fill="#FFFDFB"/><path d="M72 58 L102 63 M71 65 L92 68.500" stroke="#E0BFA8" stroke-width="3" stroke-linecap="round"/><path d="M34 24 H80 L74 76 H40Z" fill="#FFF7EE"/><path d="M36 38 H78.500 L76.300 58 H38.200Z" fill="#C4683A"/><g transform="translate(57 49) scale(1.700)"><path d="M0 4 C-6 -1 -4.500 -6 -1.500 -5 Q0 -4.500 0 -3 Q0 -4.500 1.500 -5 C4.500 -6 6 -1 0 4Z" fill="#FFF7EE"/></g><rect x="30" y="16" width="54" height="10" rx="4" fill="#5B2B22"/><path d="M50 12 q-5 -5 0 -10 M64 12 q-5 -5 0 -10" stroke="#fff" stroke-width="2.600" fill="none" stroke-linecap="round" opacity=".9"/></svg>`;
  TILE.agent = `<svg viewBox="0 0 120 84"><path d="M22 84 Q26 62 60 62 Q94 62 98 84Z" fill="#35204A"/><path d="M46 63 L60 84 L74 63 L66 60 H54Z" fill="#FFFDFB"/><path d="M57 66 h6 l3 18 h-12z" fill="#D6336C"/><path d="M40 26 C24 26 20 44 24 58 C28 68 38 64 41 54Z M80 26 C96 26 100 44 96 58 C92 68 82 64 79 54Z" fill="#86391A"/><path d="M60 16 C80 16 84 32 80 46 C76 62 70 70 60 70 C50 70 44 62 40 46 C36 32 40 16 60 16Z" fill="#C4683A"/><path d="M60 46 C70 46 76 54 74 61 C71 70 49 70 46 61 C44 54 50 46 60 46Z" fill="#EFAE77"/><path d="M53 54 Q53 49 60 49 Q67 49 67 54 Q65 59 60 59 Q55 59 53 54Z" fill="#321511"/><path d="M54 63 Q60 67 66 63" stroke="#321511" stroke-width="2.200" fill="none" stroke-linecap="round"/><path d="M42 34 H58 L56.500 42 Q50 47 44.500 42Z M62 34 H78 L75.500 42 Q70 47 63.500 42Z" fill="#1D1430"/><path d="M40 35 H80" stroke="#1D1430" stroke-width="3"/><path d="M46 37 l4 0 M66 37 l4 0" stroke="#fff" stroke-width="1.600" stroke-linecap="round" opacity=".7"/><path d="M26 25 Q60 14 94 25 Q60 33 26 25Z" fill="#35204A"/><path d="M40 22 Q40 2 52 4 Q60 8 68 4 Q80 2 80 22 Q60 27 40 22Z" fill="#4B2F68"/><path d="M40 17 Q60 23 80 17 V22 Q60 27 40 22Z" fill="#D6336C"/></svg>`;
  const tile = (k) => k === "goals" ? jar(62, 900) : TILE[k] || "";
  const label = (e) => MOOD[e]?.[0] || "";
  return { hero, phase, SKY, face, jar, tile, label };
})();
