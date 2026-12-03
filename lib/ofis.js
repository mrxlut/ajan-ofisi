// Ofisin beyni: ajan durumları, iş kuyruğu, zamanlayıcı, raporlar, sohbet geçmişi ve günlük e-posta.
import fs from 'node:fs';
import path from 'node:path';
import { KOK, RAPORLAR, SOHBET, olaylar, ayarlariOku, kalici, kaliciKaydet, bugun, saat, GUNLER } from './core.js';
import { ajanCalistir } from './claude.js';
import { mailGonder, mailHtml } from './mailer.js';

const durum = {};          // id -> { durum, etkinlik, baslangic, tur, sonHata }
const gunluk = [];         // son olaylar
const kuyruk = []; let kuyrukCalisiyor = false;

export const ajanlar = () => ayarlariOku().ajanlar;
const ajanBul = id => ajanlar().find(a => a.id === id);
function d(id) { return (durum[id] ??= { durum: 'bosta', etkinlik: '', baslangic: null, tur: null, sonHata: null }); }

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

async function calistirIc(a, { mesaj, tur, oturum, yazmaIzni }) {
  const s = d(a.id);
  Object.assign(s, { durum: 'calisiyor', etkinlik: 'Başlıyor…', baslangic: Date.now(), tur, sonHata: null });
  yayinla(); kaydet(a.id, tur === 'zamanli' ? 'Zamanlanmış kontrol başladı' : 'Sohbet mesajı işleniyor');
  const r = await ajanCalistir({
    ajan: a, mesaj, oturum, yazmaIzni,
    onOlay: o => { if (o.tur === 'etkinlik' && s.etkinlik !== o.metin) { s.etkinlik = o.metin; yayinla(); kaydet(a.id, o.metin, 'etkinlik'); } },
  });
  Object.assign(s, { durum: r.hata ? 'hata' : 'bosta', etkinlik: '', baslangic: null, tur: null, sonHata: r.hata || null });
  if (r.reddedilen?.length) kaydet(a.id, `İzin verilmeyen araç denemesi: ${r.reddedilen.join(', ')}`, 'uyari');
  kaydet(a.id, r.hata ? `Hata: ${String(r.hata).slice(0, 200)}` : `Bitti${r.sure ? ` (${Math.round(r.sure / 1000)} sn)` : ''}`, r.hata ? 'hata' : 'bilgi');
  yayinla();
  return r;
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

export async function sor(id, { mesaj, ekler = [], yazmaIzni = false }) {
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
  let tam = baglam(a, yazmaIzni ? 'sohbet (kullanıcı DEĞİŞİKLİK İZNİ verdi; yine de yapacağın değişikliği önce net yaz)' : 'sohbet (salt okuma)') + mesaj;
  if (kayitli.length) tam += `\n\nEkler (proje köküne göre yol): ${kayitli.join(', ')}`;
  const st = kalici();
  // Arka planda çalışır; sonuç sohbete olay olarak düşer.
  calistirIc(a, { mesaj: tam, tur: 'sohbet', oturum: st.oturum[id], yazmaIzni }).then(r => {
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
