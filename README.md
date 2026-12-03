# Ajan Ofisi

Claude Code ajanlarının (Müdür, Kreatif, Meta Reklam, TikTok Reklam, Analitik, Raporcu) çalıştığı 2D/3D reklam ajansı ofisi.
Windows masaüstü uygulaması; güncellemeler bu deponun **Releases** bölümünden otomatik gelir.

## Kurulum
1. [Releases](../../releases/latest) sayfasından `AjanOfisi-Kurulum-x.y.z.exe` dosyasını indirip çalıştırın.
2. İlk açılışta çalışma klasörünü seçin (ayarlar, raporlar ve videolar orada durur; güncellemeler dokunmaz).
3. Tepsi menüsünden **Kurulum (Claude Code + skill'ler)** çalıştırın, sonra terminalde `claude` yazıp Claude hesabınızla giriş yapın.

Uygulama imzasız olduğu için Windows "bilinmeyen yayımcı" uyarısı verebilir: **Ek bilgi → Yine de çalıştır**.

## Geliştirme
- `npm start` — sadece sunucu (tarayıcıda)
- `npm run masaustu` — masaüstü uygulaması
- `npm run yayinla` — sürümü `package.json` içinde artırıp GitHub Releases'a yayınlar (`GH_TOKEN` gerekir)
