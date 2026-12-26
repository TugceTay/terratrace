'use strict';
const $ = id => document.getElementById(id);
const photo=(site,year)=>'/gozlem/'+site+'-'+year+'.jpg';
const fields = Object.keys(yerler);
const classes=['Veri yok','Ağaç örtüsü','Çalı ve ot','Tarım','Yapılı yüzey','Çıplak / seyrek','Açık su'];
const colors=['#b7bfbd','#145949','#93b678','#eac668','#c2654c','#ecdac5','#428ac0'];
const labels=['','Ağaç örtüsü','Çalı ve ot örtüsü','Tarım alanı','Yapılı yüzey','Çıplak veya seyrek örtülü alan','Açık su alanı'];
const photos=['2020','2023','2026'];
const years=Object.keys(yerler.cokertme.dates);
const param=new URLSearchParams(location.search);
let key=Object.hasOwn(yerler,param.get('alan'))?param.get('alan'):'cokertme';
const modes={rgb:'uydu',cover:'ortu',change:'degisim'};
let view=Object.keys(modes).find(id=>modes[id]===param.get('katman'))||'rgb';
const periods={rgb:['2020','2026'],cover:['2018','2026']};
const mode=()=>view==='rgb'?'rgb':'cover';
const availableDates=()=>view==='rgb'?photos:years;
const number = new Intl.NumberFormat('tr-TR',{minimumFractionDigits:2,maximumFractionDigits:2});
const f = x=>number.format(x);
const focused = () => yerler[key];
const stamp = y=>focused().dates[y].split('-').reverse().join('.');
const reduced=matchMedia('(prefers-reduced-motion: reduce)');
const layers=new Map();
let renderCount=0;
const legalPair=(a,b,set)=>set.includes(a)&&set.includes(b)&&a<b;
function setPeriod(a,b){
 periods[mode()]=[a,b];
 if(legalPair(a,b,photos))periods.rgb=periods.cover=[a,b];
}
if(legalPair(param.get('ilk'),param.get('son'),availableDates()))setPeriod(param.get('ilk'),param.get('son'));
else if(view==='rgb')setPeriod(...periods.rgb);

function showRelief(record){
 const heights=atob(record.relief);
 let paths='';
 for(let y=0;y<36;y++){
  const start=7+37*(1-y/35);
  let d='';
  for(let x=0;x<150;x++){
    const h=heights.charCodeAt(y*150+x)/255;
    d+=(x?'L':'M')+(start+389*x/149).toFixed(1)+' '+(78+y*1.25-h*73).toFixed(1);
  }
  paths+='<path d="'+d+'V127H'+start.toFixed(1)+'Z" fill="var(--paper)" stroke="none"/><path d="'+d+'" stroke="currentColor" stroke-width="1.14" fill="none" stroke-linejoin="round"/>';
 }
 $('profile').innerHTML=paths+'<path d="M0 6h10M5 1v10m425-5h10m-5-5v10M0 121h10m-5-5v10m425-5h10m-5-5v10" fill="none" stroke="currentColor" stroke-width="1.15"/>';
}
function tile(k,small){
 const d=yerler[k],btn=document.createElement('button');
 btn.className='tile';btn.dataset.key=k;btn.setAttribute('aria-pressed',String(k===key));
 btn.innerHTML='<img alt="" src="'+photo(k,'2026')+'"><span class="caption">'+d.name+'</span>'+(small?'':'<small>'+d.region+'</small>');
 btn.onclick=()=>{if($('picker').open)$('picker').close();chooseSite(k,true)};
 return btn;
}
function selectDates(){
 const [a,b]=periods[mode()],opts=availableDates();
 for(const [id,set,value] of [['first',opts.slice(0,-1),a],['last',opts.slice(1),b]]){
  $(id).replaceChildren(...set.map(y=>new Option(stamp(y),y)));
  $(id).value=value;
 }
 $('d1').textContent=stamp(a);$('d2').textContent=stamp(b);
}
function syncURL(){
 const [a,b]=periods[mode()];
 const url=new URL(location.href);
 for(const [p,v] of [['alan',key],['katman',modes[view]],['ilk',a],['son',b],['sinif',$('kind').value]])url.searchParams.set(p,v);
 history.replaceState(null,'',url);
}
const landScopes=new Map();
function scientificScope(site){
 if(!landScopes.has(site)){
  const pending=Promise.all([getData('/puan/'+site+'.json'),getData('/veri/degisim.json'),getLayers(site)]).then(async ([record,details,maps])=>{
   const d=yerler[site],q=await TerraQuality.open(record,site,d,d.dates),weights=new Float64Array(d.w*d.h);
   for(const [y,layer] of Object.entries(maps)){
    const cells=unpack(layer,weights.length);
    if(q.record.products[y]!==details[site].products[y])throw Error('Ürün uyuşmuyor.');
    for(let i=0;i<cells.length;i++){
     if((cells[i]===7?0:cells[i])!==TerraQuality.base(q.bands[y][i]))throw Error('Puan ve sınıf uyuşmuyor.');
     if(y==='2018'&&cells[i]!==7)weights[i]=.04
    }
   }
   for(const [i,z] of details[site].weights)weights[i]=z;
   return TerraQuality.scope(q,weights)
  }).catch(err=>{landScopes.delete(site);layers.delete('/puan/'+site+'.json');throw err});
  landScopes.set(site,pending);
 }
 return landScopes.get(site)
}
async function sensitivity(site,a,b){
 const q=TerraQuality.calc(await scientificScope(site),a,b),[area,start,end]=yerler[site].pairs[a+b];
 if(!q||Math.abs(q.common-area)>1e-6||start.some((v,j)=>Math.abs(q.rows[j+1].levels[1]-end[j]+v)>1e-6))throw Error('Kapsam uyuşmuyor.');
 return q
}
let measureID=0;
function updateMeasure(){
 const d=focused(),[a,b]=periods[mode()],k=+$('kind').value,site=key,ticket=++measureID;
 const [area,before,after]=d.pairs[a+b],v1=before[k-1],v2=after[k-1];
 const pilot=['cokertme','akbelen','bafa'].includes(key);
 const validationURL='/dogrulama.html'+(pilot?'?alan='+key+'&yil='+b+'&urun=TD':'');
 $('refCheck').textContent=pilot?'Harita uyumu ve doğrulama · '+b:'Doğrulama · Üç pilot kesit';
 $('navCheck').setAttribute('aria-label',pilot?d.name+' · '+b+' için doğrulama':'Doğrulama · Çökertme, Akbelen ve Bafa');
 $('navCheck').href=$('refCheck').href=validationURL;
 $('full').href=$('navFull').href='/atlas.html?'+new URLSearchParams({alan:key,ilk:a,son:b,sinif:k});
 $('area').textContent=f(area)+' ha';
 $('percent').textContent='%'+f(area/d.area*100);
 $('classLabel').textContent=classes[k]+' · '+a+'–'+b;
 $('expandedKind').value=k;
 const t=document.createElement('canvas').getContext('2d');
 const sel=$('kind');t.font=getComputedStyle(sel).font||'bold 18px "DM Sans"';
 sel.style.width=(Math.ceil(t.measureText(classes[k]).width)+29)+'px';
 const box=$('quality'),story=$('story'),net=$('net');
 $('stage').removeAttribute('aria-description');
 net.textContent='…';story.textContent='Karşılaştırma denetleniyor…';box.hidden=true;
 $('flow').textContent='';$('explain').textContent='';$('summaryQuality').textContent='';
 $('qualityDetails').open=false;
 sensitivity(site,a,b).then(q=>{
  if(ticket!==measureID)return;
  const r=q.rows[k],decision=r.fragile?'Yön belirsiz':!q.common?'Ortak alan yok':'';
  const uncertain=!!decision||r.opposing||q.common<q.area/2||!q.shiftArea||!q.c60;
  net.textContent=decision||TerraQuality.delta(r.levels[1])+' ha';
  story.textContent=q.common?a+' ve '+b+' için ortak alandaki sınıf toplamları '+TerraQuality.num(v1)+' ve '+TerraQuality.num(v2)+' ha.':'Bu iki tarihte karşılaştırılabilir alan bulunamadı.';
  $('flow').textContent=q.common?'Giren '+TerraQuality.num(r.gain)+' ha  ·  Çıkan '+TerraQuality.num(r.loss)+' ha':'';
  box.hidden=false;box.classList.toggle('caution',uncertain);
  $('summaryQuality').textContent=r.notes.join(' ');
  const ex=TerraQuality.explain(q,k)+' Optik kodu eksik '+f(q.excludedOptical)+' ha, puan eşiğinde elenen '+f(q.excludedScore)+' ha. Her eşik kendi ortak alanını kullanır. Kayma deneyi varsayımsaldır. Bu değerler güven aralığı vermez.';
  $('explain').textContent=ex;
  $('stage').setAttribute('aria-description',r.notes.join(' '));
  $('classLabel').textContent=classes[k]+' · '+a+'–'+b+(decision?' · '+decision:'');
 }).catch(()=>{
  if(ticket!==measureID)return;
  net.textContent='—';story.textContent='Duyarlılık kontrolü tamamlanamadı. Sayfayı yenileyerek tekrar dene.';
 })
}
function slide(){
 const amount=Number($('slider').value),[a,b]=periods[mode()];
 $('stage').style.setProperty('--cut',amount+'%');
 $('slider').setAttribute('aria-valuetext',a+' görüntüsü yüzde '+amount+', '+b+' görüntüsü yüzde '+(100-amount));
}
function scale(){
 const d=focused(),distance=d.w>=200?1000:500;
 const frame=$('stage').getBoundingClientRect();
 const px=view!=='rgb'?frame.width/d.w:Math.max(frame.width/d.w,frame.height/d.h);
 $('scale').style.width=distance*px/20+'px';
 $('scale').textContent=distance===1000?'1 km':'500 m';
}
function unpack(text,size){
 const cells=new Uint8Array(size);
 let p=0;
 for(const byte of atob(text)){
  const code=byte.charCodeAt(0),end=p+1+(code>>3);
  cells.fill(code&7,p,end);p=end;
 }
 if(p!==size)throw Error('Eksik raster');
 return cells;
}
function raster(text,d){
 const c=document.createElement('canvas');c.width=d.w;c.height=d.h;
 const ctx=c.getContext('2d'),img=ctx.createImageData(d.w,d.h),swatches=colors.map(x=>parseInt(x.slice(1),16));
 let p=0;
 for(const cls of unpack(text,d.w*d.h)){
  if(cls!==7){
   const col=swatches[cls];
   img.data[p]=col>>16;img.data[p+1]=col>>8&255;img.data[p+2]=col&255;img.data[p+3]=255;
  }
  p+=4;
 }
 ctx.putImageData(img,0,0);return c;
}
const changeColors=['#aab8bf','#e3eadd','#144d44','#1589c4','#d05a1c'];
function changeMap(d,first,last,k,meta,canvas){
 const n=d.w*d.h,a=unpack(first,n),b=unpack(last,n);
 const weights=new Float64Array(n).fill(20*20/10000);
 for(const [i,ha] of meta.weights)weights[i]=ha;
 let valid=0,kept=0,gain=0,loss=0,ctx,img;
 const palette=changeColors.map(x=>parseInt(x.slice(1),16));
 if(canvas){
  canvas.width=d.w;canvas.height=d.h;
  ctx=canvas.getContext('2d');img=ctx.createImageData(d.w,d.h);
 }
 for(let i=0;i<n;i++){
  const x=a[i],y=b[i];
  if(x===7||y===7)continue;
  let state=0;
  if(x&&y){
   valid+=weights[i];
   if(x===k&&y===k){state=2;kept+=weights[i]}
   else if(y===k){state=3;gain+=weights[i]}
   else if(x===k){state=4;loss+=weights[i]}
   else state=1;
  }
  if(img){
   const color=palette[state],p=i*4;
   img.data[p]=color>>16;img.data[p+1]=color>>8&255;img.data[p+2]=color&255;img.data[p+3]=255;
  }
 }
 if(img)ctx.putImageData(img,0,0);
 if(!valid)return {valid,start:null,end:null,kept:null,gain:null,loss:null,net:null};
 return {valid,start:kept+loss,end:kept+gain,kept,gain,loss,net:Math.abs(gain-loss)<1e-10?0:gain-loss};
}
function changeLegend(m){
 const entries=[[3,'Giren',m.gain],[4,'Çıkan',m.loss],[2,'Aynı kalan',m.kept],[1,'Diğer',Math.max(0,m.valid-m.gain-m.loss-m.kept)],[0,'Veri yok',focused().area-m.valid]];
 $('changeKey').replaceChildren(...entries.map(([index,title,ha])=>{
  const item=document.createElement('span'),swatch=document.createElement('i'),value=document.createElement('b');
  swatch.style.background=changeColors[index];
  value.textContent=ha==null?'—':(ha>0&&ha<.005?'<0,01':f(ha))+' ha';
  item.append(swatch,title,value);return item;
 }));
}
function getData(path){
 if(!layers.has(path)){
  const request=fetch(path).then(res=>{
   if(!res.ok)throw Error('Veri yüklenemedi');
   return res.json();
  }).catch(error=>{layers.delete(path);throw error});
  layers.set(path,request);
 }
 return layers.get(path);
}
const getLayers=site=>getData('/gozlem/'+site+'.json');
async function compare(site,[a,b],k,canvas){
 const [maps,details]=await Promise.all([getLayers(site),getData('/veri/degisim.json')]);
 const meta=details[site];
 const m=changeMap(yerler[site],maps[a],maps[b],k,meta,canvas);
 return {m,meta};
}
function comparisonCSV(d,a,b,k,m,meta,q){
 const fields=['Alan','Sınıf','İlk tarih','Son tarih','Kesit ha','Ortak ha','Ortak %','İlk ha','Son ha','Giren ha','Çıkan ha','Net ha','EPSG','İlk ürün','Son ürün'];
 const nums=[d.area,m.valid,100*m.valid/d.area,m.start,m.end,m.gain,m.loss,m.net].map(t=>t==null?'':t.toFixed(8).replace('.',','));
 const values=[meta.name,classes[k],d.dates[a],d.dates[b],...nums,meta.epsg,meta.products[a],meta.products[b]];
 fields.push(...TerraQuality.columns);
 values.push(...TerraQuality.values(q,k).map(v=>typeof v==='number'?v.toFixed(9).replace(/\.?0+$/,'').replace('.',',')||'0':v??''));
 return '\ufeff'+fields.join(';')+'\r\n'+values.join(';')+'\r\n';
}
$('csv').onclick=async()=>{
 const site=key,d=focused(),[a,b]=periods[mode()],k=+$('kind').value;
 $('csv').disabled=true;
 $('csvStatus').textContent='CSV hazırlanıyor…';
 try{
  const {m,meta}=await compare(site,[a,b],k);
  const csv=comparisonCSV(d,a,b,k,m,meta,await sensitivity(site,a,b));
  const link=document.createElement('a');
  link.href=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));
  link.download='TerraTrace_'+site+'_'+d.dates[a]+'_'+d.dates[b]+'_'+k+'.csv';
  document.body.append(link);link.click();link.remove();
  setTimeout(()=>URL.revokeObjectURL(link.href),3000);
  $('csvStatus').textContent='';
 }catch{
  $('csvStatus').textContent='CSV hazırlanamadı. Bağlantını kontrol edip yeniden dene.';
 }finally{$('csv').disabled=false}
};
function showClassControl(){
 const enlarged=document.documentElement.classList.contains('big');
 $('classLabel').hidden=view!=='change'||enlarged;
 $('expandedKind').hidden=view!=='change'||!enlarged;
}
async function showMaps(){
 const current=++renderCount,d=focused(),site=key,kind=+$('kind').value;
 const dates=periods[mode()].slice(),land=view!=='rgb',change=view==='change';
 const ratio=d.w/d.h;
 $('stage').style.setProperty('--ratio',ratio);
 $('stage').style.aspectRatio=land?String(ratio):'';
 $('stage').classList.toggle('land',land);
 $('stage').classList.toggle('change',change);
 $('legend').hidden=view!=='cover';
 $('slider').hidden=$('swipeHint').hidden=change;
 $('changeKey').hidden=true;
 showClassControl();
 $('problem').hidden=true;
 $('pair').style.visibility='hidden';
 try{
  if(change){
   const canvas=document.createElement('canvas');
   const {m}=await compare(site,dates,kind,canvas);
   if(current!==renderCount)return;
   canvas.setAttribute('role','img');
   canvas.setAttribute('aria-label',d.name+' · '+classes[kind]+' değişimi · '+dates.join('–'));
   $('pair').replaceChildren(canvas);
   changeLegend(m);$('changeKey').hidden=false;
  }else{
   let pair;
   if(land){
    const maps=await getLayers(site);
    if(current!==renderCount)return;
    pair=dates.map(y=>raster(maps[y],d));
   }else{
    pair=await Promise.all(dates.map(async year=>{
     const image=new Image();image.src=photo(site,year);await image.decode();return image;
    }));
   }
   if(current!==renderCount)return;
   pair.forEach((node,i)=>{
    node.id=i?'after':'before';node.setAttribute('role','img');node.setAttribute('aria-label',d.name+' · '+stamp(dates[i])+(land?' · Arazi örtüsü':' · Uydu görüntüsü'));
   });
   $('pair').replaceChildren(pair[1],pair[0]);
  }
  $('pair').style.visibility='';
  scale();
 }catch(e){if(current===renderCount)$('problem').hidden=false}
}
function update(save=true){
 selectDates();updateMeasure();slide();showMaps();
 for(const id of Object.keys(modes))$(id).setAttribute('aria-pressed',String(view===id));
 if(save)syncURL();
}
function chooseSite(k,fromStrip=false,initial=false){
 key=k;
 const d=focused();
 $('region').textContent=d.region.toLocaleUpperCase('tr');
 $('name').textContent=d.name;
 $('choose').setAttribute('aria-label',d.name+' · İnceleme alanı seç');
 $('choose').classList.toggle('long',d.name.length>=10 || key==='gaziantep');
 $('coords').textContent=d.coords[0].toFixed(4)+'° K  /  '+d.coords[1].toFixed(4)+'° D';
 $('kind').value=initial&&/^[1-6]$/.test(param.get('sinif'))?param.get('sinif'):d.kind;
 document.querySelectorAll('.tile').forEach(e=>e.setAttribute('aria-pressed',String(e.dataset.key===key)));
 const card=$('strip').querySelector('[aria-pressed="true"]');
 const rect=card.getBoundingClientRect(),strip=$('strip').getBoundingClientRect(),behavior=initial||reduced.matches?'instant':'smooth';
 if(rect.left<strip.left||rect.right>strip.right)$('strip').scrollBy({left:rect.left-strip.left-(strip.width-rect.width)/2,behavior});
 showRelief(d);$('slider').value=50;update(!initial);
 if(fromStrip&&$('icerik').getBoundingClientRect().top< -100)window.scrollTo({top:0,behavior});
}
for(const id of ['kind','expandedKind'])for(let i=1;i<classes.length;i++)$(id).append(new Option(classes[i],i));
for(const i of [1,2,3,4,5,6,0]){
 const row=document.createElement('span'),square=document.createElement('i');square.style.background=colors[i];row.append(square,classes[i]);$('legend').append(row);
}
for(const k of fields){$('strip').append(tile(k,true));$('gridList').append(tile(k,false))}
$('kind').onchange=()=>{
 updateMeasure();syncURL();
 if(view==='change')showMaps();
};
$('expandedKind').onchange=()=>{$('kind').value=$('expandedKind').value;$('kind').onchange()};
for(const id of Object.keys(modes))$(id).onclick=()=>{
 if(view===id)return;
 view=id;
 update();
};
for(const id of ['first','last'])$(id).onchange=()=>{
 let a=$('first').value,b=$('last').value,opts=availableDates();
 if(a>=b){if(id==='first')b=opts[opts.indexOf(a)+1];else a=opts[opts.indexOf(b)-1]}
 setPeriod(a,b);update();
};
$('slider').oninput=slide;$('retry').onclick=showMaps;
$('prevSite').onclick=()=>chooseSite(fields[(fields.indexOf(key)+fields.length-1)%fields.length],true);
$('nextSite').onclick=()=>chooseSite(fields[(fields.indexOf(key)+1)%fields.length],true);
$('all').onclick=$('choose').onclick=()=>$('picker').showModal();
$('info').onclick=()=>{
 const d=focused(),[a,b]=periods[mode()],[area]=d.pairs[a+b];
 $('noteTitle').textContent='Ortak alan nasıl hesaplanır?';
 $('description').innerHTML='<p>'+d.name+' kesiti '+f(d.area)+' hektar. '+stamp(a)+' ve '+stamp(b)+' tarihlerinin ikisinde de sınıflandırılabilen bölüm '+f(area)+' hektar (%'+f(area/d.area*100)+').</p><p>Net fark, yalnızca bu ortak alandaki son ve ilk değerlerin farkıdır. Gri hücreler hesaba girmez. Ağaç örtüsü meyve bahçelerini de içerebilir. Uydu görüntüsü tek başına değişimin nedenini göstermez.</p><a href="/yontem.html">Yöntem ve veri kaynakları</a>';
 $('note').showModal();
};
$('relief').onclick=()=>{
 const d=focused();
 $('noteTitle').textContent=d.name+' rölyefi';
 $('description').innerHTML='<svg viewBox="0 0 440 128" aria-hidden="true">'+$('profile').innerHTML+'</svg><p>Bu çizim, kesitteki Copernicus DEM GLO-'+d.resolution+' yüksekliklerinden üretildi. Geçerli örnekler '+d.low+' ile '+d.high+' metre arasında.</p><p>Doğu–batı yönündeki 36 profil kuzeyden güneye sıralanır. Çizimde boşluklar en yakın örneklerle dolduruldu, çizgiler yumuşatıldı ve yükseklikler görsel anlatım için abartıldı. Ölçüm için kullanılamaz.</p><small lang="en">Produced using Copernicus WorldDEM-30 © DLR e.V. 2010–2014 and © Airbus Defence and Space GmbH 2014–2018 provided under COPERNICUS by the European Union and ESA. All rights reserved.</small>';
 $('note').showModal();
};
document.querySelectorAll('[data-close]').forEach(btn=>btn.onclick=()=>btn.closest('dialog').close());
document.querySelectorAll('dialog').forEach(el=>el.addEventListener('click',e=>{
 const r=el.getBoundingClientRect();
 if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)el.close();
}));
function menu(open){$('nav').classList.toggle('open',open);$('menu').setAttribute('aria-expanded',String(open))}
$('menu').onclick=()=>menu(!$('nav').classList.contains('open'));
document.addEventListener('click',e=>{if(!e.target.closest('header'))menu(false)});
function expand(active){
 document.documentElement.classList.toggle('big',active);
 showClassControl();
 for(const node of document.querySelectorAll('header,footer,.intro,.detail,.archive,.references,.skip'))node.inert=active;
 $('expand').setAttribute('aria-pressed',String(active));
 $('expand').title=active?'Büyütülmüş görünümü kapat':'Haritayı büyüt';
 $('expand').setAttribute('aria-label',$('expand').title);
 $('expand').querySelector('use').setAttribute('href',active?'#close':'#maximize');
 $('expand').focus({preventScroll:true});
}
$('expand').onclick=()=>expand(!document.documentElement.classList.contains('big'));
document.addEventListener('keydown',e=>{
 if(e.key==='Escape'){
  if(document.documentElement.classList.contains('big'))expand(false);
  if($('nav').classList.contains('open')){menu(false);$('menu').focus()}
 }
});
new ResizeObserver(scale).observe($('stage'));
chooseSite(key,false,true);
document.fonts.ready.then(updateMeasure);
window.addEventListener('resize',()=>{updateMeasure();if(innerWidth>760)menu(false)});
