// Ofisin beyni: ajan durumları, iş kuyruğu, zamanlayıcı, raporlar, sohbet geçmişi ve günlük e-posta.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { KOK, DATA, RAPORLAR, SOHBET, olaylar, ayarlariOku, kalici, kaliciKaydet, bugun, saat, GUNLER } from './core.js';
import { ajanCalistir, ajanAdlariniAyarla } from './claude.js';
import { calismaBitti } from './etkilesim.js';
import { mailGonder, mailHtml } from './mailer.js';

const durum = {};          // id -> { durum, etkinlik, baslangic, tur, sonHata }
const gunluk = [];         // son olaylar
const kuyruk = []; let kuyrukCalisiyor = false;

export const ajanlar = () => ayarlariOku().ajanlar;
export const ajanBul = id => ajanlar().find(a => a.id === id);
ajanAdlariniAyarla(id => ajanBul(id)?.ad || id);

// Ofis MCP sunucusunun ofise bağlanma bilgisi (server.js dinlemeye başlayınca ayarlar)
export const ofisBaglanti = { url: null, jeton: crypto.randomBytes(24).toString('hex') };
// Çalışan ajan oturumları: calisma id -> { id, ajan, ajanAd, etkilesimli, derinlik, ustAd }
export const calismalar = new Map();
// Ofis araçları: ajan kendi listesini config'te "ofisAraclari" ile alır; yoksa varsayılan
const VARSAYILAN_OFIS = ['ajana_sor', 'takvim_oku'];
function d(id) { return (durum[id] ??= { durum: 'bosta', etkinlik: '', baslangic: null, tur: null, sonHata: null, konusuyor: null }); }

function yayinla() { olaylar.emit('durum', ozet()); }
export function kaydet(ajan, metin, tur = 'bilgi') {
  const o = { zaman: Date.now(), ajan, metin, tur };
  gunluk.push(o); if (gunluk.length > 300) gunluk.shift();
  olaylar.emit('gunluk', o);
}
export const gunlukListe = () => gunluk.slice(-120);

function sonrakiCalisma(a, simdi = new Date()) {
  if (a.durduruldu) return 'Durduruldu';
  if (!a.program?.length) return null;
  const s = saat(simdi);
  const sirali = [...a.program].sort();
  const bugunku = sirali.find(p => p > s);
  return bugunku ? `Bugün ${bugunku}` : `Yarın ${sirali[0]}`;
}

export function ozet() {
  return ajanlar().map(a => ({
    id: a.id, ad: a.ad, rol: a.rol, renk: a.renk, sac: a.sac, ten: a.ten, program: a.program || [],
    yazabilir: !!a.yazmaMcp?.length, mailGonderir: !!a.mailGonderir, durduruldu: !!a.durduruldu,
    sonraki: sonrakiCalisma(a), sonRapor: raporlar(a.id, 1)[0] || null, ...d(a.id),
  }));
}

// ---------- raporlar ----------
export function raporKaydet(id, metin) {
  const klasor = path.join(RAPORLAR, bugun()); fs.mkdirSync(klasor, { recursive: true });
  const dosya = path.join(klasor, `${id}-${saat().replace(':', '')}.md`);
  fs.writeFileSync(dosya, metin, 'utf8');
  return dosya;
}
export function raporlar(id, limit = 40) {
  const out = [];
  let gunler = []; try { gunler = fs.readdirSync(RAPORLAR).sort().reverse(); } catch {}
  for (const g of gunler) {
    const dosyalar = fs.readdirSync(path.join(RAPORLAR, g)).filter(f => f.startsWith(id + '-') && f.endsWith('.md')).sort().reverse();
    for (const f of dosyalar) {
      const hm = f.slice(id.length + 1, -3);
      out.push({ yol: path.relative(KOK, path.join(RAPORLAR, g, f)).replace(/\\/g, '/'), tarih: g, saat: `${hm.slice(0, 2)}:${hm.slice(2, 4)}` });
      if (out.length >= limit) return out;
    }
  }
  return out;
}
function raporlarSonra(ms, haric) {
  const out = [];
  let gunler = []; try { gunler = fs.readdirSync(RAPORLAR).sort(); } catch {}
  for (const g of gunler) for (const f of fs.readdirSync(path.join(RAPORLAR, g))) {
    const p = path.join(RAPORLAR, g, f);
    if (f.endsWith('.md') && !f.startsWith(haric + '-') && fs.statSync(p).mtimeMs > ms) out.push({ id: f.replace(/-\d{4}\.md$/, ''), yol: p, metin: fs.readFileSync(p, 'utf8') });
  }
  const sira = ajanlar().map(a => a.id);
  return out.sort((x, y) => sira.indexOf(x.id) - sira.indexOf(y.id));
}

// ---------- sohbet geçmişi ----------
const sohbetYolu = id => path.join(SOHBET, `${id}.json`);
export function sohbet(id) { try { return JSON.parse(fs.readFileSync(sohbetYolu(id), 'utf8')); } catch { return []; } }
function sohbetEkle(id, m) {
  const s = sohbet(id); s.push({ zaman: Date.now(), ...m }); fs.writeFileSync(sohbetYolu(id), JSON.stringify(s.slice(-200), null, 1), 'utf8');
  olaylar.emit('sohbet', { ajan: id, ...s[s.length - 1] });
}
export function yeniSohbet(id) {
  fs.rmSync(sohbetYolu(id), { force: true });
  delete kalici().oturum[id]; kaliciKaydet();
}

// ---------- çalıştırma ----------
function baglam(a, mod) {
  const c = ayarlariOku(); const simdi = new Date();
  const ids = [c.marka.ga4 && `GA4 mülkü: ${c.marka.ga4}`, c.marka.gsc && `Search Console mülkü: ${c.marka.gsc}`, c.marka.metaHesap && `Meta reklam hesabı: ${c.marka.metaHesap}`].filter(Boolean).join(', ');
  return `[Ajan Ofisi] Marka: ${c.marka.ad} (${c.marka.site})${ids ? `. ${ids}` : ''}. Tarih: ${bugun(simdi)} ${GUNLER[simdi.getDay()]}, saat ${saat(simdi)}. ` +
    `Mod: ${mod}. Sen "${a.ad}" ajanısın (${a.rol}).\n\n`;
}

async function calistirIc(a, { mesaj, tur, oturum, etkilesimli = false, derinlik = 0, ustAd = null }) {
  const s = d(a.id);
  Object.assign(s, { durum: 'calisiyor', etkinlik: 'Başlıyor…', baslangic: Date.now(), tur, sonHata: null });
  yayinla(); kaydet(a.id, tur === 'zamanli' ? 'Zamanlanmış kontrol başladı' : tur === 'konusma' ? `${ustAd} ile konuşuyor` : 'Sohbet mesajı işleniyor');
  const calisma = { id: crypto.randomUUID(), ajan: a.id, ajanAd: a.ad, etkilesimli, derinlik, ustAd };
  calismalar.set(calisma.id, calisma);
  let ofisAraclari = a.ofisAraclari || VARSAYILAN_OFIS;
  if (derinlik >= 1) ofisAraclari = ofisAraclari.filter(x => x !== 'ajana_sor'); // zincirleme konuşma yok
  const r = await ajanCalistir({
    ajan: a, mesaj, oturum, calisma: calisma.id, ofisAraclari, izinSor: etkilesimli, ofisBaglanti: ofisBaglanti.url ? ofisBaglanti : null,
    onOlay: o => { if (o.tur === 'etkinlik' && s.etkinlik !== o.metin) { s.etkinlik = o.metin; yayinla(); kaydet(a.id, o.metin, 'etkinlik'); } },
  });
  calismalar.delete(calisma.id); calismaBitti(calisma.id);
  Object.assign(s, { durum: r.hata ? 'hata' : 'bosta', etkinlik: '', baslangic: null, tur: null, sonHata: r.hata || null, konusuyor: null });
  if (r.reddedilen?.length) kaydet(a.id, `İzin verilmeyen araç denemesi: ${r.reddedilen.join(', ')}`, 'uyari');
  kaydet(a.id, r.hata ? `Hata: ${String(r.hata).slice(0, 200)}` : `Bitti${r.sure ? ` (${Math.round(r.sure / 1000)} sn)` : ''}`, r.hata ? 'hata' : 'bilgi');
  yayinla();
  return r;
}

// ---------- ajanlar arası konuşma ----------
const KONUSMA = path.join(DATA, 'konusmalar');
fs.mkdirSync(KONUSMA, { recursive: true });
const konusmaAnahtar = new Map(); // `${calisma}:${hedef}` -> konuşma id
function konusmaOku(id) { try { return JSON.parse(fs.readFileSync(path.join(KONUSMA, `${id}.json`), 'utf8')); } catch { return null; } }
function konusmaYaz(k) { fs.writeFileSync(path.join(KONUSMA, `${k.id}.json`), JSON.stringify(k, null, 1), 'utf8'); }
export function konusmalar(limit = 30) {
  let dosyalar = []; try { dosyalar = fs.readdirSync(KONUSMA).filter(f => f.endsWith('.json')).sort().reverse().slice(0, limit); } catch {}
  return dosyalar.map(f => { const k = konusmaOku(f.slice(0, -5)); return k && { id: k.id, baslangic: k.baslangic, kimden: k.kimden, kime: k.kime, ozet: k.mesajlar[0]?.metin.slice(0, 120), adet: k.mesajlar.length, acik: k.acik }; }).filter(Boolean);
}
export const konusma = id => konusmaOku(String(id).replace(/[^\w-]/g, ''));

export async function ajanaSor(calismaId, hedefId, mesaj) {
  const ust = calismalar.get(calismaId); if (!ust) throw new Error('Çalışma bulunamadı');
  const hedef = ajanBul(hedefId);
  if (!hedef) throw new Error(`"${hedefId}" diye bir ajan yok. Ajanlar: ${ajanlar().map(x => x.id).join(', ')}`);
  if (hedef.id === ust.ajan) throw new Error('Kendine soru soramazsın.');
  if (ust.derinlik >= 1) throw new Error('Başka bir ajanın sorusunu cevaplarken üçüncü bir ajana soru soramazsın.');
  if (d(hedef.id).durum === 'calisiyor') return `${hedef.ad} şu an başka bir iş üzerinde çalışıyor. Bunu kullanıcıya veya raporuna yaz; sonra tekrar sorulabilir.`;
  const anahtar = `${calismaId}:${hedef.id}`;
  let k = konusmaAnahtar.has(anahtar) && konusmaOku(konusmaAnahtar.get(anahtar));
  if (!k) {
    k = { id: `${bugun().replace(/-/g, '')}-${saat().replace(':', '')}-${ust.ajan}-${hedef.id}-${crypto.randomBytes(2).toString('hex')}`, baslangic: Date.now(), kimden: ust.ajan, kime: hedef.id, mesajlar: [], acik: true };
    konusmaAnahtar.set(anahtar, k.id);
  }
  const ekle = m => { k.mesajlar.push({ zaman: Date.now(), ...m }); k.acik = m.kimden === ust.ajan; konusmaYaz(k); olaylar.emit('konusma', { id: k.id, kimden: k.kimden, kime: k.kime, acik: k.acik, mesaj: k.mesajlar.at(-1) }); };
  ekle({ kimden: ust.ajan, metin: mesaj });
  d(ust.ajan).konusuyor = hedef.id; d(hedef.id).konusuyor = ust.ajan; yayinla();
  const r = await calistirIc(hedef, {
    mesaj: baglam(hedef, `ajan sorusu: ${ust.ajanAd} soruyor${ust.etkilesimli ? ' (kullanıcı ofiste, gerekirse değişiklik için onay istenebilir)' : ' (zamanlanmış çalışma, değişiklik yapılamaz)'}`) +
      `${ust.ajanAd} sana yazıyor:\n\n${mesaj}\n\nCevabını doğrudan ${ust.ajanAd}'e yaz; kısa ve işe yarar olsun.`,
    tur: 'konusma', etkilesimli: ust.etkilesimli, derinlik: ust.derinlik + 1, ustAd: ust.ajanAd,
  });
  d(ust.ajan).konusuyor = null; yayinla();
  const cevap = r.hata ? `(${hedef.ad} cevap veremedi: ${r.hata})` : (r.metin || '(boş cevap)');
  ekle({ kimden: hedef.id, metin: cevap });
  return cevap;
}

export async function zamanliCalistir(id) {
  const a = ajanBul(id); if (!a) throw new Error('Ajan yok');
  const st = kalici(); const simdi = new Date();
  let mesaj = baglam(a, 'zamanlanmış kontrol') + (a.gorev || 'Zamanlanmış kontrolünü yap ve raporunu yaz.').replace('{gun}', GUNLER[simdi.getDay()]);
  let kaynak = [];
  if (a.mailGonderir) {
    const once = st.sonMail || (Date.now() - 24 * 3600_000);
    kaynak = raporlarSonra(once, a.id);
    mesaj += kaynak.length
      ? '\n\n' + kaynak.map(k => `===== ${ajanBul(k.id)?.ad || k.id} raporu =====\n${k.metin}`).join('\n\n')
      : '\n\nSon e-postadan beri hiçbir ajan rapor yazmadı. Bunu belirten kısa bir özet yaz.';
  }
  const r = await calistirIc(a, { mesaj, tur: 'zamanli' });
  const rapor = r.hata ? `# ${a.ad} — ${bugun()} ${saat()}\n\n**Çalışma başarısız:** ${r.hata}` : r.metin;
  raporKaydet(a.id, rapor);
  if (a.mailGonderir && ayarlariOku().mail?.aktif) await gunlukMail(rapor, kaynak);
  return r;
}

export async function gunlukMail(ozetMd, kaynak) {
  const c = ayarlariOku();
  const tarih = new Date().toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', weekday: 'long' });
  try {
    await mailGonder({
      konu: `${c.marka.ad} günlük rapor — ${tarih}`,
      html: mailHtml(`${c.marka.ad} · Günlük rapor`, [{ md: ozetMd, renk: '#8b5cf6' }, ...kaynak.map(k => ({ md: k.metin, renk: ajanBul(k.id)?.renk }))]),
      metin: [ozetMd, ...kaynak.map(k => k.metin)].join('\n\n---\n\n'),
    });
    kalici().sonMail = Date.now(); kaliciKaydet();
    kaydet('raporcu', `Günlük e-posta gönderildi → ${c.mail.alici}`);
  } catch (e) {
    d('raporcu').sonHata = `E-posta gönderilemedi: ${e.message}`; yayinla();
    kaydet('raporcu', `E-posta gönderilemedi: ${e.message}`, 'hata');
  }
}

export function kuyrugaEkle(id) {
  if (kuyruk.includes(id) || d(id).durum === 'calisiyor') return false;
  kuyruk.push(id); d(id).etkinlik = 'Sırada bekliyor'; yayinla();
  kuyruguIsle(); return true;
}
async function kuyruguIsle() {
  if (kuyrukCalisiyor) return; kuyrukCalisiyor = true;
  while (kuyruk.length) {
    const id = kuyruk.shift();
    try { await zamanliCalistir(id); } catch (e) { kaydet(id, `Hata: ${e.message}`, 'hata'); }
  }
  kuyrukCalisiyor = false;
}

export async function sor(id, { mesaj, ekler = [] }) {
  const a = ajanBul(id); if (!a) throw new Error('Ajan yok');
  if (d(id).durum === 'calisiyor') throw new Error(`${a.ad} şu an çalışıyor, bitince tekrar deneyin.`);
  const kayitli = [];
  if (ekler.length) {
    const klasor = path.join(KOK, id === 'kreatif' ? 'kreatif/referanslar' : 'ofis/data/ekler'); fs.mkdirSync(klasor, { recursive: true });
    for (const e of ekler) {
      const ad = `${bugun()}-${Date.now() % 100000}-${String(e.ad).replace(/[^\w.\-]+/g, '_').slice(-60)}`;
      fs.writeFileSync(path.join(klasor, ad), Buffer.from(e.veri, 'base64'));
      kayitli.push(path.relative(KOK, path.join(klasor, ad)).replace(/\\/g, '/'));
    }
  }
  sohbetEkle(id, { rol: 'sen', metin: mesaj, ekler: kayitli });
  let tam = baglam(a, 'sohbet (kullanıcı ofiste; değişiklik gerektiren işlemler kullanıcıya onay kartı olarak sorulur)') + mesaj;
  if (kayitli.length) tam += `\n\nEkler (proje köküne göre yol): ${kayitli.join(', ')}`;
  const st = kalici();
  // Arka planda çalışır; sonuç sohbete olay olarak düşer.
  calistirIc(a, { mesaj: tam, tur: 'sohbet', oturum: st.oturum[id], etkilesimli: true }).then(r => {
    if (r.oturum) { st.oturum[id] = r.oturum; kaliciKaydet(); }
    sohbetEkle(id, r.hata ? { rol: 'sistem', metin: `Hata: ${r.hata}` } : { rol: 'ajan', metin: r.metin || '(boş cevap)' });
  });
}

// ---------- zamanlayıcı ----------
export function zamanlayiciBaslat() {
  // Yeni kurulan ofis: bugünün geçmiş saatlerini telafi etme (kullanıcı ayarları yapmadan ajanlar çalışmasın)
  const ilk = kalici();
  if (!ilk.kuruldu) {
    ilk.kuruldu = new Date().toISOString();
    if (!Object.keys(ilk.sonCalisma).length) {
      const g = bugun(), s = saat();
      for (const a of ajanlar()) for (const p of a.program || []) if (p <= s) ilk.sonCalisma[`${a.id}@${p}`] = g;
    }
    kaliciKaydet();
  }
  const tik = () => {
    const simdi = new Date(); const g = bugun(simdi); const s = saat(simdi); const st = kalici();
    for (const a of ajanlar()) for (const p of a.durduruldu ? [] : a.program || []) {
      const anahtar = `${a.id}@${p}`;
      if (st.sonCalisma[anahtar] === g || s < p) continue;
      const [hh, mm] = p.split(':').map(Number);
      const gecikme = (simdi - new Date(simdi.getFullYear(), simdi.getMonth(), simdi.getDate(), hh, mm)) / 3600_000;
      st.sonCalisma[anahtar] = g; kaliciKaydet();
      if (gecikme <= 6) kuyrugaEkle(a.id); else kaydet(a.id, `${p} çalışması kaçırıldı (bilgisayar kapalıydı), atlandı`, 'uyari');
    }
  };
  tik(); setInterval(tik, 20_000);
}
