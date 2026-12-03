// Boş çalışma klasörü şablonu: ajan tanımları, skill'ler, kurallar, kriterler ve klasör iskeleti.
// Kişisel veriler (.env, raporlar, sohbetler, ses referansı, üretilen projeler, marka bilgisi) şablona GİRMEZ.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const KOK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

const HARIC = [
  /^ofis\/(node_modules|data|build|dist)(\/|$)/, /^ofis\/\.env$/, /^dist(\/|$)/, /^kreatif\/projeler\/.+/,
  /^kreatif\/ses\/.+\.(wav|txt)$/, /^kreatif\/referanslar\/.+/, /^veri\/.+\/.+/, /\.skill$/, /^\.claude\/settings\.local\.json$/,
];
const haricMi = rel => HARIC.some(re => re.test(rel.replace(/\\/g, '/')));

// kodDahil: true → ofis/ kodu da kopyalanır (zip paketi için). false → sadece ofis/config.json (masaüstü uygulaması için).
export function sablonHazirla(hedef, { kodDahil = false } = {}) {
  fs.rmSync(hedef, { recursive: true, force: true });
  fs.mkdirSync(hedef, { recursive: true });
  function kopyala(rel) {
    if (haricMi(rel)) return;
    const kaynak = path.join(KOK, rel); const st = fs.statSync(kaynak);
    if (st.isDirectory()) {
      fs.mkdirSync(path.join(hedef, rel), { recursive: true });
      for (const f of fs.readdirSync(kaynak)) kopyala(path.join(rel, f));
    } else fs.copyFileSync(kaynak, path.join(hedef, rel));
  }
  const ogeler = ['.claude', 'kriterler', 'kreatif', 'veri', 'CLAUDE.md', 'KURULUM.bat', 'BENIOKU.md'];
  if (kodDahil) ogeler.push('ofis', 'BASLAT.bat');
  for (const f of ogeler) if (fs.existsSync(path.join(KOK, f))) kopyala(f);
  for (const k of ['kreatif/projeler', 'kreatif/ses', 'kreatif/referanslar', 'veri/tiktok', 'veri/ga4', 'veri/gsc']) {
    fs.mkdirSync(path.join(hedef, k), { recursive: true }); fs.writeFileSync(path.join(hedef, k, '.gitkeep'), '');
  }
  // Kişisel değerleri sıfırla
  const cfg = JSON.parse(fs.readFileSync(path.join(KOK, 'ofis', 'config.json'), 'utf8'));
  cfg.marka = { ad: 'Markanız', site: 'siteniz.com' }; for (const a of cfg.ajanlar) delete a.durduruldu;
  cfg.sesPython = ''; cfg.claudePath = '';
  cfg.mail = { aktif: false, saglayici: 'gmail', alici: '', gonderen: '' };
  fs.mkdirSync(path.join(hedef, 'ofis'), { recursive: true });
  fs.writeFileSync(path.join(hedef, 'ofis', 'config.json'), JSON.stringify(cfg, null, 2) + '\n');
  fs.writeFileSync(path.join(hedef, 'kriterler', 'kreatif-kriterleri.md'),
    fs.readFileSync(path.join(KOK, 'kriterler', 'kreatif-kriterleri.md'), 'utf8')
      .replace(/## Marka[\s\S]*?(?=## Hedef kitle)/, '## Marka\n- **Marka:** _(doldurun)_\n- **Site:** _(doldurun)_\n- **Ne yapıyoruz:** _(doldurun)_\n- **Logo:** `kreatif/referanslar/` klasörüne koyup yolunu yazın\n- **Renkler ve font:** _(doldurun)_\n\n')
      .replace(/starleydigital\.com/gi, 'siteniz.com'));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const hedef = path.resolve(process.argv[2] || path.join(KOK, 'ofis', 'build', 'sablon'));
  sablonHazirla(hedef);
  console.log('Şablon hazır:', hedef);
}
