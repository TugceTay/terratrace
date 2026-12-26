'use strict';
// Rows are the product shown on the right. Columns are the product on the left.
const MapAgreement = (() => {
  const collection='GOOGLE/DYNAMICWORLD/V1';
  const names=['Kapsam dışı','Ağaç örtüsü','Çalı ve ot','Tarım','Yapılı yüzey','Çıplak / seyrek','Açık su','Eşit pay','Eşleşmeyen sınıf'];
  const valid = c => c>=1 && c<=6;
  function check(cond,msg){ if(!cond)throw Error(msg) }
  function cells(text,n){
    const data=new Uint8Array(n);let offset=0;
    for(const b of atob(text)){
      const code=b.charCodeAt(0),end=offset+1+(code>>3);
      data.fill(code&7,offset,end);offset=end;
    }
    check(offset===n,'TerraTrace katmanı eksik.');
    return data;
  }
  function weights(mask,edges,expected){
    const out=Float64Array.from(mask,v=>v===7?0:.04);
    for(const [id,ha] of edges){
      check(Number.isInteger(id)&&id>=0&&id<mask.length&&ha>=0&&ha<=.04000001,'Geçersiz sınır payı.');
      out[id]=ha;
    }
    const area=out.reduce((a,b)=>a+b,0);
    check(Math.abs(area-expected)<.00001,'Kesit yüzölçümü doğrulanamadı.');
    return out;
  }
  const sameGrid = (a,b)=>a && b && ['w','h','x0','y0','epsg','step'].every(k=>a[k]===b[k]);
  async function worldCover(file,target){
    check(file.site===target.site && +file.year===+target.year && sameGrid(file.grid,target.grid) &&
      file.version===({'2020':'v100','2021':'v200'})[target.year],'WorldCover sürümü veya ızgarası uyuşmuyor.');
    const zipped=Uint8Array.from(atob(file.bytes),c=>c.charCodeAt(0));
    const stream=new Blob([zipped]).stream().pipeThrough(new DecompressionStream('gzip'));
    const data=new Uint8Array(await new Response(stream).arrayBuffer());
    check(data.length===target.grid.w*target.grid.h&&data.every(c=>c<=8),'WorldCover verisi eksik.');
    return data;
  }
  // An aligned 20 m cell comprises four native 10 m observations.
  // 0 DW = water, 3 = flooded vegetation, 8 = snow. 9 is our fill value.
  const dwMap=[6,1,2,8,3,2,4,5,8,0];
  function combine(a,b,c,d){
    if(!a||!b||!c||!d)return 0;
    if(a===8||b===8||c===8||d===8)return 8;
    if(a===b||a===c||a===d){
      if((a===b&&c===d&&a!==c)||(a===c&&b===d&&a!==b)||(a===d&&b===c&&a!==b))return 7;
      return a;
    }
    return b===c||b===d?b:c===d?c:7;
  }
  function dynamic(doc,scene){
    const {grid:g,date,site,datatake,tile}=scene;
    check(doc?.type==='FeatureCollection'&&Array.isArray(doc.features)&&doc.features.length>0&&doc.features.length<=24,'Beklenen dosya TerraTrace için üretilmiş Dynamic World GeoJSON.');
    const rows=new Array(2*g.h).fill(null);
    let image=null;
    for(const f of doc.features){
      const p=f?.properties;
      check(f?.type==='Feature'&&p&&p.format==='TT-DW-1'&&p.collection===collection&&p.site===site&&p.date===date,'Kesit veya tarih farklı. Doğru alanı ve yılı seçin.');
      check(p.crs==='EPSG:'+g.epsg&&p.left===g.x0&&p.top===g.y0&&p.width===g.w*2&&p.height===g.h*2&&p.cell===10,'Dynamic World ızgarası farklı.');
      check(typeof p.image==='string'&&/^\d{8}T\d{6}_\d{8}T\d{6}_T\d{2}[A-Z]{3}$/.test(p.image)&&p.image.startsWith(datatake+'_')&&p.image.endsWith('_T'+tile)&&p.image===scene.image&&(!image||image===p.image),'Sentinel-2 çekimi, veri şeridi veya karo eşleşmiyor.');
      image=p.image;
      const block=typeof p.rows==='string'?JSON.parse(p.rows):p.rows;
      check(Number.isInteger(p.start)&&p.start>=0&&Array.isArray(block)&&block.length>0&&p.start+block.length<=rows.length,'Satır aralığı geçersiz.');
      for(let j=0;j<block.length;j++){
        const line=block[j];
        check(rows[j+p.start]===null&&Array.isArray(line)&&line.length===g.w*2&&line.every(k=>Number.isInteger(k)&&k>=0&&k<=9),'Eksik, yinelenen veya geçersiz piksel.');
        rows[j+p.start]=Uint8Array.from(line,k=>dwMap[k]);
      }
    }
    check(rows.every(Boolean),'Dynamic World satırları eksik.');
    const data=new Uint8Array(g.w*g.h);
    for(let y=0;y<g.h;y++){
      const upper=rows[y*2],lower=rows[y*2+1];
      for(let x=0;x<g.w;x++){
        const j=x*2;
        data[y*g.w+x]=combine(upper[j],upper[j+1],lower[j],lower[j+1]);
      }
    }
    return {data,image};
  }
  function summarize(mat){
    const right=mat.map(r=>r.reduce((a,b)=>a+b,0));
    const left=mat.map((_,i)=>mat.reduce((s,r)=>s+r[i],0));
    const area=right.reduce((a,b)=>a+b,0);
    const agree=mat.reduce((s,r,j)=>s+r[j],0);
    const po=area?agree/area:null;
    const pe=area?right.reduce((s,v,i)=>s+v*left[i],0)/(area*area):null;
    const k=area&&1-pe>1e-12?(po-pe)/(1-pe):null;
    const scores=mat.map((r,j)=>({
      left:left[j]?r[j]/left[j]:null,right:right[j]?r[j]/right[j]:null,
      f1:right[j]+left[j]?2*r[j]/(right[j]+left[j]):null
    }));
    return {mat,area,agree,po,pe,k,scores,left,right};
  }
  function compare(a,b,w,third=null){
    check(a.length===w.length && b.length===w.length && (!third||third.length===w.length),'Raster boyutları tutarsız.');
    const mat=Array.from({length:6},()=>Array(6).fill(0));
    const mask=new Uint8Array(w.length);
    let total=0,ties=0,other=0,missing=0,unpaired=0;
    for(let i=0;i<w.length;i++){
      if(w[i]<=0)continue;
      const x=a[i],y=b[i],z=third?third[i]:1;
      total+=w[i];mask[i]=3;
      if(!valid(x)||!valid(y)||!valid(z)){
        if(!x||!y||!z)missing+=w[i];
        else if(x===8||y===8||z===8)other+=w[i];
        else if(x===7||y===7||z===7)ties+=w[i];
        else unpaired+=w[i];
        continue;
      }
      mat[y-1][x-1]+=w[i];mask[i]=x===y?1:2;
    }
    const r=summarize(mat);
    check(!unpaired && Math.abs(r.area+ties+other+missing-total)<1e-6,'Ortak alanın toplamı tutarsız.');
    return {...r,mask,total,other,missing,ties};
  }
  // The Code Editor creates a private, temporary download. No key or Drive access is requested by TerraTrace.
  function gee(scene){
    const {site,date,datatake,tile,grid:g}=scene;
    return `// TerraTrace • ${site} • ${date} • Dynamic World V1
// Yalnızca aynı Sentinel-2 çekimi ve karosu. Yakın tarihe geçilmez.
var spec = ${JSON.stringify({site,date,datatake,tile,grid:g,image:scene.image})};
var collection = 'GOOGLE/DYNAMICWORLD/V1';
var candidates = ee.ImageCollection(collection)
  .filterDate(spec.date, ee.Date(spec.date).advance(1,'day'))
  .filter(ee.Filter.stringStartsWith('system:index',spec.datatake + '_'))
  .filter(ee.Filter.stringEndsWith('system:index','_T' + spec.tile))
  .filter(ee.Filter.eq('system:index',spec.image));
candidates.aggregate_array('system:index').evaluate(function(ids, error) {
  if (error) {print(error);return;}
  if (ids.length !== 1) {print('Tam bir çekim bekleniyor. Bulunan kayıtlar',ids);return;}
  var g = spec.grid, crs = 'EPSG:' + g.epsg;
  var im = ee.Image(collection + '/' + ids[0]).select('label');
  var grid = [10,0,g.x0,0,-10,g.y0];
  var raster = im.unmask(9,false).toUint8().reproject({crs: crs,crsTransform: grid});
  var features = [];
  for (var r=0; r<2*g.h; r+=96) {
    var end = Math.min(2*g.h,r+96);
    var region = ee.Geometry.Rectangle([g.x0+1,g.y0-end*10+1,g.x0+20*g.w-1,g.y0-r*10-1],crs,false);
    var block = raster.sampleRectangle({region:region,properties:[],defaultValue:9});
    features.push(ee.Feature(null,{
      format:'TT-DW-1',collection:collection,site:spec.site,date:spec.date,image:ids[0],
      width:2*g.w,height:2*g.h,crs:crs,cell:10,left:g.x0,top:g.y0,start:r,
      rows:ee.Array(block.get('label')).toList()
    }));
  }
  print('Dynamic World V1',ids[0]);
  var url = ee.FeatureCollection(features).getDownloadURL({
    format:'geojson',filename:'TerraTrace_DW_'+spec.site+'_'+spec.date
  });
  print(ui.Label('TerraTrace için GeoJSON indir', {color:'1155cc'}, url));
});`;
  }
  return {names,valid,weights,cells,sameGrid,worldCover,combine,dynamic,summarize,compare,gee};
})();
if(typeof module==='object')module.exports=MapAgreement;
function agreementTiff(grid, description = 'TerraTrace | Map agreement') {
  const {width:w, height:h, x0, y0, dx, dy, epsg, values} = grid;
  const n = w*h, utm = (epsg>=32601 && epsg<=32660)||(epsg>=32701 && epsg<=32760);
  if ((!utm && epsg !== 4326) || !Number.isInteger(w) || !Number.isInteger(h) ||
      w <= 0 || h <= 0 || n > 0x3ffff000 || values?.length !== n ||
      ![x0,y0,dx,dy].every(Number.isFinite) || dx <= 0 || dy <= 0)
    throw new Error('Raster boyutu, piksel ölçüsü veya koordinat sistemi hatalı.');
  const ascii = s => Array.from(String(s).slice(0,2048).normalize('NFD')
    .replace(/[\u0300-\u036f]/g,'').replace(/ı/g,'i').replace(/[^ -~]/g,'?')+'\0', c => c.charCodeAt(0));
  const keys = [1,1,0,4, 1024,0,1,utm?1:2, 1025,0,1,1,
                utm?3072:2048,0,1,epsg, utm?3076:2054,0,1,utm?9001:9102];
  const strip = [0];
  const tags = [[256,4,[w]], [257,4,[h]], [258,3,[32]], [259,3,[1]], [262,3,[1]],
                [270,2,ascii(description)], [273,4,strip], [277,3,[1]], [278,4,[h]],
                [279,4,[4*n]], [284,3,[1]], [339,3,[3]], [33550,12,[dx,dy,0]],
                [33922,12,[0,0,0,x0,y0,0]], [34735,3,keys], [42113,2,ascii('-9999')]];
  const bytes = {2:1,3:2,4:4,12:8};
  let end = 8 + 2 + 12*tags.length + 4;
  for (const t of tags) {
    const size = bytes[t[1]]*t[2].length;
    if (size > 4) { t[3] = Math.ceil(end/8)*8; end = t[3]+size; }
  }
  const start = strip[0] = Math.ceil(end/8)*8;
  const out = new Uint8Array(start+4*n), v = new DataView(out.buffer);
  const write = {2:(p,x)=>v.setUint8(p,x), 3:(p,x)=>v.setUint16(p,x,true),
                 4:(p,x)=>v.setUint32(p,x,true), 12:(p,x)=>v.setFloat64(p,x,true)};
  out.set([73,73,42,0,8,0,0,0]);
  write[3](8,tags.length);
  tags.forEach(([id,type,data,offset],i) => {
    const p = 10 + 12*i;
    write[3](p,id); write[3](p+2,type); write[4](p+4,data.length);
    if (offset) write[4](p+8,offset);
    data.forEach((x,j)=>write[type]((offset || p+8)+j*bytes[type],x));
  });
  for (let i=0; i<n; i++)
    v.setFloat32(start+4*i,Number.isFinite(values[i]) ? values[i] : -9999,true);
  return out;
}
