// Onaylar (ajanların değişiklik istekleri) ve pazarlama takvimi.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DATA, olaylar } from './core.js';

// ---------- onaylar ----------
// Okuma işlemleri kendiliğinden izinlidir; para harcatan, paylaşan, gönderen veya bir şeyi değiştiren her işlem kullanıcıya sorulur.
const OKUMA_YERLESIK = new Set(['Read', 'Glob', 'Grep', 'WebFetch', 'WebSearch', 'ToolSearch', 'Skill', 'TodoWrite', 'Task', 'Agent', 'NotebookRead', 'LS']);
const YAZMA_KELIME = /(^|_)(SEND|CREATE|DELETE|UPDATE|INSERT|PATCH|MODIFY|REMOVE|ADD|POST|PUBLISH|UPLOAD|TRASH|MOVE|REPLY|DRAFT|SHARE|WRITE|SET|EDIT|APPEND|CLEAR|COPY|MERGE|PAUSE|ENABLE|DISABLE|SCHEDULE|INVITE|ARCHIVE)(_|$)/i;
const OKUMA_KELIME = /(GET|LIST|FETCH|SEARCH|QUERY|READ|REPORT|RETRIEVE|DESCRIBE|INSPECT|CHECK|FIND|LOOKUP|COUNT|STATS|ANALYTICS)/i;

function okumaMi(arac, girdi = {}) {
  if (OKUMA_YERLESIK.has(arac)) return true;
  if (!arac.startsWith('mcp__')) return false; // Write, Edit, Bash, PowerShell…
  const kisa = arac.split('__').pop();
  if (/COMPOSIO_MULTI_EXECUTE_TOOL$/.test(kisa)) {
    const sluglar = (girdi.tools || []).map(t => t.tool_slug || '');
    return sluglar.length > 0 && sluglar.every(s => OKUMA_KELIME.test(s) && !YAZMA_KELIME.test(s));
  }
  if (/^COMPOSIO_(SEARCH_TOOLS|GET_TOOL_SCHEMAS|SEARCH_SKILLS)$/.test(kisa)) return true;
  if (/_(read|tools)$/.test(kisa)) return true;                       // meta_ads_read, meta_ads_tools
  if (/^(get|list|search|read|resolve|show|describe|explore|estimate|check|preview|inspect)([-_A-Z]|$)/.test(kisa)) return true;
  if (/^(read_file_content|download_file_content|get_values|get_spreadsheet|takvim_oku)$/.test(kisa)) return true;
  return false;
}

// Onay kartında gösterilecek kısa açıklama
function ozetle(arac, g = {}) {
  const kisa = arac.replace(/^mcp__.+?__/, '');
  const kes = (s, n = 280) => { s = String(s ?? ''); return s.length > n ? s.slice(0, n) + '…' : s; };
  if (/meta_ads_write$/.test(kisa)) return `Meta: ${g.card || ''} → ${g.action || ''}${g.args ? `\n${kes(JSON.stringify(g.args), 400)}` : ''}`;
  if (kisa === 'createScheduledPost' || kisa === 'updateScheduledPost') {
    let info = g.info; try { if (typeof info === 'string') info = JSON.parse(info); } catch {}
    const ag = (info?.providers || []).map(p => p.network).join(', ');
    return `Metricool'da gönderi planla: ${g.date || info?.publicationDate?.dateTime || ''}${ag ? ` · ${ag}` : ''}\n${kes(info?.text)}`;
  }
  if (kisa === 'eposta_gonder') return `E-posta gönder → ${g.alici || 'rapor adresi'}\nKonu: ${kes(g.konu, 120)}\n${kes(g.metin)}`;
  if (/COMPOSIO_MULTI_EXECUTE_TOOL$/.test(kisa)) return `Composio: ${(g.tools || []).map(t => t.tool_slug).join(', ')}\n${kes(JSON.stringify((g.tools || []).map(t => t.arguments)), 400)}`;
  if (arac === 'Bash' || arac === 'PowerShell') return `Komut çalıştır: ${kes(g.command, 400)}`;
  if (arac === 'Write' || arac === 'Edit') return `Dosya ${arac === 'Write' ? 'yaz' : 'değiştir'}: ${g.file_path || ''}`;
  return `${kisa}\n${kes(JSON.stringify(g), 400)}`;
}

const bekleyen = new Map();   // id -> { kart, coz }
const hepIzin = new Set();    // `${calisma}|${arac}`: kullanıcı "bu çalışmada hep izin ver" dedi
const SURE = 30 * 60_000;

export const onaylar = () => [...bekleyen.values()].map(b => b.kart);

// calisma: { id, ajan, ajanAd, ustAd?, etkilesimli }
export async function izinKarar(calisma, arac, girdi) {
  if (okumaMi(arac, girdi) || hepIzin.has(`${calisma.id}|${arac}`)) return { behavior: 'allow', updatedInput: girdi };
  if (!calisma.etkilesimli) return { behavior: 'deny', message: 'Zamanlanmış çalışmada değişiklik yapılamaz. Öneriyi raporuna yaz.' };
  const kart = {
    id: crypto.randomUUID(), zaman: Date.now(), ajan: calisma.ajan, ajanAd: calisma.ajanAd, ustAd: calisma.ustAd || null,
    arac, ozet: ozetle(arac, girdi), girdi: JSON.stringify(girdi, null, 1).slice(0, 4000),
  };
  return new Promise(coz => {
    const zaman = setTimeout(() => karar(kart.id, 'red', 'Kullanıcı 30 dakika içinde cevap vermedi.'), SURE);
    bekleyen.set(kart.id, { kart, calisma, coz: sonuc => { clearTimeout(zaman); coz(sonuc); } });
    olaylar.emit('onay', { tur: 'yeni', kart });
  }).then(k => k === 'red' ? { behavior: 'deny', message: kart.redNot || 'Kullanıcı bu işlemi onaylamadı. Başka yol deneme; durumu kullanıcıya bildir.' }
    : { behavior: 'allow', updatedInput: girdi });
}

// karar: 'onay' | 'hep' | 'red'
export function karar(id, k, not) {
  const b = bekleyen.get(id); if (!b) return false;
  bekleyen.delete(id);
  if (k === 'hep') hepIzin.add(`${b.calisma.id}|${b.kart.arac}`);
  if (k === 'red' && not) b.kart.redNot = `Kullanıcı onaylamadı: ${not}`;
  b.coz(k === 'red' ? 'red' : 'onay');
  olaylar.emit('onay', { tur: 'karar', id, karar: k, kart: b.kart });
  return true;
}

// Çalışma bitince o çalışmanın bekleyen kartlarını kapat
export function calismaBitti(calismaId) {
  for (const [id, b] of bekleyen) if (b.calisma.id === calismaId) karar(id, 'red', 'Ajanın çalışması bitti.');
  for (const k of hepIzin) if (k.startsWith(calismaId + '|')) hepIzin.delete(k);
}

// ---------- pazarlama takvimi ----------
const TAKVIM = path.join(DATA, 'takvim.json');
function takvimDosya() { try { return JSON.parse(fs.readFileSync(TAKVIM, 'utf8')); } catch { return { ogeler: [] }; } }
function takvimYaz(t) { fs.writeFileSync(TAKVIM, JSON.stringify(t, null, 1), 'utf8'); olaylar.emit('takvim', {}); }

export function takvimOku({ baslangic, bitis } = {}) {
  const bas = baslangic || new Date().toLocaleDateString('sv-SE');
  const son = bitis || new Date(Date.now() + 30 * 864e5).toLocaleDateString('sv-SE');
  return takvimDosya().ogeler.filter(o => o.tarih >= bas && o.tarih <= son && o.durum !== 'iptal')
    .sort((a, b) => (a.tarih + (a.saat || '')).localeCompare(b.tarih + (b.saat || '')));
}
export function takvimTumu() { return takvimDosya().ogeler.filter(o => o.durum !== 'iptal'); }

const ALANLAR = ['tarih', 'saat', 'platformlar', 'tur', 'baslik', 'metin', 'gorsel', 'durum', 'not'];
export function takvimKaydet(ogeler, kim) {
  const t = takvimDosya(); const sonuc = [];
  for (const g of ogeler || []) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(g.tarih || '')) throw new Error(`Geçersiz tarih: ${g.tarih}`);
    let o = g.id && t.ogeler.find(x => x.id === g.id);
    if (!o) { o = { id: crypto.randomBytes(4).toString('hex'), olusturan: kim, olusturma: Date.now(), durum: 'taslak' }; t.ogeler.push(o); }
    for (const a of ALANLAR) if (g[a] !== undefined) o[a] = g[a];
    o.guncelleyen = kim; o.guncelleme = Date.now();
    sonuc.push({ id: o.id, tarih: o.tarih, baslik: o.baslik, durum: o.durum });
  }
  takvimYaz(t);
  return sonuc;
}
export function takvimSil(id, kim) {
  const t = takvimDosya(); const o = t.ogeler.find(x => x.id === id);
  if (!o) throw new Error('Öğe yok');
  o.durum = 'iptal'; o.guncelleyen = kim; o.guncelleme = Date.now(); takvimYaz(t);
  return { id, durum: 'iptal' };
}
