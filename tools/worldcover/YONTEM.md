# ESA WorldCover karşılaştırma katmanları

Çökertme, Akbelen ve Bafa için 2020 v100 ve 2021 v200 katmanları, ESA'nın **N36E027** yıllık arazi örtüsü verisinden türetildi. Kaynaktaki iki yılın algoritmaları farklıdır. İki haritanın farkından yangın etkisi veya arazi değişimi çıkarılamaz. WorldCover etiketleri TerraTrace eğitiminde de kullanıldı. Karşılaştırma, iki ürün arasındaki uyumu gösterir.

## Yeniden üretim

Linux üzerinde Python 3.11+, NumPy, pyproj, GDAL Python bağları ve C++17 derleyicisi gerekir. Aşağıdaki komutları bu dizinde çalıştırın. İlk komutta ızgara klasörü olarak TerraTrace içindeki `dist/puan` dizininin yolunu kullanın.

```sh
python3 prepare.py --grids /tam/yol/dist/puan --cogs ./cache --out ./sonuc
python3 test_overlay.py --cogs ./cache --out ./sonuc
```

İlk çalıştırmada iki kaynak GeoTIFF indirilir. Sonraki çalıştırmalarda önbellekteki dosyalar kullanılır. Betik her kaynağın özetini kontrol eder. GDAL, kaynakları kendi coğrafi ızgarasında okur. pyproj, komşu piksellerin paylaştığı köşe noktalarını WGS 84 koordinatlarından UTM 35N sistemine (EPSG 32635) dönüştürür.

## Alan ve sınıf kuralları

1. Her kaynak pikselinin dört köşesi doğru parçalarıyla birleştirilir. Bu dörtgenin her 20 × 20 m hedef hücreyle kesişimi kırpılarak düzlem alanı hesaplanır.
2. ESA kodlarından 10 ağaç, 20 ve 30 çalı ve ot, 40 tarım, 50 yapılı, 60 çıplak veya seyrek yüzey, 80 su olarak eşlenir. Her sınıfın kesişim alanları toplanır. En büyük alanı kaplayan sınıf seçilir. Tüm payların hücre başına 400 m² ettiği kontrol edilir.
3. Hücrenin herhangi bir kısmında eksik veri varsa kod 0, aksi halde kapsam dışı sınıf (70, 90, 95, 100) varsa 8 kullanılır. En büyük alanlar eşitse kod 7 verilir. Sayısal tolerans, tam hücre alanının 10⁻¹⁰ katıdır. Önceki eğitimde çalı ve ot grubuna alınan 90 kodu bu eşlemede hariç tutulur.
4. Hedef hücrelerin tamamına sınıf verilir. Çalışma alanı sınırı ve TerraTrace’in veri kapsamı, karşılaştırmanın sonraki aşamasında uygulanır. Çıktı JSON dosyasındaki `bytes` alanı satır sırasındaki işaretsiz 8 bit kodların gzip ve Base64 ile saklanmış halidir.

Test betiği dört yapay geometri örneğine ek olarak altı katmanda toplam 1.037 hücre kontrolünü GDAL/OGR poligon kesişimi ile yeniden hesaplar. Bu denetim yazılımın alan hesabını sınar. Bağımsız arazi gözlemi sağlamaz.

## Katkı ve lisans

[ESA WorldCover](https://esa-worldcover.org/en/data-access) • 2020 v100 ve 2021 v200 kaynak haritaları • [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Sınıflar birleştirilmiş, alanlar yerel 20 m ızgaraya aktarılmıştır.

- ESA WorldCover project 2020 / Contains modified Copernicus Sentinel data (2020) processed by ESA WorldCover consortium.
- ESA WorldCover project 2021 / Contains modified Copernicus Sentinel data (2021) processed by ESA WorldCover consortium.

## Sulak alan eşlemesinin etkisi

Boş bir çalışma dizininde `python3 /tam/yol/tools/worldcover/sulak.py /tam/yol/cache` komutunu çalıştırın. `sulak.json`, ESA 90 sınıfı çalı ve ot grubuna alındığında değişen hücrelerin sıfırdan başlayan satır sıralı dizinini ve yeni kodunu içerir. Ana katmanlar değişmez. Kaynaklar ve hücre kesişim hesabı aynıdır. Sayfa, iki eşlemenin sonuçlarını aynı TerraTrace haritasında ve her eşlemenin kendi geçerli alanı üzerinden hesaplar. Bu karşılaştırmada Dynamic World maskesi veya arşivin örnek noktaları kullanılmaz.
