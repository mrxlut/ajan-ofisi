// Ofis MCP sunucusu (stdio). Claude Code her ajan çalışmasında bunu başlatır; araçlar ofis sunucusuna HTTP ile bağlanır.
//   izin_iste      : Claude'un izin sorusu (--permission-prompt-tool). Okuma araçlarına izin verir, değişiklikleri kullanıcıya sorar.
//   ajana_sor      : Başka bir ajana soru sorar, cevabını bekler. Konuşma ofiste ayrı bir sohbet olarak görünür.
//   takvim_oku / takvim_kaydet / takvim_sil : Pazarlama takvimi (ofis/data/takvim.json).
//   eposta_gonder  : Ofisin e-posta ayarıyla e-posta gönderir (her zaman kullanıcı onayı ister).
// Ortam: OFIS_URL, OFIS_JETON, OFIS_AJAN, OFIS_CALISMA, OFIS_ARACLAR (virgüllü liste)
import readline from 'node:readline';
import http from 'node:http';

const URL_ = process.env.OFIS_URL, JETON = process.env.OFIS_JETON, AJAN = process.env.OFIS_AJAN, CALISMA = process.env.OFIS_CALISMA;
const ACIK = new Set((process.env.OFIS_ARACLAR || '').split(',').filter(Boolean));

// fetch yerine http: onay ve ajan cevabı dakikalarca sürebilir, fetch'in 5 dakikalık başlık zaman aşımı buna yetmez.
function ofis(yol, govde) {
  return new Promise((ok, red) => {
    const veri = govde ? JSON.stringify(govde) : null;
    const istek = http.request(URL_ + yol, {
      method: govde ? 'POST' : 'GET',
      headers: { 'Content-Type': 'application/json', 'X-Ofis-Jeton': JETON, 'X-Ofis-Ajan': AJAN, 'X-Ofis-Calisma': CALISMA, ...(veri ? { 'Content-Length': Buffer.byteLength(veri) } : {}) },
    }, cevap => {
      let b = ''; cevap.setEncoding('utf8'); cevap.on('data', d => { b += d; });
      cevap.on('end', () => {
        let j = {}; try { j = JSON.parse(b); } catch {}
        if (cevap.statusCode >= 400) red(new Error(j.hata || `Ofis hatası ${cevap.statusCode}`)); else ok(j);
      });
    });
    istek.on('error', red);
    if (veri) istek.write(veri);
    istek.end();
  });
}

const TAKVIM_OGE = {
  type: 'object',
  properties: {
    id: { type: 'string', description: 'Var olan öğeyi güncellemek için id; yeni öğede boş bırak' },
    tarih: { type: 'string', description: 'YYYY-MM-DD' },
    saat: { type: 'string', description: 'HH:MM (yerel saat)' },
    platformlar: { type: 'array', items: { type: 'string', enum: ['instagram', 'facebook', 'tiktok', 'linkedin', 'youtube', 'diger'] } },
    tur: { type: 'string', description: 'gönderi, reels, hikaye, carousel, reklam, kampanya…' },
    baslik: { type: 'string', description: 'Kısa başlık / konu' },
    metin: { type: 'string', description: 'Paylaşım metni (caption), hashtag dahil' },
    gorsel: { type: 'string', description: 'Görsel/video yolu (proje köküne göre) veya https bağlantısı; yoksa boş' },
    durum: { type: 'string', enum: ['fikir', 'taslak', 'onay-bekliyor', 'onaylandi', 'planlandi', 'yayinlandi', 'iptal'] },
    not: { type: 'string', description: 'Ekip notu: kim ne hazırlayacak, Metricool linki vb.' },
  },
  required: ['tarih', 'baslik'],
};

const ARACLAR = [
  {
    name: 'izin_iste',
    description: 'Ofisin izin kontrolü (Claude Code tarafından otomatik çağrılır; elle çağırma).',
    inputSchema: { type: 'object', properties: { tool_name: { type: 'string' }, input: { type: 'object' }, tool_use_id: { type: 'string' } }, required: ['tool_name'] },
  },
  {
    name: 'ajana_sor',
    description: 'Ofisteki başka bir ajana soru sor veya iş ver; cevabını bekler. Konuşma kullanıcıya ayrı bir sohbet penceresinde görünür. '
      + 'Ajanlar: mudur, kreatif, meta-reklam, tiktok-reklam, analitik, raporcu, planlayici. Kısa, net ve tek konulu yaz; gereken bilgiyi mesaja koy.',
    inputSchema: { type: 'object', properties: { ajan: { type: 'string', description: 'Ajan kimliği, ör. kreatif' }, mesaj: { type: 'string' } }, required: ['ajan', 'mesaj'] },
  },
  {
    name: 'takvim_oku',
    description: 'Pazarlama takvimini okur. Tarih aralığı verilmezse bugünden itibaren 30 gün.',
    inputSchema: { type: 'object', properties: { baslangic: { type: 'string', description: 'YYYY-MM-DD' }, bitis: { type: 'string', description: 'YYYY-MM-DD' } } },
  },
  {
    name: 'takvim_kaydet',
    description: 'Pazarlama takvimine öğe ekler veya günceller (id verilirse günceller). Bu sadece ofisin kendi takvimidir; hiçbir hesapta paylaşım yapmaz.',
    inputSchema: { type: 'object', properties: { ogeler: { type: 'array', items: TAKVIM_OGE } }, required: ['ogeler'] },
  },
  {
    name: 'takvim_sil',
    description: 'Takvimden bir öğeyi kaldırır (iptal edilmiş olarak işaretler).',
    inputSchema: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] },
  },
  {
    name: 'eposta_gonder',
    description: 'Ofisin e-posta ayarıyla (Ayarlar → Günlük e-posta) e-posta gönderir. Her gönderim kullanıcı onayı ister. Alıcı verilmezse kullanıcının rapor adresine gider.',
    inputSchema: { type: 'object', properties: { konu: { type: 'string' }, metin: { type: 'string', description: 'Markdown destekli e-posta metni' }, alici: { type: 'string' } }, required: ['konu', 'metin'] },
  },
].filter(a => ACIK.has(a.name));

async function aracCalistir(ad, g) {
  switch (ad) {
    case 'izin_iste': return JSON.stringify(await ofis('/api/ic/izin', { arac: g.tool_name, girdi: g.input || {} }));
    case 'ajana_sor': return (await ofis('/api/ic/sor', { ajan: g.ajan, mesaj: g.mesaj })).cevap;
    case 'takvim_oku': return JSON.stringify((await ofis(`/api/ic/takvim?baslangic=${g.baslangic || ''}&bitis=${g.bitis || ''}`)).ogeler, null, 1);
    case 'takvim_kaydet': return JSON.stringify(await ofis('/api/ic/takvim', { ogeler: g.ogeler }));
    case 'takvim_sil': return JSON.stringify(await ofis('/api/ic/takvim-sil', { id: g.id }));
    case 'eposta_gonder': return (await ofis('/api/ic/eposta', g)).sonuc;
    default: throw new Error(`Bilinmeyen araç: ${ad}`);
  }
}

const yaz = o => process.stdout.write(JSON.stringify(o) + '\n');
const rl = readline.createInterface({ input: process.stdin });
rl.on('line', async satir => {
  let m; try { m = JSON.parse(satir); } catch { return; }
  if (m.id === undefined) return; // bildirim
  const cevap = sonuc => yaz({ jsonrpc: '2.0', id: m.id, result: sonuc });
  try {
    if (m.method === 'initialize') return cevap({ protocolVersion: m.params?.protocolVersion || '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'ofis', version: '1.0.0' } });
    if (m.method === 'tools/list') return cevap({ tools: ARACLAR });
    if (m.method === 'ping') return cevap({});
    if (m.method === 'tools/call') {
      const { name, arguments: g = {} } = m.params;
      if (!ACIK.has(name)) return cevap({ content: [{ type: 'text', text: 'Bu araç bu ajana kapalı.' }], isError: true });
      try { return cevap({ content: [{ type: 'text', text: String(await aracCalistir(name, g)) }] }); }
      catch (e) {
        if (name === 'izin_iste') return cevap({ content: [{ type: 'text', text: JSON.stringify({ behavior: 'deny', message: `İzin alınamadı: ${e.message}` }) }] });
        return cevap({ content: [{ type: 'text', text: `Hata: ${e.message}` }], isError: true });
      }
    }
    yaz({ jsonrpc: '2.0', id: m.id, error: { code: -32601, message: 'Yok: ' + m.method } });
  } catch (e) { yaz({ jsonrpc: '2.0', id: m.id, error: { code: -32603, message: e.message } }); }
});
