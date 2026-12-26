'use strict';
// Node 24 · node test/karsilastirmalar.cjs [--write]
// T = TerraTrace, D = Dynamic World, E = ESA WorldCover.
// İlk iki harf karşılaştırılan çifti, varsa son harf ortak alanı daraltan ürünü gösterir.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {gunzipSync} = require('node:zlib');
const api = require('../dist/uyum/hesap.js');

const dist = path.resolve(__dirname, '..', 'dist');
const output = path.join(dist, 'uyum', 'karsilastirmalar.csv');
const read = file => JSON.parse(fs.readFileSync(path.join(dist, file), 'utf8'));
const sites = read('uyum/alanlar.json');
const clips = read('veri/degisim.json');
const scenes = read('uyum/sahneler.json');
const names = {cokertme:'Çökertme', akbelen:'Akbelen', bafa:'Bafa'};
const maps = {T:'TerraTrace', D:'Dynamic World V1', E:'ESA WorldCover'};
const header = [
  'Kesit', 'Çekim tarihi', 'Kod', 'Harita A', 'Harita B', 'Ortak maske', 'Maskeyi sınırlayan üçüncü ürün',
  'Kesit ha', 'Ortak ha', 'Kapsam %', 'Eşleşen ha', 'Ayrışan ha', 'Uyum %', 'Cohen Kappa',
  'Üçü de aynı ha', 'Üçü de aynı / ortak alan %', 'Kapsam dışı ha', 'Eksik veya eşik altı ha',
  'Dışlanan sınıf ha', 'Eşit pay ha', 'TerraTrace puan eşiği', 'TerraTrace Sentinel-2 ürün kimliği',
  'Dynamic World görüntü kimliği', 'WorldCover yılı', 'WorldCover sürümü', 'WorldCover kaynak adresi'
];
const close = (a,b) => assert(Math.abs(a-b)<1e-6, a+' ≠ '+b);
function field(x) {
  if (typeof x === 'number') {
    assert(Number.isFinite(x));
    return Number.isInteger(x) ? String(x) : x.toFixed(8).replace('.', ',');
  }
  assert.equal(typeof x, 'string');
  return '"'+x.replaceAll('"','""')+'"';
}

async function build() {
  const rows = [header], counts = {TD:0, TE:0, ED:0, TED:0, TDE:0, EDT:0};
  const images = new Set();
  for (const [site,name] of Object.entries(names)) {
    const spec = sites[site], grid = spec.grid, size = grid.w * grid.h;
    const observations = read('gozlem/'+site+'.json');
    for (const [year,date] of Object.entries(spec.dates)) {
      const scene = scenes.find(s => s.date === date);
      assert.equal(date.slice(0,4), year);
      const product = spec.products[year];
      assert(product.includes('_'+scene.tile+'_'+date.replaceAll('-','')+'_'));
      const raw = api.cells(observations[year], size);
      const w = api.weights(raw, clips[site].weights, spec.ha);
      // 7 TerraTrace'te kesit dışı, diğer ürünlerde eşit paydır.
      const T = raw.map(x => x===7 ? 0 : x);
      close(w.reduce((sum,ha,i) => sum+(T[i] ? ha : 0), 0), spec.classified[year]);
      const dw = read('uyum/'+spec.dw[year]);
      assert.deepEqual([dw.site,dw.year,dw.date,dw.grid,dw.image], [site,year,date,grid,scene.image]);
      const D = gunzipSync(Buffer.from(dw.bytes, 'base64'));
      assert(D.length===size && D.every(v => v<=8));
      images.add(dw.image);
      const esa = ['2020','2021'].includes(year) ? read('uyum/'+site+'-'+year+'.json') : null;
      const layers = {T,D};
      let common = 0, identical = 0;
      if (esa) {
        const E = layers.E = await api.worldCover(esa,{site,year,grid});
        assert(esa.source.endsWith('/ESA_WorldCover_10m_'+year+'_'+esa.version+'_N36E027_Map.tif'));
        // Üçlü ortak alanı ve üç etiketin birden eşleştiği alanı doğrudan hesapla.
        for (let i=0; i<size; i++) {
          if (T[i] && D[i]>=1 && D[i]<=6 && E[i]>=1 && E[i]<=6) {
            common += w[i];
            if (T[i]===D[i] && D[i]===E[i]) identical += w[i];
          }
        }
      }
      for (const code of esa ? Object.keys(counts) : ['TD']) {
        const [a,b,c] = code;
        const q = api.compare(layers[a], layers[b], w, c ? layers[c] : null);
        const hasT = code.includes('T'), hasD = code.includes('D'), hasE = code.includes('E');
        assert(q.area>0 && q.agree<=q.area && Number.isFinite(q.k));
        if (c) {
          close(q.area, common);
          assert(identical<=q.agree+1e-6);
        }
        const row = [
          name, date, code, maps[a], maps[b], c ? 'Üçlü' : 'İkili', c ? maps[c] : '',
          spec.ha, q.area, 100*q.area/spec.ha, q.agree, q.area-q.agree, 100*q.po, q.k,
          c ? identical : '', c ? 100*identical/common : '', spec.ha-q.area, q.missing, q.other, q.ties,
          hasT ? 55 : '', hasT ? product : '', hasD ? 'GOOGLE/DYNAMICWORLD/V1/'+dw.image : '',
          hasE ? year : '', hasE ? esa.version : '', hasE ? esa.source : ''
        ];
        assert.equal(row.length, header.length);
        rows.push(row);
        counts[code]++;
      }
    }
  }
  assert.equal(images.size, 11);
  assert.deepEqual(counts, {TD:27, TE:6, ED:6, TED:6, TDE:6, EDT:6});
  return '\uFEFF'+rows.map(row => row.map(field).join(';')).join('\n')+'\n';
}

async function run() {
  const args = process.argv.slice(2);
  assert(!args.length || (args.length===1 && args[0]==='--write'), 'Tek seçenek --write');
  const csv = await build();
  if (args.length) fs.writeFileSync(output, csv, 'utf8');
  const actual = fs.readFileSync(output,'utf8').replaceAll('\r\n','\n').split('\n');
  const expected = csv.split('\n');
  assert.equal(actual.length, expected.length, 'CSV satır sayısı değişti');
  expected.forEach((line,i) => assert.equal(actual[i],line,'CSV satırı '+(i+1)+' uyuşmuyor'));
  console.log('57 karşılaştırma doğrulandı (39 ikili, 18 üçlü ortak maske).');
}
run().catch(error => { console.error(error); process.exitCode=1; });
