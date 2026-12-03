// Yollar, ayarlar (config.json), gizli bilgiler (.env), kalıcı durum (state.json) ve olay yayını.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { EventEmitter } from 'node:events';

// OFIS: uygulama kodu (lib, public). KOK: çalışma klasörü (ajanlar, kriterler, kreatif).
// ISYERI: çalışma klasöründeki ayar/veri yeri (config.json, .env, data). Masaüstü uygulamasında
// AJAN_OFISI_KOK verilir; böylece güncellemeler kurulum klasörünü değiştirse de ayarlar ve veriler korunur.
export const OFIS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const KOK = process.env.AJAN_OFISI_KOK ? path.resolve(process.env.AJAN_OFISI_KOK) : path.resolve(OFIS, '..');
export const ISYERI = path.join(KOK, 'ofis');
export const DATA = path.join(ISYERI, 'data');
export const RAPORLAR = path.join(DATA, 'raporlar');
export const SOHBET = path.join(DATA, 'sohbet');
const CONFIG = path.join(ISYERI, 'config.json');
const ENV = path.join(ISYERI, '.env');
const STATE = path.join(DATA, 'state.json');

for (const d of [DATA, RAPORLAR, SOHBET]) fs.mkdirSync(d, { recursive: true });

export const olaylar = new EventEmitter();
olaylar.setMaxListeners(100);

export function ayarlariOku() { return JSON.parse(fs.readFileSync(CONFIG, 'utf8')); }
export function ayarlariYaz(c) { fs.writeFileSync(CONFIG, JSON.stringify(c, null, 2) + '\n', 'utf8'); }

export function envOku() {
  const out = {};
  if (!fs.existsSync(ENV)) return out;
  for (const satir of fs.readFileSync(ENV, 'utf8').split(/\r?\n/)) {
    const m = satir.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m) out[m[1]] = m[2].replace(/^"(.*)"$/, '$1');
  }
  return out;
}
export function envYaz(guncel) {
  const e = { ...envOku(), ...guncel };
  const metin = Object.entries(e).filter(([, v]) => v !== undefined && v !== '').map(([k, v]) => `${k}=${v}`).join('\n');
  fs.writeFileSync(ENV, metin + '\n', 'utf8');
}

let durumCache = null;
export function kalici() {
  if (!durumCache) {
    try { durumCache = JSON.parse(fs.readFileSync(STATE, 'utf8')); } catch { durumCache = {}; }
    durumCache.sonCalisma ??= {}; durumCache.oturum ??= {}; durumCache.sonMail ??= null;
  }
  return durumCache;
}
export function kaliciKaydet() { fs.writeFileSync(STATE, JSON.stringify(kalici(), null, 2), 'utf8'); }

// Yerel saatle YYYY-MM-DD ve HH:MM
export const bugun = (d = new Date()) => d.toLocaleDateString('sv-SE');
export const saat = (d = new Date()) => d.toTimeString().slice(0, 5);
export const GUNLER = ['Pazar', 'Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi'];

// Proje kökü içinde kalan güvenli yol
export function guvenliYol(rel) {
  const p = path.resolve(KOK, rel);
  if (p !== KOK && !p.startsWith(KOK + path.sep)) return null;
  return p;
}
