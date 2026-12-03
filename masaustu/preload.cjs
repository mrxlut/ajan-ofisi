// Web arayüzüne sadece güncelleme ve klasör işlemlerini açar.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('masaustu', {
  bilgi: () => ipcRenderer.invoke('masaustu:bilgi'),
  isyeriAc: () => ipcRenderer.invoke('masaustu:isyeriAc'),
  isyeriDegistir: () => ipcRenderer.invoke('masaustu:isyeriDegistir'),
  acilis: acik => ipcRenderer.invoke('masaustu:acilis', acik),
  guncelleme: {
    durum: () => ipcRenderer.invoke('guncelleme:durum'),
    denetle: () => ipcRenderer.invoke('guncelleme:denetle'),
    indir: () => ipcRenderer.invoke('guncelleme:indir'),
    kur: () => ipcRenderer.invoke('guncelleme:kur'),
    otomatik: acik => ipcRenderer.invoke('guncelleme:otomatik', acik),
    dinle: f => { const h = (_e, v) => f(v); ipcRenderer.on('guncelleme', h); return () => ipcRenderer.off('guncelleme', h); },
  },
});
