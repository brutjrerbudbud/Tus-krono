# TUS Kronometre (PC + Android)

TUS hazırlığı için pil dostu, çevrimdışı öncelikli çalışma kronometresi, hedef gradyanlı takvim, genel/ders bazlı deneme takipçisi, Google Takvim entegrasyonu ve PC ↔ Android senkronizasyon uygulaması.

## Özellikler
- **Etüt Döngüsü / Serbest Kronometre / TUS Sınav Simülasyonu (135 dk)**
  - Başlatmadan önce çalışma süresi, mola süresi ve tekrar sayısını (ör. 50/10 dk × 5 tur) ayarlama
  - Tüm 11 resmi TUS dersini (6 Temel + 5 Klinik) seçme
- **Gradyanlı Takvim & Günlük Hedef**
  - Hedeften uzak koyu kırmızı → yaklaştıkça açık kırmızı → hedefte saf beyaz → hedef üstü yeşile kayan sürekli renk skalası
  - Günlük kayıt detayları ve manuel kayıt ekleme/silme
- **İstatistikler & Esnek Haftalık Hedefler**
  - Günlük (7g / 30g), haftalık ve aylık ortalama çalışma süreleri + hedef serisi (Streak)
  - Genel haftalık hedef + isteğe bağlı tek ders bazlı haftalık hedefler
  - Temel / Klinik dengesi, 11 ders dağılımı ve 24 saatlik verimli saat analizi
- **Deneme Sınavı Takibi (Genel TUS + Ders Bazlı)**
  - Otomatik net hesabı (`D - Y/4`), SVG gelişim grafiği ve her denemede önceki denemeye göre `+/-` değişim göstergesi
- **Pil Tasarrufu & Yatay OLED Screensaver Modu**
  - Saf siyah (`#000000`) arka plan, 1 Hz sistem zaman damgalı sayaç, OLED yanık önleyici kaydırma, yalnızca sayaç çalışırken ekran açık tutma
  - Telefonda yatay çevirince otomatik, PC'de `F` tuşu veya butonla açılır
- **TUS Geri Sayımı**: Üst barda ve screensaver ekranında sürekli görünür, tarih özelleştirilebilir
- **PC ↔ Android Wi-Fi Senkronizasyonu + JSON Yedek + Google Takvim (.ics / Direkt Link / Calendar API)**

## Çalıştırma & Derleme

### Windows PC Uygulaması (Electron)
```powershell
npm.cmd run pc          # Uygulamayı hemen masaüstü uygulaması olarak başlatır
npm.cmd run pc:build    # release/ içine taşınabilir Windows .exe oluşturur
```

### Android Uygulaması (Capacitor)
```powershell
npm.cmd run android:sync   # Web çekirdeğini derleyip android/ projesine kopyalar
npm.cmd run android:open   # Android Studio ile açıp .apk derlemek için
```
*(Android `.apk` derlemek için bilgisayarda JDK + Android SDK / Android Studio kurulu olmalıdır.)*
