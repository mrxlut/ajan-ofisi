// Ajan Ofisi masaüstü uygulaması (Electron).
// Kod kurulum klasöründe, kullanıcı verisi (ayarlar, .env, raporlar, sohbetler, kriterler, kreatif) ÇALIŞMA KLASÖRÜNDE durur.
// Güncelleme sadece kodu değiştirir; çalışma klasörüne dokunmaz. Yeni sürümle gelen yeni şablon dosyaları yalnızca eksikse eklenir.
import { app, BrowserWindow, Tray, Menu, dialog, ipcMain, shell, Notification, nativeImage } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import updaterPaketi from 'electron-updater';

const { autoUpdater } = updaterPaketi;
const BURASI = path.dirname(fileURLToPath(import.meta.url));
const SABLON = app.isPackaged ? path.join(process.resourcesPath, 'sablon') : path.join(BURASI, '..', 'build', 'sablon');
const SIMGE = path.join(BURASI, 'simge.png');
const AYAR = path.join(app.getPath('userData'), 'masaustu.json');

app.setAppUserModelId('com.ajanofisi.masaustu');
if (!app.requestSingleInstanceLock()) { app.quit(); process.exit(0); }

// ---------- uygulama ayarları (çalışma klasörü yolu, otomatik güncelleme) ----------
function ayarOku() { try { return JSON.parse(fs.readFileSync(AYAR, 'utf8')); } catch { return {}; } }
function ayarYaz(a) { fs.mkdirSync(path.dirname(AYAR), { recursive: true }); fs.writeFileSync(AYAR, JSON.stringify(a, null, 2)); }
let ayar = { otomatikGuncelle: true, ...ayarOku() };

// Şablonda olup çalışma klasöründe olmayan dosyaları ekler; var olan hiçbir dosyanın üzerine yazmaz.
function eksikleriKopyala(kaynak, hedef) {
  if (!fs.existsSync(kaynak)) return 0;
  let n = 0;
  for (const g of fs.readdirSync(kaynak, { withFileTypes: true })) {
    const k = path.join(kaynak, g.name), h = path.join(hedef, g.name);
    if (g.isDirectory()) { fs.mkdirSync(h, { recursive: true }); n += eksikleriKopyala(k, h); }
    else if (!fs.existsSync(h)) { fs.copyFileSync(k, h); n++; }
  }
  return n;
}

async function isyeriSec() {
  const varsayilan = path.join(app.getPath('documents'), 'AjanOfisi');
  const { response } = await dialog.showMessageBox({
    type: 'question', title: 'Ajan Ofisi', icon: SIMGE,
    message: 'Ofisin çalışma klasörü nerede olsun?',
    detail: 'Ayarlar, raporlar, sohbetler, kriterler ve üretilen videolar bu klasörde durur. Güncellemeler bu klasöre dokunmaz.\n\n'
      + `Yeni başlıyorsanız: ${varsayilan}\nDaha önce BASLAT.bat ile kullandıysanız o klasörü seçin; her şey aynen devam eder.`,
    buttons: ['Yeni klasör oluştur', 'Var olan klasörü seç', 'Çık'], defaultId: 0, cancelId: 2,
  });
  if (response === 2) return null;
  if (response === 0) return varsayilan;
  const r = await dialog.showOpenDialog({ title: 'Çalışma klasörünü seçin (içinde "ofis" klasörü olan klasör)', properties: ['openDirectory', 'createDirectory'] });
  if (r.canceled) return isyeriSec();
  const secilen = isyeriDuzelt(r.filePaths[0]);
  if (fs.existsSync(path.join(secilen, 'ofis', 'config.json'))) return secilen;
  // Mevcut bir ofis değil: boş değilse kullanıcıya sor, yanlış klasöre dosya dökmeyelim
  const dolu = fs.existsSync(secilen) && fs.readdirSync(secilen).length > 0;
  if (dolu) {
    const { response: c } = await dialog.showMessageBox({
      type: 'warning', title: 'Ajan Ofisi', icon: SIMGE, buttons: ['Başka klasör seç', 'Bu klasöre yeni ofis kur'], defaultId: 0, cancelId: 0,
      message: 'Bu klasörde kayıtlı bir ofis yok.',
      detail: `${secilen}\n\nDaha önce kullandığınız ofisi arıyorsanız, içinde "ofis" klasörü bulunan üst klasörü seçin.`,
    });
    if (c === 0) return isyeriSec();
  }
  return secilen;
}

// "ofis" klasörünün kendisi seçildiyse üst klasörü kullan
function isyeriDuzelt(k) {
  if (!fs.existsSync(path.join(k, 'ofis', 'config.json')) && fs.existsSync(path.join(k, 'config.json'))
    && fs.existsSync(path.join(path.dirname(k), 'ofis', 'config.json')) && path.basename(k).toLowerCase() === 'ofis') return path.dirname(k);
  return k;
}

async function isyeriHazirla() {
  let kok = ayar.isyeri;
  if (!kok || !fs.existsSync(path.join(kok, 'ofis', 'config.json'))) {
    kok = await isyeriSec(); if (!kok) return null;
  }
  fs.mkdirSync(kok, { recursive: true });
  const eklenen = eksikleriKopyala(SABLON, kok);
  for (const k of ['kreatif/projeler', 'kreatif/ses', 'kreatif/referanslar', 'veri/tiktok', 'veri/ga4', 'veri/gsc']) fs.mkdirSync(path.join(kok, k), { recursive: true });
  if (eklenen) console.log(`Çalışma klasörüne ${eklenen} yeni şablon dosyası eklendi.`);
  ayar.isyeri = kok; ayarYaz(ayar);
  return kok;
}

// ---------- pencere ve tepsi ----------
let pencere = null, tepsi = null, adres = null, cikiliyor = false;

function pencereAc() {
  if (pencere) { if (pencere.isMinimized()) pencere.restore(); pencere.show(); pencere.focus(); return; }
  pencere = new BrowserWindow({
    width: 1440, height: 900, minWidth: 1000, minHeight: 640, backgroundColor: '#14121f', icon: SIMGE, show: false,
    title: 'Ajan Ofisi', autoHideMenuBar: true,
    webPreferences: { preload: path.join(BURASI, 'preload.cjs'), contextIsolation: true, sandbox: true },
  });
  pencere.loadURL(adres);
  pencere.once('ready-to-show', () => { if (!process.argv.includes('--gizli')) pencere.show(); });
  // Dış bağlantılar varsayılan tarayıcıda açılır
  pencere.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith(adres)) return { action: 'allow' };
    if (/^https?:/.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  pencere.webContents.on('will-navigate', (e, url) => { if (!url.startsWith(adres)) { e.preventDefault(); if (/^https?:/.test(url)) shell.openExternal(url); } });
  pencere.on('close', e => {
    if (cikiliyor) return;
    e.preventDefault(); pencere.hide();
    if (!ayar.tepsiBilgi) {
      ayar.tepsiBilgi = true; ayarYaz(ayar);
      bildir('Ajan Ofisi arka planda çalışıyor', 'Ajanlar programa göre çalışmaya devam eder. Kapatmak için sağ alttaki simgeden "Çıkış".');
    }
  });
  pencere.on('closed', () => { pencere = null; });
}

function bildir(baslik, govde) {
  if (Notification.isSupported()) { const n = new Notification({ title: baslik, body: govde, icon: SIMGE }); n.on('click', pencereAc); n.show(); }
}

function tepsiMenusu() {
  const acilis = app.getLoginItemSettings().openAtLogin;
  tepsi.setContextMenu(Menu.buildFromTemplate([
    { label: 'Ofisi aç', click: pencereAc },
    { type: 'separator' },
    { label: guncel.durum === 'indirildi' ? `Güncellemeyi kur (v${guncel.surum})` : 'Güncellemeleri denetle', click: () => guncel.durum === 'indirildi' ? kur() : denetle(true) },
    { label: 'Windows açılınca başlat', type: 'checkbox', checked: acilis, click: m => { app.setLoginItemSettings({ openAtLogin: m.checked, args: ['--gizli'] }); } },
    { label: 'Çalışma klasörünü aç', click: () => shell.openPath(ayar.isyeri) },
    { label: 'Kurulum (Claude Code + skill\'ler)', click: () => shell.openPath(path.join(ayar.isyeri, 'KURULUM.bat')) },
    { type: 'separator' },
    { label: 'Çıkış', click: () => { cikiliyor = true; app.quit(); } },
  ]));
}

// ---------- güncellemeler (GitHub Releases) ----------
const guncel = { durum: 'bekliyor', surum: null, yuzde: 0, hata: null, notlar: null };
function guncelYay() {
  pencere?.webContents.send('guncelleme', { ...guncel, mevcut: app.getVersion(), otomatik: !!ayar.otomatikGuncelle });
  if (tepsi) tepsiMenusu();
}
function notMetni(n) { return Array.isArray(n) ? n.map(x => x.note).join('\n') : (n || null); }

autoUpdater.autoDownload = !!ayar.otomatikGuncelle;
autoUpdater.autoInstallOnAppQuit = true;
autoUpdater.on('checking-for-update', () => { Object.assign(guncel, { durum: 'denetleniyor', hata: null }); guncelYay(); });
autoUpdater.on('update-not-available', () => { Object.assign(guncel, { durum: 'guncel' }); guncelYay(); });
autoUpdater.on('update-available', i => {
  Object.assign(guncel, { durum: autoUpdater.autoDownload ? 'indiriliyor' : 'var', surum: i.version, notlar: notMetni(i.releaseNotes), yuzde: 0 });
  guncelYay();
  if (!autoUpdater.autoDownload) bildir(`Yeni sürüm var: v${i.version}`, 'Ayarlar → Güncellemeler bölümünden indirebilirsiniz.');
});
autoUpdater.on('download-progress', p => { Object.assign(guncel, { durum: 'indiriliyor', yuzde: Math.round(p.percent) }); guncelYay(); });
autoUpdater.on('update-downloaded', i => {
  Object.assign(guncel, { durum: 'indirildi', surum: i.version, yuzde: 100 }); guncelYay();
  bildir(`v${i.version} indirildi`, 'Uygulamayı kapattığınızda kurulur. Hemen kurmak için Ayarlar → Güncellemeler → "Yeniden başlat ve kur".');
});
autoUpdater.on('error', e => { Object.assign(guncel, { durum: 'hata', hata: String(e?.message || e).split('\n')[0] }); guncelYay(); });

async function denetle(elle = false) {
  if (!app.isPackaged) { Object.assign(guncel, { durum: 'hata', hata: 'Geliştirme modunda güncelleme denetlenmez.' }); guncelYay(); return; }
  try { await autoUpdater.checkForUpdates(); } catch (e) { if (elle) { guncel.durum = 'hata'; guncel.hata = e.message; guncelYay(); } }
}
async function indir() { if (guncel.durum === 'var' || guncel.durum === 'hata') { guncel.durum = 'indiriliyor'; guncelYay(); await autoUpdater.downloadUpdate(); } }
function kur() { cikiliyor = true; autoUpdater.quitAndInstall(true, true); }

ipcMain.handle('guncelleme:durum', () => ({ ...guncel, mevcut: app.getVersion(), otomatik: !!ayar.otomatikGuncelle }));
ipcMain.handle('guncelleme:denetle', () => denetle(true));
ipcMain.handle('guncelleme:indir', () => indir());
ipcMain.handle('guncelleme:kur', () => kur());
ipcMain.handle('guncelleme:otomatik', (_e, acik) => { ayar.otomatikGuncelle = !!acik; ayarYaz(ayar); autoUpdater.autoDownload = !!acik; guncelYay(); return true; });
ipcMain.handle('masaustu:bilgi', () => ({ surum: app.getVersion(), isyeri: ayar.isyeri, acilis: app.getLoginItemSettings().openAtLogin }));
ipcMain.handle('masaustu:isyeriAc', () => shell.openPath(ayar.isyeri));
ipcMain.handle('masaustu:isyeriDegistir', async () => {
  const r = await dialog.showOpenDialog(pencere, { title: 'Yeni çalışma klasörü', properties: ['openDirectory', 'createDirectory'] });
  if (r.canceled) return false;
  const secilen = isyeriDuzelt(r.filePaths[0]);
  if (!fs.existsSync(path.join(secilen, 'ofis', 'config.json')) && fs.readdirSync(secilen).length > 0) {
    const { response } = await dialog.showMessageBox(pencere, { type: 'warning', buttons: ['Vazgeç', 'Bu klasöre yeni ofis kur'], defaultId: 0, cancelId: 0,
      message: 'Bu klasörde kayıtlı bir ofis yok.', detail: `${secilen}\n\nDaha önce kullandığınız ofisi arıyorsanız, içinde "ofis" klasörü bulunan üst klasörü seçin.` });
    if (response === 0) return false;
  }
  ayar.isyeri = secilen; ayarYaz(ayar);
  cikiliyor = true; app.relaunch(); app.exit(0); return true;
});
ipcMain.handle('masaustu:acilis', (_e, acik) => { app.setLoginItemSettings({ openAtLogin: !!acik, args: ['--gizli'] }); tepsiMenusu(); return true; });

// ---------- başlat ----------
app.on('second-instance', pencereAc);
app.on('window-all-closed', () => {}); // tepside çalışmaya devam
app.on('before-quit', () => { cikiliyor = true; });

app.whenReady().then(async () => {
  const kok = await isyeriHazirla();
  if (!kok) { app.quit(); return; }
  process.env.AJAN_OFISI_KOK = kok;
  try {
    const { sunucuBaslat } = await import(pathToFileURL(path.join(BURASI, '..', 'server.js')).href);
    ({ adres } = await sunucuBaslat({ tarayici: false }));
  } catch (e) {
    await dialog.showMessageBox({ type: 'error', title: 'Ajan Ofisi açılamadı', message: e.code === 'EADDRINUSE'
      ? 'Ofis zaten açık görünüyor (BASLAT.bat penceresi veya başka bir Ajan Ofisi). Onu kapatıp tekrar deneyin.'
      : String(e.stack || e) });
    app.exit(1); return;
  }
  // Ajan bildirimleri: hata ve bitiş
  const { olaylar } = await import(pathToFileURL(path.join(BURASI, '..', 'lib', 'core.js')).href);
  const adlar = {}; try { for (const a of JSON.parse(fs.readFileSync(path.join(kok, 'ofis', 'config.json'), 'utf8')).ajanlar) adlar[a.id] = a.ad; } catch {}
  olaylar.on('gunluk', o => {
    if (pencere?.isFocused()) return;
    if (o.tur === 'hata') bildir(`${adlar[o.ajan] || o.ajan}: hata`, o.metin);
    else if (/^Bitti/.test(o.metin)) bildir(`${adlar[o.ajan] || o.ajan} işini bitirdi`, 'Raporu ofiste okuyabilirsiniz.');
    else if (/E-posta gönderildi/.test(o.metin)) bildir('Günlük rapor gönderildi', o.metin);
  });
  // Onay istekleri: pencere odakta olsa bile bildir (ajan cevap bekliyor)
  olaylar.on('onay', o => {
    if (o.tur !== 'yeni') return;
    const k = o.kart;
    bildir(`Onay bekleniyor: ${k.ajanAd}${k.ustAd ? ` (${k.ustAd} adına)` : ''}`, String(k.ozet || '').slice(0, 180));
    if (!pencere?.isFocused()) pencere?.flashFrame(true);
  });

  tepsi = new Tray(nativeImage.createFromPath(SIMGE).resize({ width: 16, height: 16 }));
  tepsi.setToolTip('Ajan Ofisi'); tepsi.on('click', pencereAc); tepsiMenusu();
  pencereAc();
  setTimeout(() => denetle(false), 15_000);
  setInterval(() => denetle(false), 4 * 60 * 60 * 1000);
});
