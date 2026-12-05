// Ajan Ofisi sunucusu: http://localhost:<port>
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { exec } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { OFIS, KOK, DATA, olaylar, ayarlariOku, ayarlariYaz, envOku, envYaz, guvenliYol } from './lib/core.js';
import { claudeBul, claudeYol, claudeHata, mcpKesfet, mcpSunuculari } from './lib/claude.js';
import { ozet, sor, sohbet, yeniSohbet, raporlar, kuyrugaEkle, zamanlayiciBaslat, gunlukListe, kaydet,
  ofisBaglanti, calismalar, ajanaSor, konusmalar, konusma } from './lib/ofis.js';
import { izinKarar, karar, onaylar, takvimOku, takvimTumu, takvimKaydet, takvimSil } from './lib/etkilesim.js';
import { mailGonder, mailHtml } from './lib/mailer.js';
import { mdHtml } from './lib/markdown.js';

const PUBLIC = path.join(OFIS, 'public');
const TUR = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif',
  '.svg': 'image/svg+xml', '.mp4': 'video/mp4', '.webm': 'video/webm', '.wav': 'audio/wav', '.mp3': 'audio/mpeg', '.md': 'text/plain; charset=utf-8', '.glb': 'model/gltf-binary' };
const DOSYA_IZINLI = ['kreatif', 'ofis/data', 'veri', 'kriterler'];

const json = (res, kod, veri) => { res.writeHead(kod, { 'Content-Type': 'application/json; charset=utf-8' }); res.end(JSON.stringify(veri)); };
const govde = req => new Promise((ok, red) => {
  let b = ''; req.on('data', d => { b += d; if (b.length > 60e6) req.destroy(); });
  req.on('end', () => { try { ok(b ? JSON.parse(b) : {}); } catch (e) { red(e); } });
});

function dosyaGonder(res, p, req) {
  fs.stat(p, (err, st) => {
    if (err || !st.isFile()) { res.writeHead(404); return res.end('Yok'); }
    const tur = TUR[path.extname(p).toLowerCase()] || 'application/octet-stream';
    const aralik = req.headers.range?.match(/bytes=(\d*)-(\d*)/);
    if (aralik) {
      const bas = Number(aralik[1] || 0), son = aralik[2] ? Number(aralik[2]) : st.size - 1;
      res.writeHead(206, { 'Content-Type': tur, 'Content-Range': `bytes ${bas}-${son}/${st.size}`, 'Accept-Ranges': 'bytes', 'Content-Length': son - bas + 1 });
      return fs.createReadStream(p, { start: bas, end: son }).pipe(res);
    }
    res.writeHead(200, { 'Content-Type': tur, 'Content-Length': st.size, 'Cache-Control': 'no-store' });
    fs.createReadStream(p).pipe(res);
  });
}

function ciktilar() {
  const out = []; const kok = path.join(KOK, 'kreatif', 'projeler');
  const gez = (k, derinlik) => {
    let girdiler = []; try { girdiler = fs.readdirSync(k, { withFileTypes: true }); } catch { return; }
    for (const g of girdiler) {
      const p = path.join(k, g.name);
      if (g.isDirectory() && derinlik < 4 && !['node_modules', 'scripts', 'cekimler'].includes(g.name)) gez(p, derinlik + 1);
      else if (/\.(png|jpe?g|mp4|webm|wav)$/i.test(g.name)) out.push({ yol: path.relative(KOK, p).replace(/\\/g, '/'), zaman: fs.statSync(p).mtimeMs });
    }
  };
  gez(kok, 0);
  return out.sort((a, b) => b.zaman - a.zaman).slice(0, 60);
}

function genelDurum() {
  const c = ayarlariOku(); const env = envOku();
  return {
    marka: c.marka, ajanlar: ozet(), claude: { yol: claudeYol(), hata: claudeHata }, mcp: mcpSunuculari,
    mail: { aktif: !!c.mail?.aktif, saglayici: c.mail?.saglayici, alici: c.mail?.alici },
    gizli: { gmail: !!env.GMAIL_APP_PASSWORD, resend: !!env.RESEND_API_KEY },
  };
}

let m0;
const sunucu = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x'); const yol = decodeURIComponent(url.pathname);
  try {
    if (yol === '/api/olaylar') {
      res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' });
      const yaz = (ad, v) => res.write(`event: ${ad}\ndata: ${JSON.stringify(v)}\n\n`);
      yaz('durum', ozet());
      const dinleyiciler = ['durum', 'gunluk', 'sohbet', 'onay', 'konusma', 'takvim'].map(ad => [ad, v => yaz(ad, v)]);
      for (const [ad, f] of dinleyiciler) olaylar.on(ad, f);
      const nabiz = setInterval(() => res.write(': nabiz\n\n'), 25_000);
      req.on('close', () => { clearInterval(nabiz); for (const [ad, f] of dinleyiciler) olaylar.off(ad, f); });
      return;
    }
    if (yol === '/api/durum') return json(res, 200, genelDurum());
    if (yol === '/api/gunluk') return json(res, 200, gunlukListe());
    if (yol === '/api/ciktilar') return json(res, 200, ciktilar());
    if (yol === '/api/yenile' && req.method === 'POST') { claudeBul(); await mcpKesfet(); return json(res, 200, genelDurum()); }

    // ---------- ofis MCP sunucusunun iç uçları (sadece jetonla) ----------
    if (yol.startsWith('/api/ic/')) {
      if (req.headers['x-ofis-jeton'] !== ofisBaglanti.jeton) return json(res, 403, { hata: 'Yetkisiz' });
      const calisma = calismalar.get(req.headers['x-ofis-calisma']);
      if (!calisma) return json(res, 400, { hata: 'Çalışma bulunamadı' });
      const g = req.method === 'POST' ? await govde(req) : {};
      if (yol === '/api/ic/izin') return json(res, 200, await izinKarar(calisma, g.arac, g.girdi));
      if (yol === '/api/ic/sor') return json(res, 200, { cevap: await ajanaSor(calisma.id, g.ajan, g.mesaj) });
      if (yol === '/api/ic/takvim' && req.method === 'GET') return json(res, 200, { ogeler: takvimOku({ baslangic: url.searchParams.get('baslangic'), bitis: url.searchParams.get('bitis') }) });
      if (yol === '/api/ic/takvim') return json(res, 200, { kaydedilen: takvimKaydet(g.ogeler, calisma.ajanAd) });
      if (yol === '/api/ic/takvim-sil') return json(res, 200, takvimSil(g.id, calisma.ajanAd));
      if (yol === '/api/ic/eposta') {
        await mailGonder({ konu: g.konu, alici: g.alici, metin: g.metin, html: mailHtml(g.konu, [{ md: g.metin, renk: '#8b5cf6' }]) });
        kaydet(calisma.ajan, `E-posta gönderildi → ${g.alici || 'rapor adresi'}: ${g.konu}`);
        return json(res, 200, { sonuc: 'E-posta gönderildi.' });
      }
      return json(res, 404, { hata: 'Yok' });
    }

    // ---------- onaylar, konuşmalar, takvim ----------
    if (yol === '/api/onaylar') return json(res, 200, onaylar());
    if ((m0 = yol.match(/^\/api\/onay\/([\w-]+)$/)) && req.method === 'POST') {
      const g = await govde(req);
      return json(res, karar(m0[1], ['onay', 'hep', 'red'].includes(g.karar) ? g.karar : 'red', g.not) ? 200 : 404, { tamam: true });
    }
    if (yol === '/api/konusmalar') return json(res, 200, konusmalar());
    if ((m0 = yol.match(/^\/api\/konusma\/([\w-]+)$/))) return json(res, 200, konusma(m0[1]) || { hata: 'Yok' });
    if (yol === '/api/takvim' && req.method === 'GET') return json(res, 200, takvimTumu());
    if (yol === '/api/takvim' && req.method === 'POST') { const g = await govde(req); return json(res, 200, { kaydedilen: takvimKaydet(g.ogeler, 'Sen') }); }

    let m;
    if ((m = yol.match(/^\/api\/ajan\/([\w-]+)\/(calistir|sor|sohbet|yeni-sohbet|raporlar)$/))) {
      const [, id, is] = m;
      if (is === 'calistir' && req.method === 'POST') return json(res, 200, { sirada: kuyrugaEkle(id) });
      if (is === 'sor' && req.method === 'POST') { await sor(id, await govde(req)); return json(res, 200, { tamam: true }); }
      if (is === 'sohbet') return json(res, 200, sohbet(id));
      if (is === 'yeni-sohbet' && req.method === 'POST') { yeniSohbet(id); return json(res, 200, { tamam: true }); }
      if (is === 'raporlar') return json(res, 200, raporlar(id));
    }
    if (yol === '/api/rapor') {
      const p = guvenliYol(url.searchParams.get('yol') || '');
      if (!p || !p.startsWith(DATA + path.sep)) return json(res, 400, { hata: 'Geçersiz yol' });
      const md = fs.readFileSync(p, 'utf8'); return json(res, 200, { md, html: mdHtml(md) });
    }
    if (yol === '/api/md' && req.method === 'POST') { const { md } = await govde(req); return json(res, 200, { html: mdHtml(md) }); }

    if (yol === '/api/ayarlar' && req.method === 'GET') {
      const c = ayarlariOku();
      return json(res, 200, { marka: c.marka, mail: c.mail, sesPython: c.sesPython, claudePath: c.claudePath,
        program: Object.fromEntries(c.ajanlar.map(a => [a.id, a.program || []])), gizli: genelDurum().gizli });
    }
    if (yol === '/api/ayarlar' && req.method === 'POST') {
      const b = await govde(req); const c = ayarlariOku();
      if (b.marka) c.marka = { ...c.marka, ad: String(b.marka.ad || ''), site: String(b.marka.site || '') };
      if (b.mail) c.mail = { aktif: !!b.mail.aktif, saglayici: b.mail.saglayici === 'resend' ? 'resend' : 'gmail', alici: String(b.mail.alici || ''), gonderen: String(b.mail.gonderen || '') };
      if (typeof b.sesPython === 'string') c.sesPython = b.sesPython;
      if (typeof b.claudePath === 'string') c.claudePath = b.claudePath;
      if (b.program) for (const a of c.ajanlar) if (Array.isArray(b.program[a.id])) a.program = b.program[a.id].filter(s => /^\d{2}:\d{2}$/.test(s)).sort();
      ayarlariYaz(c);
      if (b.gizli) envYaz({ GMAIL_APP_PASSWORD: b.gizli.GMAIL_APP_PASSWORD || undefined, RESEND_API_KEY: b.gizli.RESEND_API_KEY || undefined });
      if (typeof b.claudePath === 'string') claudeBul();
      kaydet('sistem', 'Ayarlar kaydedildi');
      return json(res, 200, genelDurum());
    }
    if (yol === '/api/test-mail' && req.method === 'POST') {
      const c = ayarlariOku();
      try {
        await mailGonder({ konu: `${c.marka.ad} · Ajan Ofisi test e-postası`, metin: 'Test başarılı.',
          html: mailHtml('Test e-postası', [{ md: `E-posta ayarlarınız çalışıyor. Günlük rapor her gün **${(c.ajanlar.find(a => a.mailGonderir)?.program || []).join(', ')}** saatinde bu adrese gelecek.` }]) });
        return json(res, 200, { tamam: true });
      } catch (e) { return json(res, 400, { hata: e.message }); }
    }

    if (yol.startsWith('/dosya/')) {
      const rel = yol.slice(7); const p = guvenliYol(rel);
      if (!p || !DOSYA_IZINLI.some(k => rel.replace(/\\/g, '/').startsWith(k + '/'))) { res.writeHead(403); return res.end('Yasak'); }
      return dosyaGonder(res, p, req);
    }
    if (yol.startsWith('/vendor/three/')) {
      // Önce public/vendor/three (masaüstü paketi), yoksa node_modules/three (geliştirme)
      const rel = yol.slice(14);
      for (const kok of [path.join(PUBLIC, 'vendor', 'three'), path.join(OFIS, 'node_modules', 'three')]) {
        const p = path.join(kok, rel);
        if (!p.startsWith(kok + path.sep) || !/\.js$/.test(p)) { res.writeHead(403); return res.end(); }
        if (fs.existsSync(p)) return dosyaGonder(res, p, req);
      }
      res.writeHead(404); return res.end('Yok');
    }
    if (yol === '/md.js') return dosyaGonder(res, path.join(OFIS, 'lib', 'markdown.js'), req);
    const p = path.join(PUBLIC, yol === '/' ? 'index.html' : yol);
    if (!p.startsWith(PUBLIC)) { res.writeHead(403); return res.end(); }
    return dosyaGonder(res, p, req);
  } catch (e) {
    return json(res, 500, { hata: e.message });
  }
});

// Sunucuyu başlatır. Masaüstü uygulaması bunu içe aktarıp çağırır; BASLAT.bat ise dosyayı doğrudan çalıştırır.
export function sunucuBaslat({ tarayici = true, port } = {}) {
  const c = ayarlariOku();
  const PORT = Number(port || process.env.PORT || c.port || 4747);
  claudeBul();
  return new Promise((ok, red) => {
    sunucu.once('error', red);
    sunucu.listen(PORT, '127.0.0.1', async () => {
      const adres = `http://localhost:${PORT}`;
      ofisBaglanti.url = `http://127.0.0.1:${PORT}`;
      console.log(`
  Ajan Ofisi açık: ${adres}
  Çalışma klasörü: ${KOK}
  Claude: ${claudeYol() || claudeHata}
  Kapatmak için bu pencereyi kapatın.
`);
      if (tarayici) exec(process.platform === 'win32' ? `start "" ${adres}` : `open ${adres}`);
      if (!process.env.OFIS_ZAMANLAYICI_YOK) zamanlayiciBaslat(); // test sunucusunda kapatılabilir
      ok({ adres, port: PORT });
      await mcpKesfet();
      console.log(`  MCP bağlantıları: ${mcpSunuculari.map(m => m.ad).join(', ') || 'bulunamadı'}`);
      olaylar.emit('durum', ozet());
    });
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  sunucuBaslat({ tarayici: !process.argv.includes('--tarayici-yok') }).catch(e => {
    console.error(e.code === 'EADDRINUSE' ? '  Bu port kullanımda: ofis zaten açık olabilir (masaüstü uygulaması veya başka bir pencere).' : e);
    process.exit(1);
  });
}
