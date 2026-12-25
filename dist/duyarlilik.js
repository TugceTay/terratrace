'use strict';
const TerraQuality=(()=>{
 const bins=[0,.2,.8,1], signs=[0,1,2,3,4], full=[.0016,.0048,.0016,.0048,.0144,.0048,.0016,.0048,.0016];
 const valid=t=>t>0&&t<7;
 const fmt=new Intl.NumberFormat('tr-TR',{minimumFractionDigits:2,maximumFractionDigits:2});
 const num=x=>Number.isFinite(x)?(x>1e-9&&x<.005?'<0,01':fmt.format(x)):'—';
 const delta=x=>!Number.isFinite(x)?'—':Math.abs(x)<1e-9?'0,00':(x<0?'−':'+')+num(Math.abs(x));
 const signChange=vs=>vs.some(v=>v<-.005)&&vs.some(v=>v>.005);
 const empty=()=>new Float64Array(7);
 const base=t=>t>=17?t&7:0;
 function clip(poly,axis,bound,dir){
  if(!poly.length)return [];
  const out=[];let a=poly.at(-1),prev=(a[axis]-bound)*dir>=0;
  for(const b of poly){
   const now=(b[axis]-bound)*dir>=0;
   if(now!==prev){
    const f=(bound-a[axis])/(b[axis]-a[axis]);
    out.push([a[0]+f*(b[0]-a[0]),a[1]+f*(b[1]-a[1])]);
   }
   if(now)out.push(b);a=b;prev=now;
  }
  return out
 }
 function cut(poly,x,y,hi,bottom){
  return clip(clip(clip(clip(poly,0,x,1),0,hi,-1),1,y,1),1,bottom,-1)
 }
 function subareas(points,i,w,z){
  const x=i%w,y=Math.floor(i/w),ring=cut(points,x,y,x+1,y+1).map(p=>[p[0]-x,p[1]-y]);
  const out=[];
  for(let u=0;u<3;u++)for(let v=0;v<3;v++){
   const q=cut(ring,bins[u],bins[v],bins[u+1],bins[v+1]);let twice=0;
   for(let j=0;j<q.length;j++){
    const c=q[j],d=q[(j+1)%q.length];twice+=c[0]*d[1]-c[1]*d[0]
   }
   out.push(Math.abs(twice)*.02)
  }
  if(Math.abs(out.reduce((a,b)=>a+b,0)-z)>2e-8)throw Error('Sınır ile alt hücre alanları uyuşmuyor.');
  return out
 }
 async function open(record,site,grid,dates){
  const {w,h}=grid,n=w*h,years=Object.keys(record.dates);
  if(record.version!==2||record.site!==site||years.length!==9||record.grid.step!==20||
   ['w','h','x0','y0','step','epsg'].some(k=>grid[k]!=null&&grid[k]!==record.grid[k])||
   years.some((y,j)=>+y!==2018+j||dates[y]!==record.dates[y]))throw Error('Tarih veya ızgara eşleşmiyor.');
  const data=Uint8Array.fromBase64?Uint8Array.fromBase64(record.bytes):Uint8Array.from(atob(record.bytes),c=>c.charCodeAt(0));
  const raw=new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
  if(raw.length!==n*(12+Number(!!record.fire)))throw Error('Duyarlılık katmanı eksik.');
  if(globalThis.crypto?.subtle){
   const digest=await crypto.subtle.digest('SHA-256',raw);
   if(Array.from(new Uint8Array(digest),v=>v.toString(16).padStart(2,'0')).join('')!==record.sha256)throw Error('Puan katmanı değişmiş.');
  }
  const bands=Object.fromEntries(years.map((y,j)=>[y,raw.subarray(j*n,(j+1)*n)]));
  const all=new Uint8Array(n).fill(1);
  for(const layer of Object.values(bands))for(let i=0;i<n;i++){
   const t=layer[i];
   if(t&&(t>30||!valid(t&7)))throw Error('Sınıf kodu hatalı.');
   if(!base(t))all[i]=0;
  }
  const may=Object.fromEntries([2022,2025,2026].map((y,j)=>[y,raw.subarray((9+j)*n,(10+j)*n)]));
  return {record,bands,all,may,fire:record.fire?raw.subarray(12*n):null}
 }
 function scope(data,weights,poly=data.record.poly){
  const {w,h}=data.record.grid,points=poly.map(([u,v])=>[u*w,v*h]);
  if(weights.length!==w*h)throw Error('Alan ızgarası eşleşmiyor.');
  const partial=new Map();let area=0,nine=0;
  for(let i=0;i<weights.length;i++){
   const z=weights[i];if(!(z>0))continue;
   if(z<.04-1e-10)partial.set(i,subareas(points,i,w,z));
   area+=z;if(data.all[i])nine+=z
  }
  if(!(area>0))throw Error('Alan bulunamadı.');
  return {data,weights,partial,area,nine,cache:new Map()}
 }
 function calc(scope,a,b){
  const {data,weights,partial,area,nine,cache}=scope;
  const {bands,all,fire,record}=data,{w,h}=record.grid;
  if(!bands[a]||!bands[b]||+a>=+b)return null;
  const id=a+'-'+b;
  if(cache.has(id))return cache.get(id);
  const first=bands[a],last=bands[b],n=w*h;
  const follow=+b<=2024?+b+2:(+b<2026?+b+1:null),third=bands[follow];
  const low=empty(),high=empty(),net=empty(),fixed=empty(),gain=empty(),loss=empty(),start=empty();
  const springA=data.may[a],springB=data.may[b],seasonal=!!(springA&&springB);
  const spring=empty(),summer=empty();let paired=0;
  const rechecked=empty(),still=empty(),burn=empty(),moved=signs.map(empty);
  let common=0,c50=0,c60=0,shiftArea=0,excludedScore=0,excludedOptical=0;
  for(let i=0;i<n;i++){
   const z=weights[i];if(!(z>0))continue;
   const l=first[i],r=last[i],x=l&7,y=r&7;
   if(l>=9&&r>=9){c50+=z;low[x]-=z;low[y]+=z}
   if(l>=25&&r>=25){c60+=z;high[x]-=z;high[y]+=z}
   if(l<17||r<17){if(!x||!y)excludedOptical+=z;else excludedScore+=z;continue}
   common+=z;start[x]+=z;
   if(seasonal&&valid(springA[i])&&valid(springB[i])){
    paired+=z;spring[springA[i]]-=z;spring[springB[i]]+=z;summer[x]-=z;summer[y]+=z
   }
   if(x!==y){
    net[x]-=z;net[y]+=z;loss[x]+=z;gain[y]+=z;
    if(all[i]){fixed[x]-=z;fixed[y]+=z}
    if(third&&base(third[i])){rechecked[y]+=z;if(base(third[i])===y)still[y]+=z}
    if(fire&&+a<2021&&+b===2021&&fire[i])burn[y]+=z
   }
   const left=(i%w?base(last[i-1]):0),right=(i%w<w-1?base(last[i+1]):0);
   const up=i>=w?base(last[i-w]):0,down=i<n-w?base(last[i+w]):0;
   if(left===y&&right===y&&up===y&&down===y){
    shiftArea+=z;if(x!==y)for(const arr of moved){arr[y]+=z;arr[x]-=z}
    continue
   }
   const sub=partial.get(i)||full;
   for(let u=0;u<3;u++)for(let v=0;v<3;v++){
    const t=sub[3*u+v];if(!t)continue;
    const e=u===0?left:y,west=u===2?right:y,south=v===0?up:y,north=v===2?down:y;
    if(!e||!west||!south||!north)continue;
    shiftArea+=t;
    moved[0][y]+=t;moved[1][e]+=t;moved[2][west]+=t;moved[3][south]+=t;moved[4][north]+=t;
    for(let j=0;j<5;j++)moved[j][x]-=t
   }
  }
  const out={site:record.site,a:+a,b:+b,area,common,c50,c60,nine,excludedOptical,excludedScore,shiftArea,follow,seasonal,paired,may:seasonal?[record.may[a],record.may[b]]:null,rows:[null]};
  for(let k=1;k<=6;k++){
   const levels=[c50?low[k]:null,common?net[k]:null,c60?high[k]:null];
   const shift=moved.map(z=>shiftArea?z[k]:null);
   const direction=signChange(levels),alignment=signChange(shift);
   const fragile=direction||alignment;
   const opposing=paired>0&&signChange([spring[k],summer[k]]);
   const notes=[];
   if(opposing)notes.push('Aynı hücrelerde mayıs ve ağustos eğilimleri ters yönde. Yıllara yayılan kalıcı değişim çıkarılamaz.');
   if(common===0)notes.push('İki tarihte ortak sınıflama yok.');
   if(direction)notes.push('Puan eşiği değişince farkın yönü dönüyor.');
   if(alignment)notes.push('4 m kayma deneyinde yön değişiyor.');
   if(fragile)notes.push('Artış veya azalış kesinleştirilemez.');
   if(common&&common/area<.5)notes.push('Alanın yarısından azı karşılaştırılabildi.');
   if(common&&(!c60||!shiftArea))notes.push('Duyarlılık deneyinin kapsamı yetersiz.');
   if(common&&Math.abs(net[k])<1e-9&&gain[k]>1e-9)notes.push('Giriş ve çıkış birbirini dengeliyor.');
   if(common&&k===6&&record.site==='bafa')notes.push('Kesit gölün bir bölümünü kapsıyor. Hacim ve su kalitesi ölçülmedi.');
   if(k===4)notes.push('Çıplak zemin karışabilir. İnşaat tespiti için ayrı kanıt gerekir.');
   if(k===5)notes.push('Açık zemin tek başına kazı veya maden kanıtı sağlamaz.');
   if(k===3)notes.push('Hasat ve sulama zamanı etiketi değiştirebilir.');
   if((k===4||k===3||k===5)&&['cokertme','manavgat'].includes(record.site)&&(+a===2021||+b===2021))notes.push('Yangın sonrası geçici yüzeyler bu sınıfla karışabilir.');
   if(k===1)notes.push('Ağaç örtüsü bahçeleri de kapsayabilir. Kesim nedeni belirlenemez.');
   if(k===2)notes.push('Ot ve çalı görünümü mevsime göre değişebilir.');
   out.rows.push({code:k,levels,shift,direction,alignment,fragile,opposing,notes,mayNet:paired?spring[k]:null,augNet:paired?summer[k]:null,
    start:common?start[k]:null,end:common?start[k]+net[k]:null,gain:common?gain[k]:null,loss:common?loss[k]:null,nineNet:nine?fixed[k]:null,
    followArea:follow&&common?rechecked[k]:null,still:follow&&rechecked[k]?still[k]:null,
    withinFire:fire&&+a<2021&&+b===2021&&common?burn[k]:null})
  }
  cache.set(id,out);return out
 }
 const columns=['Ortak 50 ha','Net 50 ha','Ortak 60 ha','Net 60 ha','Eşikte yön değişti','4 m deneyinde yön değişti','Kayma ortak ha','Sabit net ha','Doğu 4 m ha','Batı 4 m ha','Güney 4 m ha','Kuzey 4 m ha','9 yaz ortak ha','9 yazda ortak hücrelerin seçili dönem farkı ha','Optik kod eksik ha','Puanla elenen ha','Kontrol yılı','Sonradan gözlenen giriş ha','Kontrolde aynı sınıfta ha','EFFIS 51941 içinde giriş ha','Mayıs ilk','Mayıs son','Dört tarihte ortak ha','Mayıs farkı ha','Ağustos farkı ha','Mevsimde yön değişti','Yorum sınırı'];
 function values(q,k){
  if(!q)return [...Array(columns.length-1).fill(null),'Duyarlılık sınanamadı.'];
  const r=q.rows[k];
  return [q.c50,r.levels[0],q.c60,r.levels[2],!q.c60?'Eksik':r.direction?'Evet':'Hayır',!q.shiftArea?'Eksik':r.alignment?'Evet':'Hayır',q.shiftArea,...r.shift,q.nine,r.nineNet,q.excludedOptical,q.excludedScore,q.follow,r.followArea,r.still,r.withinFire,q.may?.[0].date,q.may?.[1].date,q.seasonal?q.paired:null,r.mayNet,r.augNet,!q.paired?'Eksik':r.opposing?'Evet':'Hayır',r.notes.join(' ')]
 }
 function explain(q,k){
  if(!q)return 'Bu dönem için ek duyarlılık verisi bulunmuyor.';
  const r=q.rows[k],parts=['50 / 55 / 60 puanda net fark (ha) '+r.levels.map(delta).join(' / ')+'. Ortak alan (ha) '+[q.c50,q.common,q.c60].map(num).join(' / ')+'.'];
  if(q.shiftArea)parts.push('4 m kayma deneyinde '+num(q.shiftArea)+' ha sabit alanda net fark '+delta(Math.min(...r.shift))+' ile '+delta(Math.max(...r.shift))+' ha arasında.');
  if(q.nine)parts.push('Dokuz yazda da sınıflanan '+num(q.nine)+' ha içinde '+q.a+'–'+q.b+' farkı '+delta(r.nineNet)+' ha.');
  if(q.paired)parts.push('Dört tarihte de sınıflanan '+num(q.paired)+' ha içinde mayıs farkı '+delta(r.mayNet)+', ağustos farkı '+delta(r.augNet)+' ha.');
  if(r.withinFire>0)parts.push('Girişin '+num(r.withinFire)+' ha bölümü EFFIS 51941 yangın sınırında.');
  if(r.followArea>0)parts.push('Yeni girişlerden '+q.follow+' yılında da gözlenen '+num(r.followArea)+' ha alanda '+num(r.still)+' ha aynı etiketi taşıyor.');
  return parts.join(' ')
 }
 return {open,scope,calc,columns,values,explain,num,delta,base}
})();
if(typeof module==='object'&&module.exports)module.exports=TerraQuality;
