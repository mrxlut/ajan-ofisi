import { ciz, MASALAR, W, H, geceMi } from './ofis2d.js';
import { mdHtml } from '/md.js';

const $ = (s, k = document) => k.querySelector(s);
const kac = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const api = async (yol, govde) => {
  const r = await fetch(yol, govde === undefined ? {} : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(govde) });
  const j = await r.json(); if (!r.ok) throw new Error(j.hata || r.statusText); return j;
};
const zamanStr = ms => new Date(ms).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });
const DURUM_AD = { calisiyor: 'Çalışıyor', bosta: 'Boşta', hata: 'Hata', sirada: 'Sırada' };

let genel = null, ajanlar = [], secili = null, sekme = 'sohbet', gunluk = [], ekler = [];
let onayListe = [], takvim = [], konusmaListe = [];
const sonKonusma = {}; // ajan id -> açık konuşma id
const ajan = id => ajanlar.find(a => a.id === id);
const durumu = a => a.durum === 'bosta' && a.etkinlik === 'Sırada bekliyor' ? 'sirada' : a.durum;

// ---------- sahne ----------
const tuval = $('#ofis'); const ctx = tuval.getContext('2d');
let sonKare = 0;
function dongu(t) {
  if (gorunum === '2d' && t - sonKare > 80) { ciz(ctx, ajanlar, secili, t); sonKare = t; }
  requestAnimationFrame(dongu);
}
// ---------- 3D görünüm ----------
let g3 = null, g3Sozu = null, gorunum = localStorage.getItem('gorunum') === '3d' ? '3d' : '2d';
const ucBoyutGuncelle = () => g3?.guncelle(ajanlar, secili, genel?.marka.ad);
async function gorunumSec(v) {
  gorunum = v; localStorage.setItem('gorunum', v);
  $('#g2d').classList.toggle('aktif', v === '2d'); $('#g3d').classList.toggle('aktif', v === '3d');
  $('#sahne').hidden = v === '3d'; $('#sahne3d').hidden = v !== '3d';
  if (v === '3d') {
    try {
      g3Sozu ??= import('./ofis3d.js').then(m => m.ofis3dKur($('#sahne3d'), { secildi: id => sec(id) }));
      g3 = await g3Sozu; $('#sahne3d .yukleniyor')?.remove();
      ucBoyutGuncelle(); if (gorunum === '3d') g3.calistir(true);
    } catch (e) {
      g3Sozu = null; $('#sahne3d .yukleniyor').textContent = `3D yüklenemedi: ${e.message}`; console.error(e);
    }
  } else g3?.calistir(false);
}
$('#g2d').onclick = () => gorunumSec('2d');
$('#g3d').onclick = () => gorunumSec('3d');
$('#sifirla3d').onclick = () => g3?.sifirla();

const yuzde = (v, top) => `${(v / top) * 100}%`;

function katmanKur() {
  const k = $('#katman'); k.innerHTML = '';
  const pano = document.createElement('div'); pano.className = 'pano'; pano.id = 'pano';
  pano.style.left = yuzde(160, W); pano.style.top = yuzde(18.5, H); k.append(pano);
  k.insertAdjacentHTML('beforeend', `<svg class="bag-cizgi" id="bagCizgi" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none"></svg>`);
  for (const a of ajanlar) {
    const m = MASALAR[a.id]; if (!m) continue;
    const g = m.buyuk ? 28 : 20;
    const alan = document.createElement('div'); alan.className = 'alan';
    Object.assign(alan.style, { left: yuzde(m.x - g - 5, W), top: yuzde(m.y - 28, H), width: yuzde(g * 2 + 10, W), height: yuzde(48, H) });
    alan.title = `${a.ad} — ${a.rol}`; alan.onclick = () => sec(a.id);
    const isim = document.createElement('div'); isim.className = 'isim'; isim.id = `isim-${a.id}`;
    Object.assign(isim.style, { left: yuzde(m.x, W), top: yuzde(m.y + 18, H) });
    const balon = document.createElement('div'); balon.className = 'balon'; balon.id = `balon-${a.id}`;
    Object.assign(balon.style, { left: yuzde(m.x + 9, W), top: yuzde(m.y - (m.buyuk ? 19 : 21), H) });
    k.append(alan, isim, balon);
  }
  katmanGuncelle();
}
function katmanGuncelle() {
  const p = $('#pano');
  if (p && genel) {
    const calisan = ajanlar.filter(a => a.durum === 'calisiyor').length;
    p.innerHTML = `${kac(genel.marka.ad)}<small>${calisan ? `${calisan} ajan çalışıyor` : 'Ofis sakin'}</small>`;
  }
  for (const a of ajanlar) {
    const isim = $(`#isim-${a.id}`), balon = $(`#balon-${a.id}`); if (!isim) continue;
    const d = durumu(a);
    isim.innerHTML = `<i class="${d}"></i>${kac(a.ad)}`;
    let metin = '', sinif = 'balon';
    if (d === 'calisiyor') metin = a.etkinlik || 'Çalışıyor…';
    else if (d === 'sirada') metin = 'Sırada bekliyor';
    else if (d === 'hata') { metin = '⚠ Hata oldu, tıklayın'; sinif += ' hata'; }
    else if (geceMi()) { metin = 'z z z'; sinif += ' uyku'; }
    balon.className = sinif; balon.textContent = metin; balon.style.display = metin ? '' : 'none';
  }
  // konuşan ajanlar arasında kesikli çizgi
  const svg = $('#bagCizgi');
  if (svg) {
    const ciftler = new Set(ajanlar.filter(a => a.konusuyor && MASALAR[a.id] && MASALAR[a.konusuyor]).map(a => [a.id, a.konusuyor].sort().join('|')));
    svg.innerHTML = [...ciftler].map(c => {
      const [x, y] = c.split('|'); const a = MASALAR[x], b = MASALAR[y];
      return `<line x1="${a.x}" y1="${a.y - 8}" x2="${b.x}" y2="${b.y - 8}" stroke="${ajanRenk(x)}"/>`;
    }).join('');
  }
  ucBoyutGuncelle();
}

// ---------- üst bar ----------
function ustGuncelle() {
  if (!genel) return;
  $('#markaAd').textContent = genel.marka.ad; document.title = `${genel.marka.ad} · Ajan Ofisi`;
  const cl = $('#claudeDurum');
  cl.textContent = genel.claude.yol ? 'Claude hazır' : 'Claude yok'; cl.className = `cip ${genel.claude.yol ? 'iyi' : 'kotu'}`;
  cl.title = genel.claude.yol || genel.claude.hata || '';
  const mc = $('#mcpDurum'); const n = genel.mcp.length;
  mc.textContent = n ? `${n} bağlantı` : 'Bağlantı yok'; mc.className = `cip ${n ? 'iyi' : 'orta'}`;
  mc.title = n ? genel.mcp.map(m => `${m.ad}: ${m.durum}`).join('\n') : 'Claude Code içinde MCP bağlantısı bulunamadı. Ayarlar → Bağlantıları yenile';
  const ml = $('#mailDurum');
  ml.textContent = genel.mail.aktif ? `E-posta: ${genel.mail.alici}` : 'E-posta kapalı'; ml.className = `cip ${genel.mail.aktif ? 'iyi' : 'orta'}`;
}
setInterval(() => { $('#saat').textContent = new Date().toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' }); }, 1000);

// ---------- panel ----------
function sec(id) { secili = id; sekme = 'sohbet'; ekler = []; panelCiz(); ucBoyutGuncelle(); }

async function panelCiz() {
  const p = $('#panel');
  if (!secili) return genelPanel(p);
  const a = ajan(secili); if (!a) { secili = null; return genelPanel(p); }
  p.innerHTML = `
    <div class="p-bas" id="pBas"></div>
    <div class="sekmeler">
      <button data-s="sohbet" class="${sekme === 'sohbet' ? 'aktif' : ''}">Sohbet</button>
      <button data-s="raporlar" class="${sekme === 'raporlar' ? 'aktif' : ''}">Raporlar</button>
      ${a.id === 'kreatif' ? `<button data-s="ciktilar" class="${sekme === 'ciktilar' ? 'aktif' : ''}">Çıktılar</button>` : ''}
    </div>
    <div class="p-govde" id="pGovde"></div>
    ${sekme === 'sohbet' ? `<div id="onayAlan" class="onay-alan"></div><div class="p-alt">${girisHtml(a)}</div>` : ''}`;
  p.querySelectorAll('.sekmeler button').forEach(b => b.onclick = () => { sekme = b.dataset.s; panelCiz(); });
  basGuncelle();
  if (sekme === 'sohbet') { onayAlanCiz(); await sohbetCiz(); girisBagla(a); }
  else if (sekme === 'raporlar') await raporlarCiz(a);
  else await ciktilarCiz($('#pGovde'));
}

function basGuncelle() {
  const el = $('#pBas'); const a = ajan(secili); if (!el || !a) return;
  const d = durumu(a);
  el.innerHTML = `
    <button class="geri" id="geriBtn">← Ofise dön</button>
    <h2><span class="nokta" style="background:${a.renk}"></span>${kac(a.ad)}</h2>
    <div class="rol">${kac(a.rol)}</div>
    <div class="bilgi">
      <span class="cip ${d === 'calisiyor' ? 'iyi' : d === 'hata' ? 'kotu' : ''}">${DURUM_AD[d]}${d === 'calisiyor' && a.etkinlik ? ` · ${kac(a.etkinlik)}` : ''}</span>
      ${a.durduruldu ? '<span class="cip orta">⏸ Durduruldu</span>' : a.program.length ? `<span class="cip">Program: ${a.program.join(', ')}</span><span class="cip">Sıradaki: ${kac(a.sonraki)}</span>` : '<span class="cip">İstek üzerine</span>'}
      ${a.mailGonderir ? '<span class="cip">✉ E-postayı gönderir</span>' : ''}
    </div>
    ${a.sonHata ? `<div class="mesaj sistem" style="margin-top:10px"><div class="icerik">${kac(a.sonHata).slice(0, 400)}</div></div>` : ''}
    <div class="bilgi">
      ${a.program.length && !a.durduruldu ? `<button class="btn" id="calistirBtn" ${d === 'calisiyor' || d === 'sirada' ? 'disabled' : ''}>▶ Şimdi çalıştır</button>` : ''}
      <button class="btn" id="yeniBtn">Yeni sohbet</button>
    </div>`;
  $('#geriBtn').onclick = () => { secili = null; panelCiz(); ucBoyutGuncelle(); };
  const cb = $('#calistirBtn'); if (cb) cb.onclick = async () => { cb.disabled = true; await api(`/api/ajan/${a.id}/calistir`, {}); };
  $('#yeniBtn').onclick = async () => { await api(`/api/ajan/${a.id}/yeni-sohbet`, {}); if (sekme === 'sohbet') sohbetCiz(); };
  const yz = $('#yaziyor');
  if (yz) {
    yz.style.display = d === 'calisiyor' ? '' : 'none'; $('span', yz).textContent = a.etkinlik || 'Düşünüyor…';
    const kid = a.konusuyor && (sonKonusma[a.id] || sonKonusma[a.konusuyor]);
    let iz = $('.izle', yz);
    if (kid && d === 'calisiyor') { if (!iz) { iz = document.createElement('button'); iz.className = 'link izle'; iz.textContent = 'Konuşmayı izle'; yz.append(iz); } iz.onclick = () => konusmaAc(kid); }
    else iz?.remove();
  }
  const gb = $('#gonderBtn'); if (gb) gb.disabled = d === 'calisiyor';
}

function girisHtml(a) {
  const ph = a.id === 'kreatif' ? 'Ne üretelim? (ör. "Web sitesi hizmetimiz için 15 sn Reels")' : `${a.ad} ajanına sorun…`;
  return `<div class="giris">
    <textarea id="mesajAlan" placeholder="${kac(ph)}"></textarea>
    <div class="ekler" id="ekListe"></div>
    <div class="satir">
      <div style="display:flex;gap:8px;align-items:center">
        <label class="btn" title="Referans / dosya ekle">📎<input type="file" id="dosyaSec" multiple hidden></label>
        <span class="soluk kucuk-yazi">Değişiklikler size onay kartı olarak sorulur.</span>
      </div>
      <button class="btn ana-btn" id="gonderBtn">Gönder</button>
    </div></div>`;
}
function girisBagla(a) {
  const alan = $('#mesajAlan'); const ds = $('#dosyaSec');
  const ekCiz = () => { $('#ekListe').textContent = ekler.length ? `Ekler: ${ekler.map(e => e.ad).join(', ')}` : ''; };
  ds.onchange = async () => {
    for (const f of ds.files) {
      if (f.size > 40e6) { alert(`${f.name} çok büyük (40 MB sınırı).`); continue; }
      const veri = await new Promise(ok => { const fr = new FileReader(); fr.onload = () => ok(String(fr.result).split(',')[1]); fr.readAsDataURL(f); });
      ekler.push({ ad: f.name, veri });
    }
    ds.value = ''; ekCiz();
  };
  const gonder = async () => {
    const mesaj = alan.value.trim(); if (!mesaj && !ekler.length) return;
    $('#gonderBtn').disabled = true;
    try { await api(`/api/ajan/${a.id}/sor`, { mesaj: mesaj || '(ekleri inceleyin)', ekler }); alan.value = ''; ekler = []; ekCiz(); }
    catch (e) { alert(e.message); $('#gonderBtn').disabled = false; }
  };
  $('#gonderBtn').onclick = gonder;
  alan.onkeydown = e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); gonder(); } };
  alan.focus();
}

const MEDYA = /((?:kreatif|ofis\/data|veri)\/[^\s`'"()<>*]+?\.(?:png|jpe?g|webp|gif|mp4|webm|wav))/gi;
function onizleme(metin) {
  const yollar = [...new Set([...String(metin).replace(/\\/g, '/').matchAll(MEDYA)].map(m => m[1]))].slice(0, 6);
  if (!yollar.length) return '';
  return `<div class="onizleme">${yollar.map(y => {
    const u = '/dosya/' + y.split('/').map(encodeURIComponent).join('/');
    if (/\.(mp4|webm)$/i.test(y)) return `<video src="${u}" controls preload="metadata"></video><a href="${u}" target="_blank">${kac(y)}</a>`;
    if (/\.wav$/i.test(y)) return `<audio src="${u}" controls></audio>`;
    return `<a href="${u}" target="_blank"><img src="${u}" alt="${kac(y)}" loading="lazy"></a>`;
  }).join('')}</div>`;
}
function mesajHtml(m, a) {
  const kim = m.rol === 'sen' ? 'Siz' : m.rol === 'sistem' ? 'Sistem' : a.ad;
  const icerik = m.rol === 'ajan' ? mdHtml(m.metin) + onizleme(m.metin) : kac(m.metin).replace(/\n/g, '<br>');
  const ek = m.ekler?.length ? `<div class="ek-etiket">📎 ${m.ekler.map(kac).join(', ')}</div>${onizleme(m.ekler.join(' '))}` : '';
  return `<div class="mesaj ${m.rol}"><div class="kim">${kim} · ${zamanStr(m.zaman)}</div><div class="icerik">${icerik}${ek}</div></div>`;
}
async function sohbetCiz() {
  const a = ajan(secili); const g = $('#pGovde'); if (!g) return;
  const liste = await api(`/api/ajan/${a.id}/sohbet`);
  const karsilama = a.id === 'kreatif'
    ? 'Merhaba! Ne üretmemi istersiniz? Her işte önce sizden <b>referans</b> isteyeceğim; geri kalanını kriter dosyanızdan alırım.'
    : `Merhaba, ben ${kac(a.ad)}. ${kac(a.rol)} işlerine bakıyorum. Bir şey sorabilir ya da raporlarımı okuyabilirsiniz.`;
  g.innerHTML = `${liste.length ? '' : `<div class="mesaj ajan"><div class="icerik">${karsilama}</div></div>`}
    ${liste.map(m => mesajHtml(m, a)).join('')}
    <div class="yaziyor" id="yaziyor" style="display:none"><b></b><span></span></div>`;
  basGuncelle(); g.scrollTop = g.scrollHeight;
}
async function raporlarCiz(a, acik) {
  const g = $('#pGovde'); const liste = await api(`/api/ajan/${a.id}/raporlar`);
  if (!liste.length) { g.innerHTML = `<div class="bos">Henüz rapor yok.${a.program.length ? ` İlk çalışma: ${kac(a.sonraki)}.` : ''}</div>`; return; }
  const sec = acik || liste[0].yol; const r = await api(`/api/rapor?yol=${encodeURIComponent(sec)}`);
  g.innerHTML = `<ul class="liste" style="max-height:170px;overflow:auto">${liste.map(x =>
    `<li data-y="${kac(x.yol)}" style="${x.yol === sec ? 'border-color:var(--mor)' : ''}"><span>${x.tarih}</span><span class="soluk">${x.saat}</span></li>`).join('')}</ul>
    <div class="rapor-goster icerik">${r.html}</div>`;
  g.querySelectorAll('li').forEach(li => li.onclick = () => raporlarCiz(a, li.dataset.y));
}
async function ciktilarCiz(g) {
  const liste = await api('/api/ciktilar');
  if (!liste.length) { g.innerHTML = '<div class="bos">Henüz üretilmiş görsel veya video yok.</div>'; return; }
  g.innerHTML = `<div class="ciktilar">${liste.map(c => {
    const u = '/dosya/' + c.yol.split('/').map(encodeURIComponent).join('/'); const ad = c.yol.split('/').slice(-2).join('/');
    const medya = /\.(mp4|webm)$/i.test(c.yol) ? `<video src="${u}#t=0.5" preload="metadata" muted></video>` : /\.wav$/i.test(c.yol) ? '<div class="bos">🔊</div>' : `<img src="${u}" loading="lazy">`;
    return `<a href="${u}" target="_blank">${medya}<span>${kac(ad)}</span></a>`;
  }).join('')}</div>`;
}

async function genelPanel(p) {
  p.innerHTML = `<div class="p-bas"><h2>Ofis</h2><div class="rol">Ekip, çalışma saatleri ve son hareketler</div></div>
    <div class="p-govde" id="pGovde">
      <div id="onayAlan" class="onay-alan genel"></div>
      <div class="baslik2">Ekip</div><div id="ekipListe"></div>
      <div class="baslik2">Takvim · önümüzdeki 7 gün <button class="link" id="takvimAcLink">Tümünü aç</button></div><div id="takvimOzet"></div>
      <div class="baslik2">Ajan konuşmaları</div><div id="konusmaListe"></div>
      <div class="baslik2">Son hareketler</div><div class="gunluk" id="gunlukListe"></div>
      <div class="baslik2">Kreatif çıktılar</div><div id="ciktiAlan"></div>
    </div>`;
  $('#takvimAcLink').onclick = takvimAc;
  onayAlanCiz(); ekipCiz(); takvimOzetCiz(); konusmaListeCiz(); gunlukCiz(); ciktilarCiz($('#ciktiAlan'));
}
function ekipCiz() {
  const el = $('#ekipListe'); if (!el) return;
  el.innerHTML = ajanlar.map(a => {
    const d = durumu(a);
    return `<div class="ozet-ajan" data-id="${a.id}"><span class="nokta" style="background:${a.renk}"></span>
      <div><div class="ad">${kac(a.ad)}</div><div class="alt">${kac(a.rol)}</div></div>
      <div class="sag"><div style="color:${d === 'calisiyor' ? '#86efac' : d === 'hata' ? '#fca5a5' : ''}">${DURUM_AD[d]}</div>
      <div>${a.sonraki ? kac(a.sonraki) : 'İstek üzerine'}</div></div></div>`;
  }).join('');
  el.querySelectorAll('.ozet-ajan').forEach(x => x.onclick = () => sec(x.dataset.id));
}
function gunlukCiz() {
  const el = $('#gunlukListe'); if (!el) return;
  const ad = id => ajan(id)?.ad || id;
  el.innerHTML = gunluk.length ? gunluk.slice(-40).reverse().map(g =>
    `<div class="${g.tur}"><span class="z">${zamanStr(g.zaman)}</span><span><b>${kac(ad(g.ajan))}</b> ${kac(g.metin)}</span></div>`).join('')
    : '<div class="soluk">Henüz hareket yok.</div>';
}


// ---------- onay kartları ----------
// Ajanların değişiklik istekleri (para harcatan, paylaşan, gönderen işlemler). Müdür panelinde hepsi, diğer ajanlarda kendi istekleri görünür.
function gorunurOnaylar() {
  if (!secili || secili === 'mudur') return onayListe;
  return onayListe.filter(k => k.ajan === secili);
}
function onayKartHtml(k) {
  const kim = k.ustAd ? `${kac(k.ustAd)} → ${kac(k.ajanAd)}` : kac(k.ajanAd);
  return `<div class="onay-kart" data-id="${k.id}">
    <div class="ok-bas"><span class="ok-ikon">🔐</span><b>${kim}</b> onay istiyor <span class="soluk">· ${zamanStr(k.zaman)}</span></div>
    <pre class="ok-ozet">${kac(k.ozet)}</pre>
    <details><summary>Ayrıntı</summary><pre class="ok-girdi">${kac(k.girdi)}</pre></details>
    <input class="ok-not" placeholder="Not (isteğe bağlı, ör. reddetme nedeni)">
    <div class="ok-dugmeler">
      <button class="btn ana-btn" data-k="onay">Onayla</button>
      <button class="btn" data-k="hep" title="Bu çalışma bitene kadar aynı araç için tekrar sorma">Bu iş boyunca hep izin ver</button>
      <button class="btn red-btn" data-k="red">Reddet</button>
    </div></div>`;
}
function onayAlanCiz() {
  const el = $('#onayAlan'); if (!el) return;
  const liste = gorunurOnaylar();
  el.innerHTML = liste.length ? `${!secili ? '<div class="baslik2">Bekleyen onaylar</div>' : ''}${liste.map(onayKartHtml).join('')}` : '';
  el.querySelectorAll('.onay-kart').forEach(kart => kart.querySelectorAll('[data-k]').forEach(b => b.onclick = async () => {
    const k = b.dataset.k;
    if (k === 'hep' && !confirm('Bu ajan bu iş bitene kadar aynı aracı size sormadan kullanabilecek. Devam edilsin mi?')) return;
    kart.querySelectorAll('button').forEach(x => { x.disabled = true; });
    try { await api(`/api/onay/${kart.dataset.id}`, { karar: k, not: $('.ok-not', kart).value.trim() }); }
    catch (e) { alert(e.message); kart.querySelectorAll('button').forEach(x => { x.disabled = false; }); }
  }));
}
function onayCipGuncelle() {
  const c = $('#onayCip'); const n = onayListe.length;
  c.hidden = !n; c.textContent = `● ${n} onay bekliyor`;
}
async function onaylariYenile() {
  try { onayListe = await api('/api/onaylar'); } catch { return; }
  onayCipGuncelle(); onayAlanCiz();
}
$('#onayCip').onclick = () => {
  const ilk = onayListe[0];
  if (ilk && secili && secili !== 'mudur' && ilk.ajan === secili) return $('#onayAlan')?.scrollIntoView({ behavior: 'smooth' });
  mudureSor();
};

// ---------- Müdüre sor ----------
function mudureSor(metin) {
  if (!ajan('mudur')) return;
  if (secili !== 'mudur' || sekme !== 'sohbet') sec('mudur');
  if (gorunum === '3d') g3?.odakla('mudur');
  setTimeout(() => { const al = $('#mesajAlan'); if (al) { if (metin) al.value = metin; al.focus(); } }, 60);
}
$('#mudureSorBtn').onclick = () => mudureSor();
document.addEventListener('keydown', e => {
  if (e.ctrlKey && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'm') { e.preventDefault(); mudureSor(); }
  if (e.key === 'Escape' && !$('#konusmaPencere').hidden && !document.querySelector('dialog[open]')) konusmaKapat();
});

// ---------- ajanlar arası konuşma penceresi ----------
let aktifKonusma = null, kapatilan = new Set();
const ajanAdi = id => ajan(id)?.ad || id;
const ajanRenk = id => ajan(id)?.renk || '#8b5cf6';
async function konusmaAc(id, { kendiliginden = false } = {}) {
  if (kendiliginden && kapatilan.has(id)) return;
  aktifKonusma = id;
  const kp = $('#konusmaPencere'); kp.hidden = false;
  if (!kendiliginden) kp.classList.remove('kucuk');
  await konusmaCiz();
}
async function konusmaCiz() {
  if (!aktifKonusma) return;
  let k; try { k = await api(`/api/konusma/${aktifKonusma}`); } catch { return; }
  if (!k?.id) return;
  $('#kpBaslik').innerHTML = `<span class="nokta" style="background:${ajanRenk(k.kimden)}"></span>${kac(ajanAdi(k.kimden))}
    <span class="soluk">→</span> <span class="nokta" style="background:${ajanRenk(k.kime)}"></span>${kac(ajanAdi(k.kime))}`;
  const g = $('#kpGovde');
  g.innerHTML = k.mesajlar.map(m => `<div class="kp-mesaj ${m.kimden === k.kimden ? 'soran' : 'cevap'}">
      <div class="kim"><span class="nokta" style="background:${ajanRenk(m.kimden)}"></span>${kac(ajanAdi(m.kimden))} · ${zamanStr(m.zaman)}</div>
      <div class="icerik">${mdHtml(m.metin)}${onizleme(m.metin)}</div></div>`).join('');
  g.dataset.acik = k.acik ? '1' : ''; g.dataset.kime = k.kime;
  konusmaAltGuncelle(); g.scrollTop = g.scrollHeight;
}
function konusmaAltGuncelle() {
  const g = $('#kpGovde'), alt = $('#kpAlt'); if (!g || $('#konusmaPencere').hidden) return;
  const hedef = ajan(g.dataset.kime);
  if (g.dataset.acik && hedef) {
    const calisiyor = hedef.durum === 'calisiyor';
    alt.innerHTML = `<span class="yaziyor-nokta"></span><b>${kac(hedef.ad)}</b> ${kac(calisiyor ? (hedef.etkinlik || 'Düşünüyor…') : 'cevap hazırlıyor…')}`;
    alt.hidden = false;
  } else { alt.innerHTML = '<span class="soluk">Konuşma tamamlandı.</span>'; alt.hidden = false; }
}
function konusmaKapat() { if (aktifKonusma) kapatilan.add(aktifKonusma); $('#konusmaPencere').hidden = true; aktifKonusma = null; }
$('#kpKapat').onclick = konusmaKapat;
$('#kpKucult').onclick = () => $('#konusmaPencere').classList.toggle('kucuk');
$('.kp-bas').ondblclick = () => $('#konusmaPencere').classList.toggle('kucuk');
async function konusmaListeCiz() {
  const el = $('#konusmaListe'); if (!el) return;
  try { konusmaListe = await api('/api/konusmalar'); } catch { return; }
  el.innerHTML = konusmaListe.length ? konusmaListe.slice(0, 8).map(k => `<div class="konusma-satir" data-id="${kac(k.id)}">
      <span class="nokta" style="background:${ajanRenk(k.kimden)}"></span><b>${kac(ajanAdi(k.kimden))}</b> → <b>${kac(ajanAdi(k.kime))}</b>
      <span class="soluk">${new Date(k.baslangic).toLocaleString('tr-TR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}${k.acik ? ' · sürüyor' : ''}</span>
      <div class="alt">${kac(k.ozet || '')}</div></div>`).join('')
    : '<div class="soluk">Henüz ajanlar arası konuşma yok. Müdüre bir iş verdiğinizde ilgili ajanla konuşur ve burada görünür.</div>';
  el.querySelectorAll('.konusma-satir').forEach(x => x.onclick = () => { kapatilan.delete(x.dataset.id); konusmaAc(x.dataset.id); });
}

// ---------- pazarlama takvimi ----------
const TK_DURUM = { fikir: 'Fikir', taslak: 'Taslak', 'onay-bekliyor': 'Onay bekliyor', onaylandi: 'Onaylandı', planlandi: 'Planlandı', yayinlandi: 'Yayınlandı', iptal: 'İptal' };
const PLATFORM = { instagram: 'IG', facebook: 'FB', tiktok: 'TT', linkedin: 'in', youtube: 'YT', diger: '•' };
const gunAd = t => new Date(t + 'T12:00:00').toLocaleDateString('tr-TR', { weekday: 'long', day: 'numeric', month: 'long' });
const tarihStr = ms => new Date(ms).toLocaleDateString('sv-SE');
async function takvimYukle() { try { takvim = await api('/api/takvim'); } catch { takvim = []; } }
function takvimOzetCiz() {
  const el = $('#takvimOzet'); if (!el) return;
  const bas = tarihStr(Date.now()), son = tarihStr(Date.now() + 7 * 864e5);
  const l = takvim.filter(o => o.tarih >= bas && o.tarih <= son).sort((a, b) => (a.tarih + (a.saat || '')).localeCompare(b.tarih + (b.saat || '')));
  el.innerHTML = l.length ? l.map(o => `<div class="tk-mini" data-id="${kac(o.id)}"><span class="tk-tarih">${new Date(o.tarih + 'T12:00:00').toLocaleDateString('tr-TR', { weekday: 'short', day: 'numeric' })} ${kac(o.saat || '')}</span>
      <span class="tk-plat">${(o.platformlar || []).map(p => `<i class="p-${p}">${PLATFORM[p] || p}</i>`).join('')}</span>
      <span class="tk-ad">${kac(o.baslik)}</span><span class="tk-durum d-${o.durum}">${TK_DURUM[o.durum] || kac(o.durum)}</span></div>`).join('')
    : `<div class="soluk">Bu hafta için plan yok. <button class="link" id="tkHizli">Planlayıcı'ya planlat</button></div>`;
  el.querySelectorAll('.tk-mini').forEach(x => x.onclick = takvimAc);
  const h = $('#tkHizli'); if (h) h.onclick = planlayiciyaPlanlat;
}
function planlayiciyaPlanlat() {
  $('#takvimDlg').close();
  if (!ajan('planlayici')) return alert('Planlayıcı ajanı bu ofiste yok.');
  sec('planlayici'); if (gorunum === '3d') g3?.odakla('planlayici');
  setTimeout(() => { const al = $('#mesajAlan'); if (al && !al.value) { al.value = 'Önümüzdeki haftanın paylaşım planını hazırla: hangi gün, hangi kanal, ne paylaşacağız? Görsel gerekenleri Kreatif\'e ilet.'; al.focus(); } }, 80);
}
async function takvimAc() { await takvimYukle(); takvimCiz(); if (!$('#takvimDlg').open) $('#takvimDlg').showModal(); }
function takvimCiz() {
  const g = $('#tkGovde'); const ar = $('#tkAralik').value;
  const bugun = tarihStr(Date.now());
  const [bas, son] = ar === 'gecmis' ? [tarihStr(Date.now() - 30 * 864e5), tarihStr(Date.now() - 864e5)] : [bugun, tarihStr(Date.now() + Number(ar) * 864e5)];
  const l = takvim.filter(o => o.tarih >= bas && o.tarih <= son).sort((a, b) => (a.tarih + (a.saat || '')).localeCompare(b.tarih + (b.saat || '')));
  const gunler = {}; for (const o of l) (gunler[o.tarih] ??= []).push(o);
  const ekle = `<form class="tk-ekle" id="tkEkle">
      <input type="date" name="tarih" required value="${bugun}"><input type="time" name="saat" value="10:00">
      <input name="baslik" required placeholder="Yeni öğe: konu (ör. Web tasarım paketi tanıtımı)">
      <select name="platform"><option value="instagram">Instagram</option><option value="facebook">Facebook</option><option value="tiktok">TikTok</option><option value="instagram,facebook">IG + FB</option></select>
      <button class="btn">Ekle</button></form>`;
  g.innerHTML = ekle + (Object.keys(gunler).length ? Object.entries(gunler).map(([t, ogeler]) => `<div class="tk-gun ${t === bugun ? 'bugun' : ''}">
      <div class="tk-gun-ad">${gunAd(t)}${t === bugun ? ' · bugün' : ''}</div>
      ${ogeler.map(o => `<div class="tk-oge" data-id="${kac(o.id)}">
        <div class="tk-satir"><span class="tk-saat">${kac(o.saat || '—')}</span>
          <span class="tk-plat">${(o.platformlar || []).map(p => `<i class="p-${p}">${PLATFORM[p] || p}</i>`).join('')}</span>
          <b class="tk-ad">${kac(o.baslik)}</b>${o.tur ? `<span class="soluk">· ${kac(o.tur)}</span>` : ''}
          <select class="tk-durum-sec d-${o.durum}">${Object.entries(TK_DURUM).filter(([k]) => k !== 'iptal').map(([k, v]) => `<option value="${k}" ${k === o.durum ? 'selected' : ''}>${v}</option>`).join('')}</select>
          <button class="link tk-sil" title="Takvimden kaldır">Kaldır</button></div>
        ${o.metin ? `<details><summary>Metin</summary><div class="tk-metin">${kac(o.metin).replace(/\n/g, '<br>')}</div></details>` : ''}
        ${o.gorsel ? `<div class="tk-gorsel">${onizleme(o.gorsel) || (/^https?:/.test(o.gorsel) ? `<a href="${kac(o.gorsel)}" target="_blank">${kac(o.gorsel)}</a>` : kac(o.gorsel))}</div>` : ''}
        ${o.not ? `<div class="tk-not">📝 ${kac(o.not)}</div>` : ''}
        <div class="tk-kim soluk">${kac(o.guncelleyen || o.olusturan || '')}</div>
      </div>`).join('')}</div>`).join('')
    : '<div class="bos">Bu aralıkta takvimde öğe yok. "Planlayıcı\'ya planlat" ile haftayı toplu planlatabilirsiniz.</div>');
  $('#tkEkle').onsubmit = async e => {
    e.preventDefault(); const f = e.target;
    await api('/api/takvim', { ogeler: [{ tarih: f.tarih.value, saat: f.saat.value, baslik: f.baslik.value.trim(), platformlar: f.platform.value.split(','), durum: 'fikir' }] });
  };
  g.querySelectorAll('.tk-oge').forEach(el => {
    const id = el.dataset.id;
    $('.tk-durum-sec', el).onchange = e => api('/api/takvim', { ogeler: [{ id, tarih: takvim.find(o => o.id === id).tarih, durum: e.target.value }] });
    $('.tk-sil', el).onclick = () => { if (confirm('Bu öğe takvimden kaldırılsın mı? (Hesaplarda planlanmış bir gönderi varsa o ayrıca iptal edilmelidir.)')) api('/api/takvim', { ogeler: [{ id, tarih: takvim.find(o => o.id === id).tarih, durum: 'iptal' }] }); };
  });
}
$('#takvimBtn').onclick = takvimAc;
$('#tkKapat').onclick = () => $('#takvimDlg').close();
$('#tkAralik').onchange = takvimCiz;
$('#tkPlanla').onclick = planlayiciyaPlanlat;

// ---------- ayarlar ----------
const dlg = $('#ayarlar'); const form = $('#ayarForm');
function saglayiciGoster() { form.querySelectorAll('[data-saglayici]').forEach(d => d.style.display = d.dataset.saglayici === form.saglayici.value ? '' : 'none'); }
form.saglayici.onchange = saglayiciGoster;
$('#ayarlarBtn').onclick = async () => {
  const s = await api('/api/ayarlar');
  form.markaAd.value = s.marka.ad; form.markaSite.value = s.marka.site;
  form.mailAktif.checked = !!s.mail.aktif; form.saglayici.value = s.mail.saglayici || 'gmail'; form.alici.value = s.mail.alici || '';
  form.gonderen.value = s.mail.saglayici === 'resend' ? '' : s.mail.gonderen || ''; form.gonderenResend.value = s.mail.saglayici === 'resend' ? s.mail.gonderen || '' : '';
  form.gmailSifre.value = ''; form.gmailSifre.placeholder = s.gizli.gmail ? 'Kayıtlı (değiştirmek için yazın)' : '16 haneli şifre';
  form.resendKey.value = ''; form.resendKey.placeholder = s.gizli.resend ? 'Kayıtlı (değiştirmek için yazın)' : 're_...';
  form.sesPython.value = s.sesPython || ''; form.claudePath.value = s.claudePath || '';
  $('#programAlanlari').innerHTML = ajanlar.map(a => `<label>${kac(a.ad)} <input name="prog-${a.id}" value="${(s.program[a.id] || []).join(', ')}" placeholder="istek üzerine"></label>`).join('');
  $('#ayarMesaj').textContent = ''; saglayiciGoster(); dlg.showModal();
};
$('#kapatBtn').onclick = () => dlg.close();
async function ayarKaydet() {
  const resend = form.saglayici.value === 'resend';
  genel = await api('/api/ayarlar', {
    marka: { ad: form.markaAd.value, site: form.markaSite.value },
    mail: { aktif: form.mailAktif.checked, saglayici: form.saglayici.value, alici: form.alici.value, gonderen: resend ? form.gonderenResend.value : form.gonderen.value },
    sesPython: form.sesPython.value, claudePath: form.claudePath.value,
    program: Object.fromEntries(ajanlar.map(a => [a.id, form[`prog-${a.id}`].value.split(/[,\s]+/).map(x => x.trim()).filter(Boolean).map(x => x.padStart(5, '0'))])),
    gizli: { GMAIL_APP_PASSWORD: form.gmailSifre.value.trim(), RESEND_API_KEY: form.resendKey.value.trim() },
  });
  ajanlar = genel.ajanlar; ustGuncelle(); katmanGuncelle(); if (secili) basGuncelle(); else ekipCiz();
}
form.onsubmit = async e => { e.preventDefault(); try { await ayarKaydet(); $('#ayarMesaj').textContent = 'Kaydedildi ✓'; } catch (x) { $('#ayarMesaj').textContent = x.message; } };
$('#testMailBtn').onclick = async () => {
  $('#ayarMesaj').textContent = 'Kaydediliyor ve gönderiliyor…';
  try { await ayarKaydet(); await api('/api/test-mail', {}); $('#ayarMesaj').textContent = 'Test e-postası gönderildi ✓'; }
  catch (x) { $('#ayarMesaj').textContent = x.message; }
};
$('#yenileBtn').onclick = async () => {
  $('#ayarMesaj').textContent = 'Claude ve bağlantılar aranıyor…';
  genel = await api('/api/yenile', {}); ustGuncelle(); $('#ayarMesaj').textContent = `${genel.mcp.length} bağlantı bulundu.`;
};

// ---------- masaüstü uygulaması: güncellemeler ----------
const GDURUM = { bekliyor: '', denetleniyor: 'Denetleniyor…', guncel: 'Güncelsiniz ✓', var: 'Yeni sürüm var', indiriliyor: 'İndiriliyor…',
  indirildi: 'İndirildi — kurmaya hazır', hata: 'Denetlenemedi' };
function guncellemeCiz(g) {
  if (!g) return;
  $('#gSurum').textContent = `Sürüm v${g.mevcut}`;
  let d = GDURUM[g.durum] || '';
  if (g.surum && ['var', 'indiriliyor', 'indirildi'].includes(g.durum)) d = `${d}: v${g.surum}`;
  if (g.durum === 'indiriliyor') d += ` %${g.yuzde || 0}`;
  if (g.durum === 'hata' && g.hata) d += ` (${g.hata})`;
  $('#gDurum').textContent = d;
  $('#gIlerleme').hidden = g.durum !== 'indiriliyor'; $('#gIlerleme i').style.width = `${g.yuzde || 0}%`;
  $('#gNotlar').hidden = !g.notlar || !['var', 'indiriliyor', 'indirildi'].includes(g.durum); $('#gNotlar').textContent = g.notlar || '';
  $('#gIndir').hidden = g.durum !== 'var'; $('#gKur').hidden = g.durum !== 'indirildi';
  $('#gDenetle').disabled = ['denetleniyor', 'indiriliyor'].includes(g.durum);
  $('#gOtomatik').checked = !!g.otomatik;
  const cip = $('#guncelCip'); cip.hidden = !['var', 'indirildi'].includes(g.durum);
  cip.textContent = g.durum === 'indirildi' ? `⬆ v${g.surum} kurulmaya hazır` : `⬆ v${g.surum} çıktı`;
}
async function masaustuKur() {
  const m = window.masaustu; if (!m) return;
  $('#guncellemeAlani').hidden = false;
  const bilgi = await m.bilgi();
  $('#gIsyeri').textContent = bilgi.isyeri; $('#gAcilis').checked = bilgi.acilis;
  guncellemeCiz(await m.guncelleme.durum()); m.guncelleme.dinle(guncellemeCiz);
  $('#gDenetle').onclick = () => m.guncelleme.denetle();
  $('#gIndir').onclick = () => m.guncelleme.indir();
  $('#gKur').onclick = () => { if (confirm('Uygulama kapanıp yeni sürüm kurulacak ve tekrar açılacak. Çalışan bir ajan varsa işi yarım kalır. Devam edilsin mi?')) m.guncelleme.kur(); };
  $('#gOtomatik').onchange = e => m.guncelleme.otomatik(e.target.checked);
  $('#gAcilis').onchange = e => m.acilis(e.target.checked);
  $('#gIsyeriAc').onclick = () => m.isyeriAc();
  $('#gIsyeriDegistir').onclick = () => { if (confirm('Başka bir çalışma klasörü seçilecek ve uygulama yeniden başlayacak. Mevcut klasördeki dosyalar silinmez. Devam edilsin mi?')) m.isyeriDegistir(); };
  $('#guncelCip').onclick = () => $('#ayarlarBtn').click();
}

// ---------- başlat ----------
async function baslat() {
  genel = await api('/api/durum'); ajanlar = genel.ajanlar; gunluk = await api('/api/gunluk');
  await Promise.all([takvimYukle(), api('/api/onaylar').then(l => { onayListe = l; }).catch(() => {})]); onayCipGuncelle();
  ustGuncelle(); katmanKur(); panelCiz(); requestAnimationFrame(dongu);
  if (gorunum === '3d') gorunumSec('3d');
  const es = new EventSource('/api/olaylar');
  es.addEventListener('durum', e => {
    ajanlar = JSON.parse(e.data); katmanGuncelle(); konusmaAltGuncelle();
    if (secili) basGuncelle(); else ekipCiz();
  });
  es.addEventListener('gunluk', e => { gunluk.push(JSON.parse(e.data)); if (gunluk.length > 200) gunluk.shift(); if (!secili) gunlukCiz(); });
  es.addEventListener('sohbet', e => {
    const m = JSON.parse(e.data);
    if (m.ajan === secili && sekme === 'sohbet') sohbetCiz();
  });
  es.addEventListener('onay', () => onaylariYenile());
  es.addEventListener('konusma', e => {
    const o = JSON.parse(e.data);
    if (o.acik) { sonKonusma[o.kimden] = o.id; sonKonusma[o.kime] = o.id; } else { delete sonKonusma[o.kimden]; delete sonKonusma[o.kime]; }
    if (aktifKonusma === o.id) konusmaCiz();
    else if (o.acik && o.mesaj?.kimden === o.kimden) konusmaAc(o.id, { kendiliginden: true });
    if (!secili) konusmaListeCiz();
    if (secili) basGuncelle();
  });
  es.addEventListener('takvim', async () => { await takvimYukle(); if ($('#takvimDlg').open) takvimCiz(); if (!secili) takvimOzetCiz(); });
  es.onopen = () => onaylariYenile(); // yeniden bağlanınca kaçırılan onayları al
  const tazele = async () => { try { genel = await api('/api/durum'); ustGuncelle(); } catch {} };
  setTimeout(tazele, 8000); setTimeout(tazele, 20000); setInterval(tazele, 60_000);
}
baslat();
masaustuKur();
