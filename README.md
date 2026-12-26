<picture>
  <source media="(prefers-color-scheme: dark)" srcset="dist/marka/TerraTrace-koyu-zemin.svg">
  <img align="right" width="92" src="dist/marka/TerraTrace.svg" alt="TerraTrace">
</picture>

# TerraTrace

TerraTrace, uydu görüntülerini kullanarak arazi örtüsündeki değişimi ölçen ve farklı gelecek senaryolarını haritada karşılaştıran bir **coğrafi analiz uygulamasıdır**. Uzaktan algılama, makine öğrenmesi ve coğrafi bilgi sistemlerini bir araya getirir.

**[Uygulamayı aç](https://terratrace.tugcetay.tr/)** · [Kullanım kılavuzu](https://terratrace.tugcetay.tr/kilavuz) · [Bilimsel yöntem](https://terratrace.tugcetay.tr/yontem) · [Kaynakça](https://terratrace.tugcetay.tr/yontem#kaynakca) · [Kapsam ve güvenilirlik](https://terratrace.tugcetay.tr/sinirlar)

## Çökertme’de ağaç örtüsü nasıl değişti?

| 15 Ağustos 2020 | 15 Ağustos 2023 | 9 Ağustos 2026 |
| :---: | :---: | :---: |
| ![Çökertme kıyısında yoğun ağaç örtüsü](dist/gozlem/cokertme-2020.jpg) | ![Aynı kesitte açık renkli yamaçlar](dist/gozlem/cokertme-2023.jpg) | ![Aynı yamaçlarda bitki örtüsünün dağılımı](dist/gozlem/cokertme-2026.jpg) |

<sub>Çökertme, Milas · Sentinel-2 L2A · Contains modified Copernicus Sentinel data 2020, 2023, 2026.</sub>

2020 ve 2026 görüntülerinin ikisinde de sınıflandırılabilen ortak alan 2.120,31 hektar. Bu alanda ağaç örtüsü 1.144,81 hektardan 532,99 hektara geriledi. **Sınıflanmış alandaki net fark −611,82 hektar.** Puan eşiği 50 ve 60 olduğunda ortak alan da değişir. Fark sırasıyla −801,90 ve −445,15 hektar olur. [Değişim haritası](https://terratrace.tugcetay.tr/?alan=cokertme&katman=degisim&ilk=2020&son=2026&sinif=1), ağaç örtüsünün nerede azaldığını, nerede arttığını ve nerede korunduğunu ayrı ayrı gösterir.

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

## Sonuçları yorumlama

Keşfet’te seçilen dönem ve sınıf Tam Atlas’a aktarılır. Arazi raporu, karşılaştırılan alanı, sınıf giriş ve çıkışlarını ve ek kontrolleri birlikte gösterir. 50, 55 ve 60 puanla yapılan hesaplarda veya ikinci tarihin dört yönde 4 m kaydırıldığı sabit alan deneyinde yön tersine dönerse sonuç “Yön belirsiz” olarak işaretlenir. 2022, 2025 ve 2026 için mayıs ve ağustos çekimleri ayrıca karşılaştırılabilir. [Kontrollerin kapsamı](https://terratrace.tugcetay.tr/sinirlar.html#duyarlilik)

Senaryolar tam kesit üzerinde hesaplanır ve sonra seçilen sınıra kırpılır. 61 kesitin geçmiş sınamasında 2022–2026 ve 2023–2026 dönemi için geçiş F1 puanları sırasıyla 0,3617 ve 0,4016 oldu. Saha doğrulaması ve 2035–2040 için eşdeğer uzunlukta bağımsız bir sınama henüz yok.

## Harita uyumu ve doğrulama

[Karşılaştırmayı aç](https://terratrace.tugcetay.tr/dogrulama.html) · [WorldCover katmanlarının üretimi](tools/worldcover/YONTEM.md) · [Dynamic World toplu veri işlemi](tools/DYNAMIC_WORLD.md)

Çökertme, Akbelen ve Bafa’da 2020 ve 2021 yıllık ESA WorldCover haritaları ile TerraTrace’in ağustos sınıflarını aynı 20 m hücrelerde inceleyebilirsiniz. Matris hücreleri haritada seçilebilir. Hektar tablosu CSV, uyum haritası GeoTIFF olarak indirilir. Yedi kesitlik örnek testi ile kesit içindeki alan hesabı ayrı gösterilir. WorldCover eğitimde kullanıldığı için uyum puanları bağımsız saha doğruluğu sağlamaz.

Üç kesitin 2018–2026 ağustos çekimlerine ait 27 Dynamic World V1 katmanını [haritada açabilirsiniz](https://terratrace.tugcetay.tr/dogrulama?alan=cokertme&yil=2021&urun=TD&ortak=1). 2020 ve 2021 için üç ürünün ortak alanı ayrıca hesaplanır. Bu alanda üç harita çiftinin uyumu, Cohen Kappa katsayıları ve üçünün aynı sınıfı verdiği yüzölçümü birlikte gösterilir. Yöntem bölümünde ESA 90 sulak alan sınıfının etkisi incelenebilir.

[57 karşılaştırma (CSV)](dist/uyum/karsilastirmalar.csv) her çiftin kendi alanında 39, üç ürünün ortak alanında 18 sonuç içerir. [Çökertme örneği](https://terratrace.tugcetay.tr/kilavuz#harita-uyumu) ile matrisi okuyabilir, [uyum ve Kappa hesabını](https://terratrace.tugcetay.tr/yontem#olcutler) ve [bağımsız doğrulamanın durumunu](https://terratrace.tugcetay.tr/sinirlar#harita-uyumu) inceleyebilirsiniz. TerraTrace ve Dynamic World aynı Sentinel-2 çekimlerine dayandığı için iki ürünün hataları ortak olabilir.

Yayımlanan sonuçları görmek için Google hesabı gerekmez. Kendi çekim kontrolünüzü yapmak için seçili görüntünün Earth Engine betiğini Code Editor’da çalıştırabilirsiniz. GeoJSON dosyası tarayıcıda işlenir. Hesap bilgisi veya API anahtarı uygulamaya girilmez. Yüklenen yerel katman bu oturuma özeldir. Tam görüntü kimliği eşleşmeyen dosyalar kabul edilmez.

Dış ürünler [ESA WorldCover](https://esa-worldcover.org/en/data-access) ve [Google Dynamic World V1](https://developers.google.com/earth-engine/datasets/catalog/GOOGLE_DYNAMICWORLD_V1) için [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) geçerlidir. Contains modified Copernicus Sentinel data. Ortak sınıflar ve kapsam kuralları uygulamanın yöntem bölümündedir.

Node.js 24 ile sırasıyla harita hesaplarını, 57 satırlık CSV’yi ve belgelere aktarılan sonuçları denetleyebilirsiniz.

```sh
node test/uyum.cjs
node test/karsilastirmalar.cjs
node test/belgeler.cjs
```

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
