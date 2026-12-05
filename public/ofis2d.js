// 2D piksel ofis: 320x180 mantıksal çözünürlükte çizilir, CSS ile büyütülür.
export const W = 320, H = 180;
export const MASALAR = {
  'mudur':         { x: 160, y: 60, buyuk: true },
  'kreatif':       { x: 62,  y: 110 },
  'meta-reklam':   { x: 160, y: 112 },
  'tiktok-reklam': { x: 258, y: 110 },
  'analitik':      { x: 62,  y: 154 },
  'planlayici':    { x: 160, y: 154 },
  'raporcu':       { x: 258, y: 154 },
};

const r = (c, x, y, w, h, renk) => { c.fillStyle = renk; c.fillRect(Math.round(x), Math.round(y), w, h); };
function karistir(hex, oran, hedef = '#000000') {
  const a = parseInt(hex.slice(1), 16), b = parseInt(hedef.slice(1), 16);
  const k = (s) => Math.round(((a >> s) & 255) * (1 - oran) + ((b >> s) & 255) * oran);
  return `rgb(${k(16)},${k(8)},${k(0)})`;
}
function rgba(hex, a) { const n = parseInt(hex.slice(1), 16); return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`; }
// Deterministik sözde rastgele
const pr = (n) => { const x = Math.sin(n * 127.1) * 43758.5453; return x - Math.floor(x); };

function gokyuzu(saat) {
  if (saat >= 7 && saat < 17) return ['#7dd3fc', '#bae6fd'];
  if (saat >= 17 && saat < 20) return ['#f97316', '#fbbf24'];
  if (saat >= 6 && saat < 7) return ['#c4b5fd', '#fda4af'];
  return ['#0b1026', '#1e1b4b'];
}
export const geceMi = (d = new Date()) => d.getHours() >= 20 || d.getHours() < 7;

function zemin(c) {
  for (let y = 40; y < H; y += 6) {
    const satir = (y - 40) / 6;
    r(c, 0, y, W, 6, satir % 2 ? '#5b4332' : '#634a37');
    r(c, 0, y + 5, W, 1, '#4a3628');
    for (let x = (satir % 3) * 23; x < W; x += 70) r(c, x, y, 1, 5, '#4a3628');
  }
}

function duvar(c, simdi) {
  r(c, 0, 0, W, 38, '#2e2a44');
  for (let x = 0; x < W; x += 16) r(c, x, 0, 1, 38, '#2a2640');
  r(c, 0, 36, W, 4, '#1b1828');
  // pencere
  const [g1, g2] = gokyuzu(simdi.getHours());
  r(c, 16, 6, 62, 26, '#8b7355'); r(c, 18, 8, 58, 22, g2); r(c, 18, 8, 58, 11, g1);
  if (geceMi(simdi)) for (let i = 0; i < 9; i++) r(c, 19 + pr(i) * 56, 9 + pr(i + 9) * 18, 1, 1, '#fff');
  else { const bx = 18 + ((simdi.getTime() / 900) % 70) - 8; r(c, bx, 13, 9, 3, '#ffffffcc'); r(c, bx + 2, 11, 5, 2, '#ffffffcc'); }
  r(c, 46, 8, 2, 22, '#8b7355'); r(c, 18, 18, 58, 2, '#8b7355');
  // tahta (marka panosu)
  r(c, 112, 5, 96, 27, '#9ca3af'); r(c, 114, 7, 92, 23, '#f8fafc'); r(c, 150, 32, 20, 2, '#6b7280');
  // saat
  const sx = 238, sy = 18;
  c.fillStyle = '#f1f5f9'; c.beginPath(); c.arc(sx, sy, 9, 0, 7); c.fill();
  c.strokeStyle = '#334155'; c.lineWidth = 1.5; c.stroke();
  const dk = simdi.getMinutes() / 60, sa = (simdi.getHours() % 12 + dk) / 12;
  c.lineWidth = 1.4; c.beginPath(); c.moveTo(sx, sy); c.lineTo(sx + Math.sin(sa * 6.283) * 5, sy - Math.cos(sa * 6.283) * 5); c.stroke();
  c.lineWidth = 0.9; c.beginPath(); c.moveTo(sx, sy); c.lineTo(sx + Math.sin(dk * 6.283) * 7.5, sy - Math.cos(dk * 6.283) * 7.5); c.stroke();
  // raf + kitaplar
  r(c, 262, 14, 46, 2, '#6b4f3a');
  ['#ef4444', '#3b82f6', '#22c55e', '#f59e0b', '#a855f7', '#14b8a6'].forEach((k, i) => r(c, 265 + i * 6, 6 + (i % 2), 4, 8 - (i % 2), k));
  r(c, 262, 28, 46, 2, '#6b4f3a'); r(c, 268, 21, 10, 7, '#fbbf24'); r(c, 284, 23, 16, 5, '#e5e7eb');
}

function bitki(c, x, y, t) {
  r(c, x - 5, y, 10, 9, '#b45309'); r(c, x - 6, y, 12, 2, '#92400e');
  const s = Math.sin(t / 900) > 0.6 ? 1 : 0;
  [[-6, -6], [-3, -10], [0, -13], [3, -9], [6, -5], [-1, -7], [2, -4], [-4, -3]].forEach(([dx, dy], i) =>
    r(c, x + dx + (i % 2 ? s : 0), y + dy, 3, 4, i % 3 ? '#16a34a' : '#22c55e'));
}

function kahveMakinesi(c, x, y, t) {
  r(c, x, y, 16, 22, '#374151'); r(c, x + 2, y + 2, 12, 6, '#111827'); r(c, x + 3, y + 3, 3, 1, (t / 500 | 0) % 2 ? '#ef4444' : '#7f1d1d');
  r(c, x + 5, y + 13, 6, 5, '#f5f5f4'); r(c, x - 2, y + 22, 20, 3, '#4b5563');
}

function karakter(c, x, y, a, t, durum) {
  const calisiyor = durum === 'calisiyor';
  const nefes = !calisiyor && (t / 1400 | 0) % 2 ? 1 : 0;
  const kafa = calisiyor ? ((t / 260 | 0) % 6 === 0 ? 1 : 0) : nefes;
  // sandalye arkası
  r(c, x, y - 15, 14, 13, '#1f2937'); r(c, x + 1, y - 14, 12, 11, '#374151');
  // gövde
  r(c, x + 2, y - 9 + nefes, 10, 9, a.renk); r(c, x + 2, y - 9 + nefes, 10, 1, karistir(a.renk, 0.25, '#ffffff'));
  if (a.id === 'mudur') { r(c, x + 6, y - 8 + nefes, 2, 6, '#dc2626'); r(c, x + 5, y - 9 + nefes, 4, 1, '#f8fafc'); }
  // kafa
  const ky = y - 18 + kafa;
  r(c, x + 3, ky, 8, 8, a.ten || '#f1c27d');
  r(c, x + 3, ky - 1, 8, 3, a.sac || '#222'); r(c, x + 2, ky, 1, 4, a.sac || '#222'); r(c, x + 11, ky, 1, 4, a.sac || '#222');
  if (a.id === 'kreatif') { r(c, x + 2, ky - 2, 10, 2, '#be185d'); r(c, x + 9, ky - 3, 3, 1, '#be185d'); }
  if (a.id === 'tiktok-reklam') { r(c, x + 1, ky + 2, 2, 3, '#e5e7eb'); r(c, x + 11, ky + 2, 2, 3, '#e5e7eb'); r(c, x + 2, ky - 2, 10, 1, '#e5e7eb'); }
  if (a.id === 'analitik') { r(c, x + 4, ky + 3, 3, 2, '#1f2937'); r(c, x + 8, ky + 3, 3, 2, '#1f2937'); r(c, x + 7, ky + 3, 1, 1, '#1f2937'); }
  const goz = calisiyor ? -1 : 0; const kirp = (t / 100 | 0) % 45 === 0;
  const uyku = durum === 'bosta' && geceMi();
  if (uyku) { r(c, x + 4 + goz, ky + 4, 2, 1, '#1f2937'); r(c, x + 8 + goz, ky + 4, 2, 1, '#1f2937'); }
  else if (!kirp && a.id !== 'analitik') { r(c, x + 5 + goz, ky + 3, 1, 2, '#1f2937'); r(c, x + 8 + goz, ky + 3, 1, 2, '#1f2937'); }
  if (durum === 'hata') r(c, x + 5, ky + 6, 4, 1, '#7f1d1d');
}

function ekran(c, x, y, a, t, durum, parlak = false) {
  if (durum === 'calisiyor') {
    r(c, x, y, 12, 10, karistir(a.renk, 0.78));
    const kayma = (t / 180) | 0;
    for (let i = 0; i < 5; i++) {
      const n = kayma + i; const w = 3 + Math.floor(pr(n + a.id.length) * 8);
      r(c, x + 1 + (n % 3 === 0 ? 2 : 0), y + 1 + i * 2, w, 1, i === 4 ? '#ffffff' : karistir(a.renk, 0.1, '#ffffff'));
    }
    if (parlak) { c.fillStyle = rgba(a.renk, 0.16); c.fillRect(x - 8, y - 6, 34, 26); }
  } else if (durum === 'hata') {
    r(c, x, y, 12, 10, (t / 400 | 0) % 2 ? '#7f1d1d' : '#991b1b'); r(c, x + 5, y + 2, 2, 4, '#fff'); r(c, x + 5, y + 7, 2, 1, '#fff');
  } else {
    r(c, x, y, 12, 10, '#0f172a'); r(c, x + 4, y + 3, 4, 4, rgba(a.renk, 0.5));
  }
}

function masa(c, id, a, t, durum, secili) {
  const m = MASALAR[id]; if (!m) return;
  const { x: cx, y: cy } = m; const g = m.buyuk ? 28 : 20;
  if (m.buyuk) { r(c, cx - 40, 41, 80, cy - 21, '#3b2f63'); r(c, cx - 38, 43, 76, cy - 25, '#45387a'); }
  if (secili) { c.strokeStyle = rgba(a.renk, 0.9); c.lineWidth = 1; c.strokeRect(cx - g - 5.5, cy - 27.5, g * 2 + 11, 47); }
  r(c, cx - g, cy + 15, g * 2, 3, 'rgba(0,0,0,.25)');
  karakter(c, cx + 2, cy, a, t, durum);
  // monitör
  r(c, cx - 18, cy - 16, 14, 13, '#111827'); r(c, cx - 12, cy - 3, 2, 3, '#4b5563');
  ekran(c, cx - 17, cy - 15, a, t, durum);
  // masa
  const ust = m.buyuk ? '#7c5a3a' : '#a47148', on = m.buyuk ? '#5c4029' : '#7a5232';
  r(c, cx - g, cy, g * 2, 4, ust); r(c, cx - g, cy + 4, g * 2, 11, on); r(c, cx - g, cy + 4, g * 2, 1, karistir(on, 0.3));
  // klavye + eller
  r(c, cx + 3, cy, 11, 2, '#9ca3af');
  if (durum === 'calisiyor') {
    const f = (t / 120) | 0;
    r(c, cx + 4, cy - 1 + (f % 2), 2, 2, a.ten); r(c, cx + 11, cy - 1 + ((f + 1) % 2), 2, 2, a.ten);
  } else {
    r(c, cx + 4, cy, 2, 1, a.ten); r(c, cx + 11, cy, 2, 1, a.ten);
    // kupa + buhar
    r(c, cx + g - 8, cy - 4, 4, 4, '#f5f5f4'); r(c, cx + g - 4, cy - 3, 1, 2, '#f5f5f4');
    if (!geceMi()) { const b = (t / 350 | 0) % 3; r(c, cx + g - 7 + (b % 2), cy - 6 - b, 1, 1, '#e5e7eb99'); }
  }
  if (m.buyuk) { r(c, cx + 16, cy - 5, 8, 5, '#f8fafc'); r(c, cx + 17, cy - 4, 6, 1, '#94a3b8'); r(c, cx - 26, cy - 6, 5, 6, '#22c55e'); }
  if (id === 'planlayici') { r(c, cx - g + 3, cy - 6, 7, 6, '#f8fafc'); r(c, cx - g + 3, cy - 6, 7, 2, '#ef4444'); r(c, cx - g + 5, cy - 3, 1, 1, '#0ea5e9'); r(c, cx - g + 7, cy - 2, 1, 1, '#0ea5e9'); }
  if (id === 'kreatif') { r(c, cx + 14, cy - 2, 5, 2, '#f472b6'); r(c, cx + 15, cy - 3, 1, 1, '#fde68a'); }
}

export function ciz(c, ajanlar, seciliId, t = performance.now()) {
  const simdi = new Date();
  c.imageSmoothingEnabled = false;
  zemin(c); duvar(c, simdi);
  bitki(c, 12, 160, t); bitki(c, 306, 160, t + 400); bitki(c, 96, 40, t + 800);
  kahveMakinesi(c, 292, 44, t);
  r(c, 14, 44, 10, 18, '#e0f2fe'); r(c, 15, 41, 8, 4, '#7dd3fc'); r(c, 13, 62, 12, 2, '#64748b');
  const sirali = [...ajanlar].sort((a, b) => (MASALAR[a.id]?.y || 0) - (MASALAR[b.id]?.y || 0));
  for (const a of sirali) masa(c, a.id, a, t, a.durum, a.id === seciliId);
  if (geceMi(simdi)) {
    c.fillStyle = 'rgba(10,8,40,.42)'; c.fillRect(0, 0, W, H);
    for (const a of ajanlar) if (a.durum === 'calisiyor' && MASALAR[a.id]) {
      const m = MASALAR[a.id]; ekran(c, m.x - 17, m.y - 15, a, t, a.durum, true);
    }
  }
}
