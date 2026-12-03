// Arkadaşa verilecek zip paketini hazırlar (masaüstü uygulaması yerine elle kurulum için): dist/AjanOfisi.zip
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { sablonHazirla } from './sablon.js';

const KOK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const DIST = path.join(KOK, 'dist');
const GECICI = path.join(DIST, 'AjanOfisi');
sablonHazirla(GECICI, { kodDahil: true });
const zip = path.join(DIST, 'AjanOfisi.zip');
fs.rmSync(zip, { force: true });
execFileSync('powershell.exe', ['-NoProfile', '-Command', `Compress-Archive -Path '${GECICI}\*' -DestinationPath '${zip}' -Force`], { stdio: 'inherit' });
fs.rmSync(GECICI, { recursive: true, force: true });
console.log(`Paket hazır: ${zip} (${(fs.statSync(zip).size / 1024).toFixed(0)} KB)`);
