<picture>
  <source media="(prefers-color-scheme: dark)" srcset="dist/marka/TerraTrace-koyu-zemin.svg">
  <img align="right" width="92" src="dist/marka/TerraTrace.svg" alt="TerraTrace">
</picture>

# TerraTrace

TerraTrace, uydu görüntülerini kullanarak arazi örtüsündeki değişimi ölçen ve farklı gelecek senaryolarını haritada karşılaştıran bir **coğrafi analiz uygulamasıdır**. Uzaktan algılama, makine öğrenmesi ve coğrafi bilgi sistemlerini bir araya getirir.

**[Uygulamayı aç](https://terratrace.tugcetay.tr/)** · [Kullanım kılavuzu](https://terratrace.tugcetay.tr/kilavuz.html) · [Bilimsel yöntem ve kaynaklar](https://terratrace.tugcetay.tr/yontem.html) · [Analiz sınırları](https://terratrace.tugcetay.tr/sinirlar.html)

## Çökertme’de ağaç örtüsü nasıl değişti?

| 15 Ağustos 2020 | 15 Ağustos 2023 | 9 Ağustos 2026 |
| :---: | :---: | :---: |
| ![Çökertme kıyısında yoğun ağaç örtüsü](dist/gozlem/cokertme-2020.jpg) | ![Aynı kesitte açık renkli yamaçlar](dist/gozlem/cokertme-2023.jpg) | ![Aynı yamaçlarda bitki örtüsünün dağılımı](dist/gozlem/cokertme-2026.jpg) |

<sub>Çökertme, Milas · Sentinel-2 L2A · Contains modified Copernicus Sentinel data 2020, 2023, 2026.</sub>

2020 ve 2026 görüntülerinin ikisinde de sınıflandırılabilen ortak alan 2.120,31 hektar. Bu alanda ağaç örtüsü 1.144,81 hektardan 532,99 hektara geriledi. **Net azalış 611,82 hektar.** [Değişim haritası](https://terratrace.tugcetay.tr/?alan=cokertme&katman=degisim&ilk=2020&son=2026&sinif=1), ağaç örtüsünün nerede azaldığını, nerede arttığını ve nerede korunduğunu ayrı ayrı gösterir.

## Çalışma alanı ve çıktılar

Güncel veri seti Türkiye’de **13 çalışma alanını** kapsar. Her alan için 2018’den 2026’ya kadar her yıl ağustos ayında bir gözlem bulunur. [117 gözlem kaydı](dist/veri/gozlemler.csv) 101 farklı Sentinel-2 ürününe dayanır. Yeni bir bölge eklemek için o bölgenin uydu görüntüleri, sınıflandırma katmanları ve model çıktıları önceden hazırlanır.

- **Alan seçimi** — Hazır bir kesit içinde sınır çizin veya WGS 84 koordinatlarında bir GeoJSON poligonu yükleyin.
- **Değişim analizi** — İki tarihte de sınıflandırılabilen alan üzerinde her sınıfa giren, sınıftan çıkan ve aynı sınıfta kalan yüzölçümünü hektar cinsinden inceleyin.
- **Senaryo karşılaştırması** — Mevcut eğilim, koruma ve yapılaşma baskısı varsayımlarını 2030, 2035 ve 2040 haritalarında karşılaştırın.
- **Dışa aktarım** — QGIS ve ArcGIS için GeoTIFF katmanlarını, çalışma sınırını GeoJSON, sonuç tablolarını CSV olarak indirin. Haritalı raporu HTML veya PDF olarak kaydedin.

[Akbelen’i atlasta aç](https://terratrace.tugcetay.tr/atlas.html?alan=akbelen) · [Örnek GeoJSON sınırı](dist/ornek/akbelen.geojson) · [Örnek PDF raporu](dist/ornek/akbelen.pdf)

## Veri işleme ve modeller

| Aşama | Yöntem |
| --- | --- |
| Uydu verisi | Copernicus Sentinel-2 L2A yüzey yansıtım değerleri, sahne sınıflandırma katmanıyla (SCL) filtrelenir. Altı bant, her bölgenin yerel WGS 84 / UTM sisteminde 20 m çözünürlüklü ortak bir ızgaraya taşınır. |
| Arazi örtüsü | **XGBoost**, ESA WorldCover 2020 ve 2021 etiketleriyle eşleştirilmiş **181.552 örnek** üzerinde eğitildi. Model 24 değişken kullanır. Bunlar arasında spektral bantlar, NDVI, MNDWI, NDBI ve NBR gibi indisler ile 5 × 5 ve 11 × 11 hücrelik komşuluk istatistikleri bulunur. |
| Mekânsal analiz | Geçiş matrisi altı sınıfı kapsar. Ağaç örtüsü, çalı ve ot, tarım, yapılı yüzey, çıplak veya seyrek zemin ve açık su arasındaki geçişler hektar cinsinden hesaplanır. Sınırı kesen hücreler, yalnızca poligon içinde kalan alanları oranında hesaba katılır. |
| 2026–2030 | Üç XGBoost modeli (standart, değişim ağırlıklı ve SMOTE destekli) ile iki yapay sinir ağının puanları birleştirilir. Ağlardan biri ağırlıklı çapraz entropi, diğeri Focal Loss ile eğitildi. |
| 2031–2040 | Her sınıf için geçmiş gözlemlerden ve modelden elde edilen yıllık geçiş oranları kullanılır. İki kaynak da mevcutsa gözlemlerin ağırlığı %60, modelin ağırlığı %40’tır. |

Eğitim dışında tutulan yedi kesitteki 70.000 hücrenin **%69,04**’ünde model ve ESA WorldCover aynı sınıfı belirledi. WorldCover da uydu görüntülerinden üretildiği için bu oran sahadaki doğruluğu tek başına göstermez. Gelecek haritaları, seçilen varsayımlara bağlı senaryolardır.

## Web uygulamasının mimarisi

Bu depo web uygulamasını ve önceden üretilmiş analiz verilerini içerir. Model eğitimi web uygulamasının dışında yürütülür. **JavaScript** ve **Canvas 2D** ile harita çizimi, poligon kesişimleri, senaryo hesapları ve dışa aktarım tarayıcıda gerçekleşir.

[Node.js derleme betiği](build.mjs), `parts/` altındaki dosya parçalarını birleştirir ve [manifest.json](manifest.json) içindeki SHA-256 özetlerini doğrular. Cloudflare Pages, `dist/` dizinini yayımlar.

### Yerel çalıştırma

Node.js ve Python 3 ile çalışır. Ek npm paketi veya API anahtarı gerekmez.

```sh
git clone https://github.com/TugceTay/terratrace.git
cd terratrace
node build.mjs
python3 -m http.server 8080 --bind 127.0.0.1 --directory dist
```

[Yerel uygulamayı aç](http://127.0.0.1:8080/). Windows’ta son komutta `python3` yerine `py -3` kullanılabilir.

---

[Tuğçe Tay](https://tugcetay.tr/) · Geomatik Mühendisi ve Yazılım Geliştirici
