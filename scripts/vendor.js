// 3D görünümün ihtiyaç duyduğu Three.js dosyalarını public/vendor/three altına kopyalar.
// (Paketleyici node_modules içindeki "examples" klasörlerini atladığı için masaüstü sürümü bunlara buradan ulaşır.)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const OFIS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const KAYNAK = path.join(OFIS, 'node_modules', 'three');
const HEDEF = path.join(OFIS, 'public', 'vendor', 'three');
const DOSYALAR = [
  'build/three.module.js', 'build/three.core.js',
  'examples/jsm/loaders/GLTFLoader.js', 'examples/jsm/controls/OrbitControls.js', 'examples/jsm/renderers/CSS2DRenderer.js',
  'examples/jsm/utils/BufferGeometryUtils.js', 'examples/jsm/utils/SkeletonUtils.js',
];
fs.rmSync(HEDEF, { recursive: true, force: true });
for (const f of DOSYALAR) {
  fs.mkdirSync(path.dirname(path.join(HEDEF, f)), { recursive: true });
  fs.copyFileSync(path.join(KAYNAK, f), path.join(HEDEF, f));
}
console.log(`Three.js dosyaları hazır: ${DOSYALAR.length} dosya → public/vendor/three`);
