# Dynamic World V1

[Doğrulama sayfası](https://terratrace.tugcetay.tr/dogrulama) üzerinden tek çekim için betik alınabilir. Bu dosya bütün pilotu aynı kuralla çalıştırmak içindir. [Etkin bir Earth Engine projesi](https://developers.google.com/earth-engine/guides/access) gerekir. Kimlik doğrulaması kendi bilgisayarınızda kalır.

## Kullanılan görüntüler

Üç kesitin 2018–2026 dönemindeki 27 gözlemi, [çekim listesinde](../dist/uyum/sahneler.json) kayıtlı 11 farklı Dynamic World V1 görüntüsünden elde edildi. Başlangıç zamanı, tarih ve T35SNB karosu ile aranan 10 çekimde birer eşleşme bulundu. 16 Ağustos 2024 için iki kayıt döndü. TerraTrace’in kullandığı [L2A](https://earth-search.aws.element84.com/v1/collections/sentinel-2-l2a/items/S2B_35SNB_20240816_0_L2A) ve [karşılık gelen L1C](https://earth-search.aws.element84.com/v1/collections/sentinel-2-l1c/items/S2B_35SNB_20240816_0_L1C) kayıtları aynı veri şeridi başlangıcını taşıyor. Bu yüzden 20240816T084559_20240816T085951_T35SNB kullanıldı. [085017 kaydı](https://earth-search.aws.element84.com/v1/collections/sentinel-2-l1c/items/S2B_35SNB_20240816_1_L1C) bu bölgeleri kapsamıyor. Boş pikseller başka bir görüntüyle doldurulmadı.

Earth Engine Code Editor üzerinden 10 m etiket bandı alındı. EPSG 32635 ızgarası ilgili kesitin sol üst köşesinden başlar. Genişlik ve yükseklik TerraTrace ızgarasının iki katıdır. Dağıtılan 20 m katmanlar, her hücredeki dört kaynaktan üretildi. İkili karşılaştırmalarda iki haritada, ortak alan karşılaştırmalarında üçünde birden kullanılabilen hücreler hesaba girer. Dünya örtüsü ürünlerindeki ortak girdiler nedeniyle bu sonuçlar bağımsız saha doğruluğu olarak kullanılamaz.

## Toplu işlem

Python 3.11+, NumPy, Earth Engine Python API ve Node.js 24 gerekir. Depo kökünden çalıştırın. Örnek komutta proje kimliğini kayıtlı projenizle değiştirin. İki filtre kaldırıldığında üç kesitteki 27 gözlem işlenir. Önceki dosyaların üzerine yazılmaz.

```sh
python -m pip install earthengine-api numpy
earthengine authenticate
python tools/dynamicworld.py --project PROJE_KIMLIGI --site cokertme --year 2021 --out ../dw
node tools/katman.cjs ../dw/TerraTrace_DW_cokertme_2021-08-17.geojson
```

Çıktı, web sayfasında yerel olarak açılabilir. Kaynağı doğrulanan verileri derlemeye eklemek için aşağıdaki komutlar kullanılabilir. İlk komut yalnızca yerel çalışma kopyasının dönüştürülmüş katmanını, alan dizinini ve manifest dosyasını günceller. Kabuğunuz joker karakterleri açmıyorsa dosya yollarını ayrı yazın.

```sh
node tools/katman.cjs --apply ../dw/*.geojson
node build.mjs
node test/uyum.cjs
```

Çekim günü, Sentinel-2 başlangıç zamanı, MGRS karosu ve tam görüntü kimliği eşleştirilir. Bu filtrelerden sonra tekil kayıt yoksa o gözlem atlanır. Kaynak bulut maskesi korunur. Yalnızca etiket bandı kullanılır. 10 m piksellerde 0 sudur, 9 betiğin eksik veri kodudur. Su altında kalmış bitki örtüsü ve kar/buz dışarıda tutulur. Dört pikselde alanı en büyük ortak sınıf seçilir. Eksik, eşit veya kapsam dışı bir bileşen varsa ilgili kurallar `dist/uyum/hesap.js` içindedir.

Dosya denetimi biçim, kod, boyut ve çekim alanlarını doğrular. Dosyanın gerçekten belirtilen kaynaktan alındığını kanıtlamaz. Yalnızca doğrulanmış kaynak çıktıları yayımlanmalıdır. İkili ve üçlü eşleştirme ürün uyumunu ölçer. Bağımsız referans değildir.

[Dynamic World V1](https://developers.google.com/earth-engine/datasets/catalog/GOOGLE_DYNAMICWORLD_V1) • [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). This dataset is produced for the Dynamic World Project by Google in partnership with National Geographic Society and the World Resources Institute. Contains modified Copernicus Sentinel data [2015-present]. Altı ortak sınıfa yeniden sınıflandırılmıştır.
