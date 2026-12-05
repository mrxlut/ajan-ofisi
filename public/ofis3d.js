// 3D ofis görünümü: Blender'da üretilen public/3d/ofis.glb dosyasını yükler.
// Fare: sol tık sürükle = döndür, sağ tık sürükle / ok tuşları = gez, tekerlek = yakınlaş. Ajana tıkla = sohbet paneli.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { CSS2DRenderer, CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { geceMi } from './ofis2d.js';

const BASLANGIC = { konum: new THREE.Vector3(8.5, 8.5, 13), hedef: new THREE.Vector3(0, 0.6, 0.2) };
const SINIR = { x: 6.5, zMin: -4.5, zMax: 5 };

export async function ofis3dKur(kap, { secildi }) {
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
  kap.append(renderer.domElement);
  const etiketler = new CSS2DRenderer(); etiketler.domElement.className = 'etiket3d';
  kap.append(etiketler.domElement);

  const sahne = new THREE.Scene();
  const kamera = new THREE.PerspectiveCamera(42, 16 / 9, 0.1, 200);
  kamera.position.copy(BASLANGIC.konum);
  const kontrol = new OrbitControls(kamera, renderer.domElement);
  kontrol.target.copy(BASLANGIC.hedef);
  Object.assign(kontrol, { enableDamping: true, dampingFactor: 0.08, minDistance: 3, maxDistance: 26, maxPolarAngle: 1.42, screenSpacePanning: false, keyPanSpeed: 18 });
  kontrol.listenToKeyEvents(window);

  // ışıklar
  const gok = new THREE.HemisphereLight(0xffffff, 0x8a6a4a, 1.4); sahne.add(gok);
  const gunes = new THREE.DirectionalLight(0xfff1dd, 2.6);
  gunes.position.set(-9, 14, 6); gunes.castShadow = true;
  gunes.shadow.mapSize.set(2048, 2048); gunes.shadow.bias = -0.0004; gunes.shadow.normalBias = 0.02;
  Object.assign(gunes.shadow.camera, { left: -10, right: 10, top: 10, bottom: -10, near: 1, far: 40 });
  sahne.add(gunes);
  const lambaIsik = new THREE.PointLight(0xffd59a, 0, 9, 1.6); lambaIsik.position.set(-6.5, 1.6, 0.7); sahne.add(lambaIsik);

  const gltf = await new GLTFLoader().loadAsync('/3d/ofis.glb');
  const ofis = gltf.scene; sahne.add(ofis);
  const malzeme = {}; const tiklanir = [];
  ofis.traverse(o => {
    if (!o.isMesh) return;
    o.castShadow = !/^(zemin|hali|cam|pencere|duvar)/.test(o.name); o.receiveShadow = true;
    const m = o.material; if (m?.name) malzeme[m.name] = m;
    tiklanir.push(o);
  });
  for (const ad of ['zemin', 'duvar_arka', 'duvar_sol']) { const o = ofis.getObjectByName(ad); if (o) o.castShadow = false; }
  const bul = ad => ofis.getObjectByName(ad);

  // istasyonlar
  const ist = {};
  function istasyonKur(id) {
    const kok = bul(`ajan_${id}`); if (!kok) return null;
    const bas = bul(`bas_${id}`);
    const s = {
      id, kok, bas, govde: bul(`govde_${id}`), buhar: bul(`buhar_${id}`),
      omuz: [bul(`omuz_sol_${id}`), bul(`omuz_sag_${id}`)], dirsek: [bul(`dirsek_sol_${id}`), bul(`dirsek_sag_${id}`)],
      ekran: malzeme[`ekran_${id}`], gomlek: malzeme[`gomlek_${id}`], sac: malzeme[`sac_${id}`], ten: malzeme[`ten_${id}`],
      faz: Math.random() * 10, durum: 'bosta', uyku: 0,
    };
    s.basY = bas.position.y; s.govdeY = s.govde.position.y; s.buharY = s.buhar?.position.y ?? 0;
    // etiketler
    const isimKap = document.createElement('div'); const isim = document.createElement('div'); isim.className = 'isim'; isimKap.append(isim);
    isim.onclick = () => secildi(id);
    const balonKap = document.createElement('div'); const balon = document.createElement('div'); balon.className = 'balon'; balonKap.append(balon);
    s.isim = isim; s.balon = balon;
    s.isimObj = new CSS2DObject(isimKap); s.balonObj = new CSS2DObject(balonKap);
    s.isimObj.center.set(0, 0); s.balonObj.center.set(0, 0);
    s.isimObj.position.set(0, 0.62, 0); s.balonObj.position.set(0, 0.62, 0);
    bas.add(s.isimObj, s.balonObj);
    // seçim halkası
    const halka = new THREE.Mesh(new THREE.RingGeometry(0.62, 0.72, 48), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85 }));
    halka.rotation.x = -Math.PI / 2; halka.position.set(0, 0.02, 0); halka.visible = false; kok.add(halka); s.halka = halka;
    return s;
  }

  // marka panosu: tuvale yazılan doku
  const panoTuval = document.createElement('canvas'); panoTuval.width = 1024; panoTuval.height = 400;
  const panoDoku = new THREE.CanvasTexture(panoTuval); panoDoku.colorSpace = THREE.SRGBColorSpace; panoDoku.anisotropy = 4;
  const panoYuz = new THREE.Mesh(new THREE.PlaneGeometry(3.1, 1.2), new THREE.MeshBasicMaterial({ map: panoDoku, toneMapped: false }));
  const panoObj = bul('pano');
  if (panoObj) { const k = new THREE.Box3().setFromObject(panoObj); panoYuz.position.set((k.min.x + k.max.x) / 2, (k.min.y + k.max.y) / 2, k.max.z + 0.005); }
  sahne.add(panoYuz);
  let panoMetin = '';
  function panoCiz(marka, alt) {
    const anahtar = marka + '|' + alt; if (anahtar === panoMetin) return; panoMetin = anahtar;
    const c = panoTuval.getContext('2d');
    c.fillStyle = '#ffffff'; c.fillRect(0, 0, 1024, 400);
    c.fillStyle = '#8b5cf6'; c.fillRect(0, 0, 1024, 14);
    c.fillStyle = '#1e1b2e'; c.font = '700 96px system-ui, Segoe UI, sans-serif'; c.textAlign = 'center';
    c.fillText(marka, 512, 190, 960);
    c.fillStyle = '#6b6680'; c.font = '500 52px system-ui, Segoe UI, sans-serif'; c.fillText(alt, 512, 290, 960);
    panoDoku.needsUpdate = true;
  }

  // saat ibreleri
  const akrep = bul('akrep'), yelkovan = bul('yelkovan');
  const camM = malzeme.cam, lambaM = malzeme.lamba;

  // tıklama / üzerine gelme
  const isin = new THREE.Raycaster(); const fare = new THREE.Vector2();
  function ajanBul(e) {
    const r = renderer.domElement.getBoundingClientRect();
    fare.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    isin.setFromCamera(fare, kamera);
    const vur = isin.intersectObjects(tiklanir, false)[0]; if (!vur) return null;
    for (let o = vur.object; o; o = o.parent) if (o.name.startsWith('ajan_')) { const id = o.name.slice(5); return ist[id] ? id : null; }
    return null;
  }
  let basla = null, uzerinde = null;
  renderer.domElement.addEventListener('pointerdown', e => { basla = [e.clientX, e.clientY]; });
  renderer.domElement.addEventListener('pointerup', e => {
    if (!basla || Math.hypot(e.clientX - basla[0], e.clientY - basla[1]) > 5 || e.button !== 0) return;
    const id = ajanBul(e); if (id) { secildi(id); odakla(id); }
  });
  renderer.domElement.addEventListener('pointermove', e => {
    if (e.buttons) return;
    const id = ajanBul(e);
    if (id !== uzerinde) {
      if (uzerinde && ist[uzerinde]?.gomlek) ist[uzerinde].gomlek.emissive.setScalar(0);
      uzerinde = id; renderer.domElement.style.cursor = id ? 'pointer' : '';
      if (id && ist[id].gomlek) ist[id].gomlek.emissive.setScalar(0.12);
    }
  });

  // kamera geçişi
  let gecis = null;
  function git(konum, hedef) { gecis = { k0: kamera.position.clone(), h0: kontrol.target.clone(), k1: konum, h1: hedef, t: 0 }; }
  function odakla(id) {
    const s = ist[id]; if (!s) return;
    const p = new THREE.Vector3(); s.kok.getWorldPosition(p);
    const yon = kamera.position.clone().sub(kontrol.target); yon.y = 0; yon.normalize();
    git(p.clone().add(yon.multiplyScalar(4.2)).add(new THREE.Vector3(0, 2.8, 0)), p.clone().add(new THREE.Vector3(0, 0.9, 0)));
  }

  // boyut
  function boyutla() {
    const w = kap.clientWidth, h = kap.clientHeight; if (!w || !h) return;
    renderer.setSize(w, h, false); etiketler.setSize(w, h);
    kamera.aspect = w / h; kamera.updateProjectionMatrix();
  }
  new ResizeObserver(boyutla).observe(kap); boyutla();

  // durum
  let ajanlar = [], seciliId = null, calisir = false, sonGece = null;
  const EKRAN = { calisiyor: null, sirada: '#f59e0b', hata: '#ef4444', bosta: '#1e293b' };
  function guncelle(liste, secili, marka) {
    ajanlar = liste; seciliId = secili;
    for (const a of liste) {
      const s = ist[a.id] || (ist[a.id] = istasyonKur(a.id)); if (!s) { delete ist[a.id]; continue; }
      s.durum = a.durum === 'bosta' && a.etkinlik === 'Sırada bekliyor' ? 'sirada' : a.durum;
      if (a.renk && s.gomlek) s.gomlek.color.set(a.renk);
      if (a.sac && s.sac) s.sac.color.set(a.sac);
      if (a.ten && s.ten) s.ten.color.set(a.ten);
      s.renk = a.renk || '#8b5cf6';
      const kac = t => String(t ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
      s.isim.innerHTML = `<i class="${s.durum}"></i>${kac(a.ad)}`;
      let metin = '', sinif = 'balon';
      if (s.durum === 'calisiyor') metin = a.etkinlik || 'Çalışıyor…';
      else if (s.durum === 'sirada') metin = 'Sırada bekliyor';
      else if (s.durum === 'hata') { metin = '⚠ Hata oldu, tıklayın'; sinif += ' hata'; }
      else if (a.durduruldu) { metin = '⏸ Durduruldu'; sinif += ' uyku'; }
      else if (geceMi()) { metin = 'z z z'; sinif += ' uyku'; }
      s.balon.className = sinif; s.balon.textContent = metin; s.balon.style.display = metin ? '' : 'none';
      s.halka.visible = a.id === secili; s.halka.material.color.set(s.renk);
    }
    baglarGuncelle(liste);
    if (marka) {
      const n = liste.filter(a => a.durum === 'calisiyor').length;
      panoCiz(marka, n ? `${n} ajan çalışıyor` : 'Ofis sakin');
    }
  }

  // konuşan ajanlar arasında yay çizgisi
  const baglar = new Map(); // 'a|b' -> { cizgi, malz }
  function baglarGuncelle(liste) {
    const istenen = new Set(liste.filter(a => a.konusuyor && ist[a.id] && ist[a.konusuyor]).map(a => [a.id, a.konusuyor].sort().join('|')));
    for (const [k, b] of baglar) if (!istenen.has(k)) { sahne.remove(b.cizgi); b.cizgi.geometry.dispose(); b.malz.dispose(); baglar.delete(k); }
    for (const k of istenen) {
      if (baglar.has(k)) continue;
      const [x, y] = k.split('|'); const p1 = new THREE.Vector3(), p2 = new THREE.Vector3();
      ist[x].kok.getWorldPosition(p1); ist[y].kok.getWorldPosition(p2);
      p1.y = p2.y = 1.9;
      const orta = p1.clone().add(p2).multiplyScalar(0.5); orta.y += 1.2 + p1.distanceTo(p2) * 0.12;
      const egri = new THREE.QuadraticBezierCurve3(p1, orta, p2);
      const geo = new THREE.BufferGeometry().setFromPoints(egri.getPoints(48));
      const malz = new THREE.LineDashedMaterial({ color: ist[x].renk || '#8b5cf6', dashSize: 0.18, gapSize: 0.12, transparent: true, opacity: 0.95 });
      const cizgi = new THREE.Line(geo, malz); cizgi.computeLineDistances(); sahne.add(cizgi);
      baglar.set(k, { cizgi, malz });
    }
  }

  // gün / gece
  function isikAyarla() {
    const gece = geceMi(); if (gece === sonGece) return; sonGece = gece;
    sahne.background = new THREE.Color(gece ? 0x15122a : 0x2a2640);
    gok.intensity = gece ? 0.8 : 1.4; gok.color.set(gece ? 0x8aa0ff : 0xffffff);
    gunes.intensity = gece ? 0.9 : 2.6; gunes.color.set(gece ? 0x9fb3ff : 0xfff1dd);
    lambaIsik.intensity = gece ? 6 : 0;
    if (camM) { camM.emissive.set(gece ? 0x1b2350 : 0xbfe6ff); camM.emissiveIntensity = gece ? 0.6 : 1; camM.color.set(gece ? 0x111833 : 0xbfe6ff); }
    if (lambaM) lambaM.emissiveIntensity = gece ? 8 : 0.6;
  }

  // animasyon
  const saatTik = new THREE.Clock();
  function kare() {
    if (!calisir) return;
    requestAnimationFrame(kare);
    const dt = Math.min(saatTik.getDelta(), 0.1), t = saatTik.elapsedTime;
    if (gecis) {
      gecis.t = Math.min(1, gecis.t + dt * 1.6); const e = 1 - Math.pow(1 - gecis.t, 3);
      kamera.position.lerpVectors(gecis.k0, gecis.k1, e); kontrol.target.lerpVectors(gecis.h0, gecis.h1, e);
      if (gecis.t >= 1) gecis = null;
    }
    kontrol.update();
    const h = kontrol.target;
    h.x = THREE.MathUtils.clamp(h.x, -SINIR.x, SINIR.x); h.z = THREE.MathUtils.clamp(h.z, SINIR.zMin, SINIR.zMax); h.y = THREE.MathUtils.clamp(h.y, 0, 3);
    isikAyarla();
    const gece = geceMi();
    for (const s of Object.values(ist)) {
      const tt = t + s.faz; const d = s.durum;
      const uyu = d === 'bosta' && gece ? 1 : 0;
      s.uyku += (uyu - s.uyku) * Math.min(1, dt * 2);
      const calis = d === 'calisiyor';
      // kafa
      let rx = s.uyku * 0.45 + Math.sin(tt * 0.9) * 0.02, ry = 0, rz = 0;
      if (calis) { rx += 0.08 + Math.sin(tt * 7) * 0.02; }
      else if (d === 'sirada') ry = Math.sin(tt * 0.8) * 0.35;
      else if (d === 'hata') ry = Math.sin(tt * 9) * 0.15;
      else if (!s.uyku || s.uyku < 0.5) ry = Math.sin(tt * 0.35) * 0.25;
      s.bas.rotation.set(rx, ry, rz);
      s.bas.position.y = s.basY + Math.sin(tt * 1.6) * 0.006;
      s.govde.position.y = s.govdeY + Math.sin(tt * 1.6) * 0.004;
      // kollar
      for (let i = 0; i < 2; i++) {
        const o = s.omuz[i], dr = s.dirsek[i]; if (!o) continue;
        if (calis) {
          o.rotation.x = Math.max(0, Math.sin(tt * 18 + i * Math.PI)) * 0.07;
          dr.rotation.x = Math.max(0, Math.sin(tt * 18 + i * Math.PI + 0.6)) * 0.12;
        } else {
          o.rotation.x += (-s.uyku * 0.1 - o.rotation.x) * Math.min(1, dt * 4);
          dr.rotation.x += (0 - dr.rotation.x) * Math.min(1, dt * 4);
        }
      }
      // ekran
      if (s.ekran) {
        const renk = calis ? s.renk : EKRAN[d] || EKRAN.bosta;
        s.ekran.emissive.set(renk);
        s.ekran.emissiveIntensity = calis ? 1.6 + Math.sin(tt * 3) * 0.25 : d === 'bosta' ? (gece ? 0.05 : 0.5) : 1.4;
      }
      if (s.buhar) { s.buhar.visible = calis; s.buhar.position.y = s.buharY + (tt * 0.15) % 0.08; }
    }
    for (const b of baglar.values()) b.malz.opacity = 0.6 + Math.sin(t * 4) * 0.35;
    // saat
    const n = new Date();
    if (akrep) akrep.rotation.z = -((n.getHours() % 12) + n.getMinutes() / 60) / 12 * Math.PI * 2;
    if (yelkovan) yelkovan.rotation.z = -(n.getMinutes() + n.getSeconds() / 60) / 60 * Math.PI * 2;
    renderer.render(sahne, kamera); etiketler.render(sahne, kamera);
  }

  return {
    guncelle,
    odakla,
    sifirla: () => git(BASLANGIC.konum.clone(), BASLANGIC.hedef.clone()),
    calistir(acik) { if (acik === calisir) return; calisir = acik; if (acik) { boyutla(); saatTik.getDelta(); requestAnimationFrame(kare); } },
  };
}
