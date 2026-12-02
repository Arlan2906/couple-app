/* Сгенерировано tools/kulik_preview_extras.py из static/app.js — только для превью. */
function headWear(id) {
  switch (id) {
    case "cap": return `<g class="wear"><path d="M70 36 C 70 10, 130 10, 130 36Z" fill="#E2483D"/><path d="M100 13 V36 M84 16 Q86 26 86 36 M116 16 Q114 26 114 36" stroke="#B9322A" stroke-width="1.2" fill="none"/>
      <circle cx="100" cy="13" r="3" fill="#B9322A"/><path d="M72 34 Q100 48 128 34 Q100 40 72 34Z" fill="#B9322A"/><path d="M78 24 Q86 16 96 15" stroke="#fff" stroke-opacity=".35" stroke-width="3" fill="none" stroke-linecap="round"/></g>`;
    case "glasses": return `<g class="wear"><g fill="rgba(170,215,255,.28)" stroke="#2a1a14" stroke-width="2.6"><circle cx="84" cy="60" r="11.5"/><circle cx="116" cy="60" r="11.5"/></g>
      <path d="M95.5 59 Q100 55 104.5 59 M72.6 57 L64 52 M127.4 57 L136 52" stroke="#2a1a14" stroke-width="2.4" fill="none" stroke-linecap="round"/>
      <path d="M78 54 l4 -3 M110 54 l4 -3" stroke="#fff" stroke-width="1.8" stroke-linecap="round" opacity=".8"/></g>`;
    case "santa": return `<g class="wear"><path d="M72 32 C 80 8, 112 -4, 140 4 C 132 10, 128 20, 128 32Z" fill="#D9343F"/><path d="M84 14 C 96 6, 112 2, 126 4" stroke="#fff" stroke-opacity=".25" stroke-width="3" fill="none" stroke-linecap="round"/>
      <rect x="66" y="26" width="68" height="12" rx="6" fill="#FFF8F0"/><circle cx="143" cy="6" r="7" fill="#FFF8F0"/></g>`;
    case "flower": return `<g class="wear" transform="translate(128 34)">${[0, 72, 144, 216, 288].map((a) => `<ellipse cx="0" cy="-6" rx="4.4" ry="6.4" fill="#FF8FB0" transform="rotate(${a})"/>`).join("")}
      <circle r="4" fill="#FFD25A"/><path d="M-4 6 q-8 4 -12 0 q6 -6 12 0Z" fill="#58B573"/></g>`;
    case "crown": return `<g class="wear"><path d="M76 30 L80 6 L91 20 L100 2 L109 20 L120 6 L124 30Z" fill="#FFD25A" stroke="#C99416" stroke-width="1.6" stroke-linejoin="round"/>
      <rect x="75" y="26" width="50" height="8" rx="2" fill="#F2B83A" stroke="#C99416" stroke-width="1.2"/><circle cx="100" cy="30" r="2.6" fill="#E2483D"/><circle cx="86" cy="30" r="2" fill="#4EA6E0"/><circle cx="114" cy="30" r="2" fill="#4EA6E0"/>
      <circle cx="80" cy="6" r="2.2" fill="#FFF3C4"/><circle cx="100" cy="2" r="2.4" fill="#FFF3C4"/><circle cx="120" cy="6" r="2.2" fill="#FFF3C4"/></g>`;
    case "party": return `<g class="wear"><path d="M84 30 L102 -10 L118 30Z" fill="#7FC8F8"/><path d="M90 16 L111 16 M86 24 L116 24 M95 6 L107 6" stroke="#FF8FB0" stroke-width="4"/>
      <circle cx="102" cy="-11" r="5" fill="#FFD25A"/><path d="M84 30 Q100 36 118 30" stroke="#fff" stroke-width="2" fill="none"/></g>`;
    default: return "";
  }
}

function neckWear(id) {
  switch (id) {
    case "bandana": return `<g class="wear"><path d="M72 116 Q100 134 128 116 L100 156Z" fill="#3A7BD5"/><path d="M72 116 Q100 134 128 116 L126 122 Q100 140 74 122Z" fill="#2E62AC"/>
      ${[[92, 132], [106, 132], [99, 144], [86, 124], [114, 124]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="1.8" fill="#fff"/>`).join("")}</g>`;
    case "scarf": return `<g class="wear"><path d="M68 112 Q100 136 132 112 L134 124 Q100 150 66 124Z" fill="#E24A5E"/><path d="M71 117 Q100 140 129 117" stroke="#fff" stroke-width="2.2" fill="none" opacity=".8"/>
      <path d="M112 130 l10 -2 l6 34 l-10 2Z" fill="#E24A5E"/><path d="M114 140 l9 -1.6 M116 150 l9 -1.6" stroke="#fff" stroke-width="2" opacity=".8"/><path d="M118 164 v5 M121 163.6 v5 M124 163 v5 M127 162.4 v5" stroke="#E24A5E" stroke-width="1.6" stroke-linecap="round"/></g>`;
    case "bow": return `<g class="wear" transform="translate(100 130)"><path d="M0 0 L-16 -9 Q-20 0 -16 9Z M0 0 L16 -9 Q20 0 16 9Z" fill="#E24A5E"/><path d="M-13 -5 l3 2 M13 -5 l-3 2" stroke="#fff" stroke-width="1.4" opacity=".7"/><rect x="-4" y="-5" width="8" height="10" rx="3" fill="#C2334A"/></g>`;
    case "sweater": return ""; // рисуется отдельно поверх туловища
    default: return "";
  }
}

const SWEATER = `<g class="wear"><path d="M64 142 C 64 118, 80 106, 100 106 C 120 106, 136 118, 136 142 C 138 160, 136 172, 134 182 L66 182 C 64 172, 62 160, 64 142Z" fill="#7C9BE6"/>
  ${[74, 82, 90, 110, 118, 126].map((x) => `<path d="M${x} 122 V180" stroke="#6A88D4" stroke-width="2"/>`).join("")}
  <path d="M100 150 C 90 140 92 132 98 134 L100 136 L102 134 C 108 132 110 140 100 150Z" fill="#FF8FB0"/>
  <path d="M66 176 H134" stroke="#5E7CC8" stroke-width="6"/><path d="M72 112 Q100 132 128 112 L130 122 Q100 142 70 122Z" fill="#5E7CC8"/></g>`;

const LETTER_SVG = (I) => `<ellipse class="lt-shadow" cx="101" cy="141" rx="17" ry="3.6" fill="#000" opacity=".22"/>
  <path d="M90 110.5 Q100 116 110 110.5 L110 113 Q100 119 90 113Z" fill="#4A1A20"/>
  <g class="letter-mouth"><g transform="rotate(-7 100 113)">
    <defs><linearGradient id="${I}-env" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#FFFBF3"/><stop offset="1" stop-color="#EBDCC8"/></linearGradient></defs>
    <path d="M83 113 L117.5 112.2 Q118.6 125 117 137.6 Q100 140 83.5 137.4 Q82.2 125 83 113Z" fill="url(#${I}-env)" stroke="#CDB79A" stroke-width="1"/>
    <path d="M83.6 113.4 Q100 129.5 117.2 112.6 L100 128.6Z" fill="#F4E6D2" stroke="#CDB79A" stroke-width=".9" stroke-linejoin="round"/>
    <path d="M84 136.6 L96 125.5 M116.6 136.8 L104.4 125.5" stroke="#CDB79A" stroke-width=".8" fill="none"/>
    <path d="M100 133 c-4-3.2-4.9-5.4-2.9-6.8 1.3-.9 2.4-.4 2.9.6.5-1 1.6-1.5 2.9-.6 2 1.4 1.1 3.6-2.9 6.8z" fill="#E23A5C"/>
    <path d="M98.8 127.8 q.9-.8 1.8-.1" stroke="#fff" stroke-opacity=".6" stroke-width=".9" fill="none" stroke-linecap="round"/>
    <path d="M84 114.5 Q82.6 126 83.6 136.4" stroke="#fff" stroke-opacity=".7" stroke-width="1.2" fill="none" stroke-linecap="round"/>
  </g></g>
  <path d="M86.5 111.4 Q89 107.6 94.5 110.6 Q99.5 113.6 100 110.6 Q100.5 113.6 105.5 110.6 Q111 107.6 113.5 111.4 Q111.5 116 105 114.2 Q100 112.8 95 114.2 Q88.5 116 86.5 111.4Z" fill="url(#${I}-cream)"/>
  <path d="M93.2 111.6 L95.4 116.8 L97.4 112.3Z M102.6 112.3 L104.6 116.8 L106.8 111.6Z" fill="#FFFDF8" stroke="#CDB79A" stroke-width=".5" stroke-linejoin="round"/>
  <path d="M100 106 L100 110.4 M86.8 111.6 Q94 115 100 110.4 Q106 115 113.2 111.6" stroke="#2A1A16" stroke-width="1.8" stroke-linecap="round" fill="none"/>`;
