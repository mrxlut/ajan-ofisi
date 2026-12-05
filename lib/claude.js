// Claude Code CLI'yi bulur, bağlı MCP sunucularını keşfeder ve ajanları başsız (-p) çalıştırır.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process';
import { KOK, OFIS, DATA, ayarlariOku } from './core.js';

let claudeYolu = null;
export let mcpSunuculari = [];   // [{ ad, onek, durum }]
export let claudeHata = null;

function adaylar() {
  const out = [];
  const c = ayarlariOku().claudePath;
  if (c) out.push(c);
  try {
    const w = execFileSync(process.platform === 'win32' ? 'where' : 'which', ['claude'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
    const satirlar = w.split(/\r?\n/).filter(Boolean);
    if (process.platform === 'win32') out.push(...satirlar.filter(s => /\.exe$/i.test(s)), ...satirlar.filter(s => /\.cmd$/i.test(s)));
    else out.push(...satirlar);
  } catch {}
  out.push(path.join(os.homedir(), '.local', 'bin', process.platform === 'win32' ? 'claude.exe' : 'claude'));
  if (process.env.APPDATA) out.push(path.join(process.env.APPDATA, 'npm', 'claude.cmd'));
  // Claude masaüstü uygulamasının içindeki CLI (Windows)
  const la = process.env.LOCALAPPDATA;
  if (la) {
    const kok = path.join(la, 'Claude-Data');
    try {
      for (const d of fs.readdirSync(kok)) {
        const cc = path.join(kok, d, 'claude-code');
        if (!fs.existsSync(cc)) continue;
        const surumler = fs.readdirSync(cc).sort((a, b) => b.localeCompare(a, undefined, { numeric: true }));
        for (const s of surumler) for (const h of fs.readdirSync(path.join(cc, s))) out.push(path.join(cc, s, h, 'claude.exe'));
      }
    } catch {}
  }
  return out;
}

export function claudeBul() {
  claudeYolu = adaylar().find(p => { try { return fs.statSync(p).isFile(); } catch { return false; } }) || null;
  claudeHata = claudeYolu ? null : 'Claude Code bulunamadı. Kurulum: npm install -g @anthropic-ai/claude-code, sonra terminalde "claude" yazıp giriş yapın.';
  return claudeYolu;
}
export const claudeYol = () => claudeYolu;

function tirnak(a) { return /[\s"&|<>^,]/.test(a) ? `"${a.replace(/"/g, '""')}"` : a; }
function baslat(args, opts) {
  if (/\.(cmd|bat)$/i.test(claudeYolu)) {
    return spawn('cmd.exe', ['/d', '/s', '/c', `"${[claudeYolu, ...args].map(tirnak).join(' ')}"`], { ...opts, windowsVerbatimArguments: true });
  }
  return spawn(claudeYolu, args, opts);
}

let kesifSozu = null;
export function mcpKesfet() {
  kesifSozu = mcpKesfetIc();
  return kesifSozu;
}
function mcpKesfetIc() {
  return new Promise(resolve => {
    if (!claudeYolu) return resolve([]);
    const p = baslat(['mcp', 'list'], { cwd: KOK, windowsHide: true });
    let out = '';
    p.stdout.on('data', d => out += d); p.stderr.on('data', d => out += d);
    const t = setTimeout(() => p.kill(), 90_000);
    p.on('error', e => { out += String(e); });
    p.on('close', () => {
      clearTimeout(t);
      mcpSunuculari = out.split(/\r?\n/).map(s => s.match(/^(.+?):\s.*\s-\s(.*)$/)).filter(Boolean).map(m => ({
        ad: m[1].trim(), onek: 'mcp__' + m[1].trim().replace(/[^A-Za-z0-9_-]/g, '_'), durum: m[2].trim(),
      }));
      resolve(mcpSunuculari);
    });
  });
}

// Araç sonekini (ör. meta_ads_read) bulunan her MCP sunucusu için tam ada çevirir.
function mcpGenislet(sonekler) {
  const out = [];
  for (const s of sonekler) for (const m of mcpSunuculari) out.push(`${m.onek}__${s}`);
  return out;
}

const ETIKET = [
  [/meta_ads_read/, 'Meta verisini okuyor'], [/meta_ads_tools/, 'Meta araçlarına bakıyor'], [/meta_ads_write/, 'Meta hesabında değişiklik yapıyor'],
  [/COMPOSIO_SEARCH/, 'Bağlantı arıyor'], [/COMPOSIO_MULTI_EXECUTE/, 'Google/TikTok verisini çekiyor'], [/COMPOSIO/, 'Composio'],
  [/^Read$/, 'Dosya okuyor'], [/^(Write|Edit)$/, 'Dosya yazıyor'], [/^(Glob|Grep)$/, 'Dosya arıyor'], [/^Bash$/, 'Komut çalıştırıyor'],
  [/^WebFetch$/, 'Web sayfası okuyor'], [/^(Task|Agent)$/, 'Yardımcı ajan çağırdı'],
  [/^takvim_oku$/, 'Takvime bakıyor'], [/^takvim_(kaydet|sil)$/, 'Takvimi güncelliyor'], [/^eposta_gonder$/, 'E-posta gönderiyor'],
  [/^getScheduledPosts$/, 'Metricool planına bakıyor'], [/^createScheduledPost$/, 'Metricool üzerinden gönderi planlıyor'], [/^get/, 'Metricool verisi okuyor'],
];
let AJAN_ADI = id => id || 'ajan';
export function ajanAdlariniAyarla(f) { AJAN_ADI = f; }
export function etkinlikEtiketi(ad, girdi = {}) {
  if (ad === 'Skill') return `Skill: ${girdi.skill || girdi.name || ''}`.trim();
  if (ad === 'Bash' && girdi.description) return `Komut: ${String(girdi.description).slice(0, 60)}`;
  if (/ajana_sor$/.test(ad)) return `${AJAN_ADI(girdi.ajan)} ile konuşuyor`;
  const kisa = ad.replace(/^mcp__.+?__/, '');
  for (const [re, e] of ETIKET) if (re.test(kisa)) return e;
  return kisa;
}

// Bir ajanı çalıştırır. onOlay({tur:'etkinlik'|'metin', ...}) ile canlı bilgi verir.
export async function ajanCalistir(girdi) {
  // Bağlantı listesi okunmadan çalışırsa MCP araçlarına izin verilemez: önce keşfin bitmesini bekle.
  if (!mcpSunuculari.length) { if (!kesifSozu) mcpKesfet(); await kesifSozu; }
  return ajanCalistirIc(girdi);
}
// Ofis MCP sunucusunun başlatma yapılandırması. Masaüstü uygulamasında node yoktur: Electron, ELECTRON_RUN_AS_NODE ile node gibi çalışır.
function ofisMcpDosyasi(calisma, ajanId, araclar, ofisBaglanti) {
  const betik = path.join(OFIS, 'lib', 'mcp-ofis.js').replace(`app.asar${path.sep}`, `app.asar.unpacked${path.sep}`);
  const env = { OFIS_URL: ofisBaglanti.url, OFIS_JETON: ofisBaglanti.jeton, OFIS_AJAN: ajanId, OFIS_CALISMA: calisma, OFIS_ARACLAR: araclar.join(',') };
  if (process.versions.electron) env.ELECTRON_RUN_AS_NODE = '1';
  const klasor = path.join(DATA, 'gecici'); fs.mkdirSync(klasor, { recursive: true });
  const dosya = path.join(klasor, `mcp-${calisma}.json`);
  fs.writeFileSync(dosya, JSON.stringify({ mcpServers: { ofis: { type: 'stdio', command: process.execPath, args: [betik], env } } }));
  return dosya;
}

function ajanCalistirIc({ ajan, mesaj, oturum, calisma, ofisAraclari = [], izinSor = false, ofisBaglanti, onOlay = () => {} }) {
  return new Promise(resolve => {
    if (!claudeYolu && !claudeBul()) return resolve({ hata: claudeHata, metin: '' });
    const c = ayarlariOku();
    // Önceden izinli araçlar. Geri kalanı: kullanıcı ofisteyse izin_iste'ye (okuma → izin, değişiklik → onay kartı), değilse otomatik ret.
    const onIzinli = ofisAraclari.filter(a => !['izin_iste', 'eposta_gonder'].includes(a)).map(a => `mcp__ofis__${a}`);
    const izinli = [...(ajan.araclar || []), ...mcpGenislet(ajan.mcp || []), ...onIzinli];
    const args = ['-p', '--output-format', 'stream-json', '--verbose', '--agent', ajan.id];
    if (oturum) args.push('--resume', oturum);
    if (izinli.length) args.push('--allowedTools', izinli.join(','));
    if (ajan.izinModu) args.push('--permission-mode', ajan.izinModu);
    let mcpDosya = null;
    if (ofisBaglanti && ofisAraclari.length) {
      const araclar = izinSor ? [...ofisAraclari, 'izin_iste'] : ofisAraclari;
      mcpDosya = ofisMcpDosyasi(calisma, ajan.id, araclar, ofisBaglanti);
      args.push('--mcp-config', mcpDosya);
      if (izinSor) args.push('--permission-prompt-tool', 'mcp__ofis__izin_iste');
    }
    const env = { ...process.env, SES_PYTHON: c.sesPython || '', AJAN_OFISI: '1', MCP_TOOL_TIMEOUT: String(60 * 60_000) };
    const p = baslat(args, { cwd: KOK, env, windowsHide: true });
    let tampon = '', sonuc = null, oturumId = oturum || null, hataMetni = '', sonMetin = '';
    const reddedilen = [];
    const zaman = setTimeout(() => { p.kill(); hataMetni = `Zaman aşımı (${c.zamanAsimiDk || 45} dk)`; }, (c.zamanAsimiDk || 45) * 60_000);
    p.stdout.on('data', d => {
      tampon += d;
      let i;
      while ((i = tampon.indexOf('\n')) >= 0) {
        const satir = tampon.slice(0, i).trim(); tampon = tampon.slice(i + 1);
        if (!satir) continue;
        let o; try { o = JSON.parse(satir); } catch { continue; }
        if (o.session_id) oturumId = o.session_id;
        if (o.type === 'assistant' && o.message?.content && !o.parent_tool_use_id) {
          for (const b of o.message.content) {
            if (b.type === 'tool_use') onOlay({ tur: 'etkinlik', metin: etkinlikEtiketi(b.name, b.input) });
            else if (b.type === 'text' && b.text.trim()) { sonMetin = b.text; onOlay({ tur: 'etkinlik', metin: 'Yazıyor…' }); }
          }
        }
        if (o.type === 'result') {
          sonuc = o;
          for (const r of o.permission_denials || []) reddedilen.push(r.tool_name);
        }
      }
    });
    p.stderr.on('data', d => { hataMetni += d; });
    p.on('error', e => { hataMetni += String(e); });
    p.on('close', kod => {
      clearTimeout(zaman);
      if (mcpDosya) fs.rm(mcpDosya, { force: true }, () => {});
      const metin = (sonuc?.result ?? sonMetin ?? '').trim();
      let hata = sonuc?.is_error || (!sonuc && kod !== 0) ? (metin || hataMetni.trim().slice(-800) || `Çıkış kodu ${kod}`) : null;
      if (/not logged in|please run \/login|invalid api key/i.test(`${metin} ${hataMetni}`)) {
        hata = 'Claude Code\'a giriş yapılmamış. Bir terminalde "claude" yazın, açılan ekranda /login ile Claude hesabınıza girin, sonra tekrar deneyin.';
      } else if (/usage limit|rate limit|limit reached/i.test(`${metin} ${hataMetni}`)) {
        hata = 'Claude kullanım limitine ulaşıldı. Limit yenilenince ajan bir sonraki programında tekrar çalışır.';
      }
      resolve({ metin, oturum: oturumId, hata, maliyet: sonuc?.total_cost_usd, sure: sonuc?.duration_ms, reddedilen: [...new Set(reddedilen)] });
    });
    p.stdin.end(mesaj);
  });
}
