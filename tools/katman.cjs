'use strict';
// Create precomputed public assets from reviewed, exact-scene TT-DW-1 files.
// No access tokens, raw files, GeoJSON properties or personal data are copied.
const path=require('node:path'), fs=require('node:fs');
const crypto=require('node:crypto'), zlib=require('node:zlib');
const A=require('../dist/uyum/hesap.js');
const root=path.join(__dirname,'..');
const load=file=>JSON.parse(fs.readFileSync(file,'utf8'));
const sites=load(path.join(root,'dist/uyum/alanlar.json'));
const scenes=load(path.join(root,'dist/uyum/sahneler.json'));
const argv=process.argv.slice(2);
const apply=argv[0]==='--apply';
if(apply)argv.shift();
if(!argv.length)throw Error('GeoJSON dosyası bekleniyor.');
const manifest=load(path.join(root,'manifest.json'));
const files=new Map();
for(const file of argv){
  if(fs.statSync(file).size>12*1024*1024)throw Error('Dosya sınırı aşıldı.');
  const doc=load(file), {site,date}=doc.features[0].properties;
  const year=date.slice(0,4);
  const meta=sites[site], rec=scenes.find(x=>x.date===date);
  if(!Object.hasOwn(sites,site)||!rec||meta.dates[year]!==date||
       meta.products[year].split('_')[1]!==rec.tile)throw Error('Kesit ve tarih uyuşmuyor.');
  const {data,image}=A.dynamic(doc,{site,grid:meta.grid,...rec});
  if(!data.some(A.valid))throw Error('Ortak sınıfa dönüştürülebilen veri yok.');
  const name='dw-'+site+'-'+year+'.json';
  const key='dist/uyum/'+name;
  if(files.has(key))throw Error('Aynı kesit ve yıl iki kez seçildi.');
  const bytes=zlib.gzipSync(data,{level:9}).toString('base64');
  files.set(key,JSON.stringify({site,year,date,grid:meta.grid,image,bytes})+'\n');
  meta.dw[year]=name;
  console.log(site,date,image,'geçerli hücre',data.reduce((a,v)=>a+Number(A.valid(v)),0));
}
if(apply){
  files.set('dist/uyum/alanlar.json',JSON.stringify(sites)+'\n');
  for(const [key,body] of files){
    const hash=crypto.createHash('sha256').update(body).digest('hex');
    const old=manifest.find(r=>r.path===key);
    if(old)old.sha256=hash;else manifest.push({path:key,parts:[],sha256:hash});
  }
  files.set('manifest.json',JSON.stringify(manifest,null,2)+'\n');
  for(const [key,body] of files)fs.writeFileSync(path.join(root,key),body);
}else console.log('Kontrol tamamlandı. Değişiklik yapılmadı.');
