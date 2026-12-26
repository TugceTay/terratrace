'use strict';
(()=>{
const $=id=>document.getElementById(id), A=MapAgreement, labels=A.names.slice(1,7);
const sources={T:'TerraTrace',E:'WorldCover',D:'Dynamic World'};
const metric=(x,p=2)=>Number.isFinite(x)?x.toLocaleString('tr-TR',{maximumFractionDigits:p,minimumFractionDigits:p}):'—';
const pct=n=>n==null?'—':'%'+metric(n*100),ha=n=>n>0&&n<.005?'<0,01 ha':metric(n)+' ha';
const dateText=s=>s.split('-').reverse().join('.');
const name=()=>$('site').selectedOptions[0].text;
const text=(id,x)=>{$(id).textContent=x};
const el=(tag,s)=>{const cell=document.createElement(tag);if(s!=null)cell.textContent=s;return cell};
const url=new URL(location.href);
const local=new Map(), cache=new Map();
let areas,scenes,edges,archive,scene,view,version=0,selection=null,mode=0;
const colors=['#a7adad','#15594e','#92b672','#edc45a','#be513b','#e6d4c1','#408bc6'];
const palette=['#ffffff','#206b99','#ef8644','#c6c8c7'];
const map=$('map'),ctx=map.getContext('2d');
function get(path){
  if(!cache.has(path)){
    cache.set(path,fetch(path).then(r=>{if(!r.ok)throw Error('Veri dosyası alınamadı.');return r.json()}).catch(e=>{cache.delete(path);throw e}));
  }
  return cache.get(path);
}
function menu(open){
  $('nav').classList.toggle('open',open);
  $('menu').setAttribute('aria-expanded',String(open));
}
$('menu').onclick=()=>menu(!$('nav').classList.contains('open'));
document.addEventListener('click',e=>{if(!e.target.closest('header'))menu(false)});
document.addEventListener('keydown',e=>{if(e.key==='Escape')menu(false)});
window.addEventListener('resize',()=>{if(innerWidth>760)menu(false)});
function save(contents,filename,type){
  const href=URL.createObjectURL(new Blob([contents],{type}));
  const link=el('a');link.href=href;link.download=filename;document.body.append(link);
  link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(href),60000);
}
function csv(rows,file){
  const q=x=>'"'+String(typeof x==='number'?x.toFixed(9).replace(/\.?0+$/,'').replace('.',','):x??'').replace(/"/g,'""')+'"';
  save('\ufeff'+rows.map(r=>r.map(q).join(';')).join('\r\n')+'\r\n',file+'.csv','text/csv;charset=utf-8');
}
function table(id,headers,rows){
  const t=$(id),head=el('thead'),h=el('tr'),body=el('tbody');
  for(const x of headers){const th=el('th',x);th.scope='col';h.append(th)}
  head.append(h);
  for(const values of rows){
    const tr=el('tr');
    values.forEach((v,j)=>{
      const cell=el(j?'td':'th');
      if(!j)cell.scope='row';
      if(v instanceof Node)cell.append(v);else cell.textContent=v;
      tr.append(cell);
    });
    body.append(tr);
  }
  t.replaceChildren(head,body);
}
function years(initial){
  const a=areas[$('site').value],prev=initial||$('year').value;
  const choices=['2021','2020',...Object.keys(a.dates).filter(y=>!['2020','2021'].includes(y)).reverse()];
  $('year').replaceChildren(...choices.map(y=>new Option(dateText(a.dates[y])+(['2020','2021'].includes(y)||a.dw[y]||local.has($('site').value+'-'+y)?'':' · DW'),y)));
  $('year').value=choices.includes(prev)?prev:'2021';
}
function choose(){
  const site=$('site').value,year=$('year').value,a=areas[site];
  const date=a.dates[year],record=scenes.find(x=>x.date===date);
  if(!record||record.tile!==a.products[year].split('_')[1])throw Error('Çekim kimliği bulunamadı.');
  return {site,year,date,grid:a.grid,datatake:record.datatake,tile:record.tile,image:record.image,code:site+'-'+year,product:a.products[year]};
}
function pairs(preferred){
  const both=['2020','2021'].includes(scene.year), options=[];
  if(both)options.push('TE');
  options.push('TD');if(both)options.push('ED');
  $('pairing').replaceChildren(...options.map(p=>new Option(sources[p[0]]+' × '+sources[p[1]],p)));
  $('pairing').value=options.includes(preferred)?preferred:options[0];
}
async function fetchDW(s){
  if(local.has(s.code))return local.get(s.code);
  const path=areas[s.site].dw[s.year];
  if(!path)return null;
  const f=await get('/uyum/'+path);
  if(f.site!==s.site||f.date!==s.date||f.year!==s.year||!A.sameGrid(f.grid,s.grid)||f.image!==s.image||!f.image.startsWith(s.datatake+'_')||!f.image.endsWith('_T'+s.tile))throw Error('Dynamic World kimliği farklı.');
  const zipped=Uint8Array.from(atob(f.bytes),v=>v.charCodeAt(0));
  const data=new Uint8Array(await new Response(new Blob([zipped]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
  if(data.length!==s.grid.w*s.grid.h||data.some(v=>v>8))throw Error('Dynamic World katmanı eksik.');
  return {data,image:f.image};
}
function mapLayer(){
  const {a,b,ls,rs,q,w,s}=view;
  const img=ctx.createImageData(s.grid.w,s.grid.h);
  const rgb=(mode?colors:palette).map(z=>parseInt(z.slice(1),16));
  for(let i=0;i<w.length;i++){
    if(w[i]<=0)continue;
    let k=mode?(mode===1?a:b)[i]:q.mask[i];
    if(mode&&!A.valid(k))k=0;
    const p=rgb[k];
    const dim=selection&&(q.mask[i]===3||selection[0]!==b[i]||selection[1]!==a[i]);
    img.data.set([p>>16,(p>>8)&255,p&255,dim?42:255],i*4);
  }
  ctx.putImageData(img,0,0);
  const legend=mode?[...labels,'Karşılaştırılamaz']:['Aynı sınıf','Farklı sınıf','Kapsam dışı'];
  $('key').replaceChildren(...legend.map((item,i)=>{
    const u=el('span',item),icon=el('i');icon.style.background=mode?colors[(i+1)%7]:palette[i+1];u.prepend(icon);return u;
  }));
  Array.from($('maptabs').children).forEach((e,n)=>{e.textContent=['Uyum',ls,rs][n];e.setAttribute('aria-pressed',String(n===mode))});
}
let cursor=null;
function point(x,y){
  if(!view)return;
  const {s,w,a,b,ls,rs,q}=view;
  const bound=(u,n)=>Math.max(0,Math.min(n-1,Math.floor(u)));
  const col=bound(x,s.grid.w),row=bound(y,s.grid.h),i=row*s.grid.w+col;
  cursor=[col,row];
  const xy=(s.grid.x0+col*20+10)+' E · '+(s.grid.y0-row*20-10)+' N';
  text('point',!w[i]?'Kesit sınırının dışında.':xy+'  /  '+ls+' · '+A.names[a[i]]+'  /  '+rs+' · '+A.names[b[i]]+(q.mask[i]===3?'  /  Kapsam dışı':''));
}
function locate(e){
  const rect=map.getBoundingClientRect();
  point((e.clientX-rect.left)*map.width/rect.width,(e.clientY-rect.top)*map.height/rect.height);
}
map.onpointermove=locate;map.onclick=locate;
map.onkeydown=e=>{
  const shift={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowDown:[0,1],ArrowUp:[0,-1]}[e.key];
  if(!shift)return;
  e.preventDefault();const [x,y]=cursor||[map.width/2,map.height/2];point(x+shift[0],y+shift[1]);
};
for(const b of $('maptabs').children)b.onclick=()=>{mode=+b.dataset.layer;mapLayer()};
function selectCell(y,x){
  selection=selection?.[0]===y&&selection?.[1]===x||x===0?null:[y,x];
  $('clear').hidden=!selection;
  for(const b of $('matrix').querySelectorAll('button'))b.setAttribute('aria-pressed',String(!!selection&&b.dataset.xy===y+'-'+x));
  text('selected',selection?view.rs+' · '+A.names[y]+'   /   '+view.ls+' · '+A.names[x]+' — '+ha(view.q.mat[y-1][x-1])+' haritada vurgulandı.':'');
  mode=0;mapLayer();
  if(selection&&map.getBoundingClientRect().bottom<100)map.scrollIntoView({block:'center'});
}
$('clear').onclick=()=>selectCell(0,0);
function render(){
  const {q,s,ls,rs,third,pair,dw}=view;
  const title=name()+' · '+dateText(s.date);
  text('focus',title);text('ratio',pct(q.po));
  text('headline',q.area?ha(q.area)+' ortak alanın '+ha(q.agree)+' bölümünde sınıflar aynı.':'Bu seçimde ortak alan bulunamadı.');
  const caution=q.area/q.total<.5?'Kesitin yarısından azı karşılaştırılabildi. ':'';
  text('limit',caution+((pair.includes('E')||third)?'WorldCover yıllık bir haritadır. Tek çekimle farkları arazi değişimi olarak yorumlama. ':'')+'Bu oran saha doğruluğunu ölçmez.');
  const fields=[['Kesit alanı',ha(q.total)],['Ortak alan',ha(q.area)+' · '+pct(q.area/q.total)],['Farklı sınıf',ha(q.area-q.agree)],['Kapsam dışı',ha(q.total-q.area)],['Cohen Kappa',metric(q.k,3)]];
  $('numbers').replaceChildren(...fields.map(([k,v])=>{const box=el('div');box.append(el('dt',k),el('dd',v));return box}));
  const bar=$('bar');bar.hidden=!q.area;bar.setAttribute('title','Mavi · aynı sınıf, turuncu · farklı sınıf. Yalnız ortak alan.');
  [q.po,1-q.po].forEach((p,i)=>{bar.children[i].style.width=p*100+'%';bar.children[i].style.background=palette[i+1]});
  map.width=s.grid.w;map.height=s.grid.h;cursor=null;
  document.querySelector('.km').style.width=(50/s.grid.w*100)+'%';
  text('point','Bir konum seç veya ok tuşlarını kullan. EPSG 32635 · 20 m');
  let top=0,toptext='Ortak alanda farklı sınıf bulunmadı.';
  const max=Math.max(...q.mat.flat(),.001);
  const rows=q.mat.map((row,i)=>[labels[i],...row.map((v,j)=>{
    if(i!==j&&v>top){top=v;toptext='En büyük ayrışma '+ha(v)+' alanda. '+rs+' burayı “'+labels[i]+'”, '+ls+' ise “'+labels[j]+'” olarak sınıflandırdı.'}
    const button=el('button',v>0&&v<.005?'<0,01':metric(v));
    button.disabled=!v;button.dataset.xy=(i+1)+'-'+(j+1);
    button.setAttribute('aria-label',rs+' '+labels[i]+', '+ls+' '+labels[j]+', '+ha(v));
    button.style.setProperty('--tint','rgb('+(i===j?'70 150 205':'238 135 60')+' / '+(v ? .055+.30*Math.sqrt(v/max):0)+')');
    button.onclick=()=>selectCell(i+1,j+1);
    return button;
  })]);
  text('contrast',toptext);
  text('matInfo','Satırlar '+rs+', sütunlar '+ls+'. Değerler hektar cinsinden. Bir hücre seçerek haritada vurgula.');
  table('matrix',[rs+' ↓  /  '+ls+' →',...labels],rows);
  table('scores',['Sınıf',ls+' içinde',rs+' içinde','F1'],q.scores.map((r,i)=>[labels[i],pct(r.left),pct(r.right),metric(r.f1,3)]));
  text('excluded','Eksik veya eşik altı veri '+ha(q.missing)+' · Dışlanan sınıf '+ha(q.other)+' · Eşit pay '+ha(q.ties)+'. Her hücre bu öncelik sırasıyla yalnızca bir kez sayılır.');
  text('sourceInfo',(third?'Üç haritada da sınıflanabilen alan. ':'İki ürünün ortak alanı. ')+'Sentinel-2 · '+s.product+(pair.includes('E')||third?' / ESA WorldCover '+s.year+(s.year==='2020'?' v100':' v200'):'')+((pair.includes('D')||third)&&dw?' / Dynamic World V1 · '+dw.image:''));
  selection=null;selectCell(0,0);
  $('result').hidden=false;$('status').hidden=true;
}
function metaHasDW(s){return local.has(s.code)||!!areas[s.site].dw[s.year]}
function showTriple(layers,s,w,dw){
  const group=['TE','TD','ED'].map(p=>{
    const z='TED'.split('').find(k=>!p.includes(k));
    const q=A.compare(layers[p[0]],layers[p[1]],w,layers[z]);
    return [sources[p[0]]+' × '+sources[p[1]],q];
  });
  const {area,total,mask}=group[0][1];
  let same=0;
  for(let i=0;i<w.length;i++)if(mask[i]===1&&layers.T[i]===layers.D[i])same+=w[i];
  const prop=area?same/area:null;
  const status=local.has(s.code)?'Yerel':'Yayımlanan';
  text('dwTitle','Üç harita aynı alanı nasıl sınıflandırdı?');
  text('tripleScope',name()+' · '+dateText(s.date)+' · Ortak alan '+ha(area)+' ('+pct(area/total)+'). '+($('common').checked?'Harita ve tablo aynı alanı gösteriyor.':'Haritayı bu alanla sınırlamak için yukarıda “Üç ürünün ortak alanı” seçeneğini işaretle.'));
  table('tripleTable',['Harita çifti','Eşleşen alan','Uyum','Cohen Kappa'],group.map(([label,r])=>[label,ha(r.agree),pct(r.po),metric(r.k,3)]));
  text('tripleMatch',area?'Üç haritanın da aynı sınıfı gösterdiği alan '+ha(same)+' ('+pct(prop)+').':'Üç haritada ortak alan bulunamadı.');
  const data=[['Kesit','Tarih','Haritalar','Kesit ha','Ortak ha','Ortak pay','Eşleşen ha','Uyum oranı','Kappa','Sentinel-2','Dynamic World V1','DW kaynağı','WorldCover','TerraTrace eşiği']];
  for(const [label,r] of [...group,['Üçü de aynı',{agree:same,po:prop,k:null}]])
    data.push([name(),s.date,label,total,area,area/total,r.agree,r.po,r.k,s.product,dw.image,status,s.year==='2020'?'2020 v100':'2021 v200',55]);
  $('tripleCsv').onclick=()=>csv(data,'TerraTrace_'+s.code+'_uc_harita'+(status==='Yerel'?'_yerel':''));
  $('triple').hidden=false;
}
async function update(changeSite=false,preferred=''){
  const ticket=++version;
  view=null;
  $('result').hidden=true;$('triple').hidden=true;$('status').hidden=false;text('status','Katmanlar hazırlanıyor…');
  text('dwTitle','Aynı uydu çekimiyle karşılaştır');
  try{
    const s=scene=choose();
    if(changeSite)pairs(preferred||(['2020','2021'].includes(s.year)&&!metaHasDW(s)?'TE':$('pairing').value));
    const pair=$('pairing').value,meta=areas[s.site];
    const withE=['2020','2021'].includes(s.year);
    const isLocal=local.has(s.code);
    const available=isLocal||!!meta.dw[s.year];
    $('commonLabel').hidden=!(available&&withE);
    const third=!$('commonLabel').hidden&&$('common').checked;
    $('remove').hidden=!isLocal;
    text('sceneInfo',s.date+' · T'+s.tile+' · '+s.datatake+' · EPSG 32635');
    text('dwState',available?'Seçili çekim için katman kontrol ediliyor.':'Seçili çekime ait Dynamic World katmanı henüz yüklenmedi. Veri gelene kadar bu ürünle uyum puanı hesaplanmaz.');
    $('navFull').href='/atlas.html?alan='+s.site;
    $('nav').firstElementChild.href='/?alan='+s.site;
    url.searchParams.set('alan',s.site);url.searchParams.set('yil',s.year);url.searchParams.set('urun',pair);
    if(third)url.searchParams.set('ortak','1');else url.searchParams.delete('ortak');
    history.replaceState(null,'',url);
    if(pair.includes('D')&&!available){
      text('status','Bu karşılaştırma için '+dateText(s.date)+' tarihli Dynamic World katmanı gerekiyor.'+(!withE?' ESA WorldCover karşılaştırması 2020 ve 2021 yıllarında mevcut.':''));
      $('dwControls').open=true;return;
    }
    const [raw,esa,dw]=await Promise.all([
      get('/gozlem/'+s.site+'.json'),
      withE?get('/uyum/'+s.code+'.json').then(f=>A.worldCover(f,s)):null,
      fetchDW(s)
    ]);
    if(ticket!==version)return;
    const t=A.cells(raw[s.year],s.grid.w*s.grid.h);
    const w=A.weights(t,edges[s.site].weights,meta.ha);
    for(let i=0;i<t.length;i++)if(t[i]===7)t[i]=0;
    const check=t.reduce((acc,v,i)=>acc+(v?w[i]:0),0);
    if(Math.abs(check-meta.classified[s.year])>1e-5||edges[s.site].products[s.year]!==s.product)throw Error('Gözlem kayıtları uyuşmuyor.');
    const layers={T:t,E:esa,D:dw?.data};
    const a=layers[pair[0]],b=layers[pair[1]],c=third?layers['TED'.split('').find(p=>!pair.includes(p))]:null;
    const q=A.compare(a,b,w,c);
    if(esa&&dw)showTriple(layers,s,w,dw);
    if(dw)text('dwState',(isLocal?'Yalnız bu sekmede açılan yerel veri':'Yayımlanan çekim')+' · '+dw.image+' · '+dateText(s.date)+'.');
    view={q,w,s,a,b,ls:sources[pair[0]],rs:sources[pair[1]],third,pair,dw};
    render();
  }catch(e){
    if(ticket!==version)return;
    text('status','Karşılaştırma açılamadı. '+e.message);
    $('status').hidden=false;$('result').hidden=true;
  }
}
function fileName(){return 'TerraTrace_'+view.s.code+'_'+view.pair+(view.third?'_ortak':'')+(local.has(view.s.code)&& (view.pair.includes('D')||view.third)?'_yerel':'')}
$('csv').onclick=()=>{
  const {q,s,pair,third,ls,rs,dw}=view;
  const header=['Kesit','Çekim','Sentinel-2','Kapsam','Harita A','Harita B','Sınıf A','Sınıf B','Alan ha','Kesit ha','Ortak ha','Eşleşen ha','Uyum oranı','Kappa','Eşik','WorldCover','Dynamic World V1','DW kaynağı','Veri eksik ha','Dışlanan ha','Eşit ha'];
  const rows=[header],hasD=third||pair.includes('D');
  q.mat.forEach((r,i)=>r.forEach((v,j)=>rows.push([name(),s.date,s.product,third?'Üçlü ortak':'İkili ortak',ls,rs,labels[j],labels[i],v,q.total,q.area,q.agree,q.po,q.k,third||pair.includes('T')?55:'',third||pair.includes('E')?(s.year==='2021'?'2021 v200':'2020 v100'):'',hasD?dw.image:'',hasD?(local.has(s.code)?'Yerel':'Yayımlanan'):'',q.missing,q.other,q.ties])));
  csv(rows,fileName());
};
$('rasterFile').onclick=()=>{
  const {s,q,ls,rs}=view;
  const data=agreementTiff({...s.grid,width:s.grid.w,height:s.grid.h,dx:20,dy:20,values:Float32Array.from(q.mask,x=>x||-9999)},
    fileName()+' | '+ls+' x '+rs+' | '+s.date+' | 1=same; 2=different; 3=not compared; -9999=outside. Boundary cells are weighted only in CSV.');
  save(data,fileName()+'.tif','image/tiff');
};
$('file').onchange=async e=>{
  const file=e.target.files[0],s=scene;
  e.target.value='';if(!file||!s)return;
  try{
    if(file.size>12*1024*1024)throw Error('Dosya 12 MB sınırını aşıyor.');
    const doc=JSON.parse(await file.text());
    if(scene!==s)return;
    const p=A.dynamic(doc,s);
    if(!p.data.some(A.valid))throw Error('Dosyada karşılaştırılabilir Dynamic World hücresi yok.');
    local.set(s.code,p);text('fileStatus','Yerel dosya açıldı. Bu veri kullanıcı tarafından sağlandı.');await update(true,'TD');
  }catch(err){if(scene===s)text('fileStatus',err instanceof SyntaxError?'Okunabilir GeoJSON bekleniyor.':err.message)}
};
$('remove').onclick=()=>{local.delete(scene.code);text('fileStatus','Yerel dosya kaldırıldı.');update(true,'TE')};
$('script').onclick=()=>save(A.gee(scene),'TerraTrace_DW_'+scene.code+'.js','text/javascript;charset=utf-8');
$('copy').onclick=async()=>{
  try{await navigator.clipboard.writeText(A.gee(scene));text('fileStatus','Earth Engine betiği kopyalandı.')}
  catch{text('fileStatus','Kopyalama kapalı. Betiği indirip açabilirsin.')}
};
$('archiveCsv').onclick=()=>{
  const rows=[['Alan','Tarih veya yıl','Eşik','Tüm örnekler','Eşik sonrası','Eşleşen','Uyum oranı','Kappa','ESA sınıfı','TerraTrace sınıfı','Örnek sayısı']];
  for(const r of archive)r.mat.forEach((row,i)=>row.forEach((n,j)=>rows.push([r.name,r.date,r.t,r.total,r.accepted,r.agree,r.po,r.k,labels[i],labels[j],n])));
  csv(rows,'TerraTrace_WorldCover_Ornek_Matrisleri');
};
async function wetland(){
  if(!$('wetland').open||!$('wetCsv').disabled||$('wetland').hasAttribute('aria-busy'))return;
  $('wetland').setAttribute('aria-busy','true');
  text('wetInfo','Altı karşılaştırma hesaplanıyor…');
  try{
    const changes=await get('/uyum/sulak.json');
    const rows=[],out=[['Alan','Tarih','ESA 90 kuralı','Ortak ha','Eşleşen ha','Uyum oranı','Cohen Kappa']];
    let max=0;
    for(const option of $('site').options){
      const site=option.value,m=areas[site],raw=await get('/gozlem/'+site+'.json');
      for(const year of ['2020','2021']){
        const key=site+'-'+year,date=m.dates[year],g=m.grid;
        const t=A.cells(raw[year],g.w*g.h);
        const w=A.weights(t,edges[site].weights,m.ha);
        for(let i=0;i<t.length;i++)if(t[i]===7)t[i]=0;
        const esa=await A.worldCover(await get('/uyum/'+key+'.json'),{site,year,grid:g});
        const main=A.compare(t,esa,w);
        for(const [i,v] of changes[key]){
          if(!Number.isInteger(i)||esa[i]!==8||!Number.isInteger(v)||v<1||v>7)throw Error('Hücre kodu uyuşmuyor.');
          esa[i]=v;
        }
        const old=A.compare(t,esa,w);
        max=Math.max(max,Math.abs(main.po-old.po)*100);
        rows.push([option.text,dateText(date),ha(old.area-main.area),pct(main.po),pct(old.po),metric(main.k,4),metric(old.k,4)]);
        for(const [label,q] of [['Dışarıda',main],['Çalı ve ot',old]])out.push([option.text,date,label,q.area,q.agree,q.po,q.k]);
      }
    }
    table('wetTable',['Alan','Çekim','Ek alan','Uyum · hariç','Uyum · dahil','κ · hariç','κ · dahil'],rows);
    text('wetInfo','Altı karşılaştırmada uyum en fazla '+metric(max,3)+' yüzde puan değişti. Ek alan, ikinci hesapta karşılaştırmaya katılan yüzölçümüdür.');
    $('wetCsv').onclick=()=>csv(out,'TerraTrace_ESA90');
    $('wetCsv').disabled=false;
  }catch(err){text('wetInfo','Hesap tamamlanamadı. '+err.message)}
  finally{$('wetland').removeAttribute('aria-busy')}
}
async function init(){
  [areas,scenes,edges,archive]=await Promise.all(['alanlar','sahneler','/veri/degisim','ornek'].map(k=>get((k[0]==='/'?k:'/uyum/'+k)+'.json')));
  const p=url.searchParams;
  $('site').value=Object.hasOwn(areas,p.get('alan'))?p.get('alan'):'cokertme';
  years(p.get('yil'));$('common').checked=p.get('ortak')==='1';
  $('site').onchange=()=>{years();text('fileStatus','');update(true)};
  $('year').onchange=()=>{text('fileStatus','');update(true)};
  $('pairing').onchange=$('common').onchange=()=>update();
  table('samples',['Alan','Tarih veya yıl','Puan','Örnek','Kapsam','Uyum','Kappa'],archive.filter(x=>x.t||x.name==='Yedi kesit').map(x=>[x.name,x.date.length===4?x.date:dateText(x.date),x.t?'≥ 55':'Tümü',metric(x.accepted,0),pct(x.cover),pct(x.po),metric(x.k,3)]));
  table('cross',['TerraTrace','WorldCover','Dynamic World'],labels.map((n,i)=>[n,['10','20, 30','40','50','60','80'][i],['1','2, 5','4','6','7','0'][i]]));
  $('wetland').ontoggle=wetland;
  if($('wetland').open)wetland();
  await update(true,p.get('urun'));
  function goToSection(){
    url.hash=location.hash;
    const id=url.hash.slice(1);
    if(!['arsiv','wetland','yontem'].includes(id))return;
    if(id==='wetland')$('wetland').open=true;
    requestAnimationFrame(()=>$(id).scrollIntoView({block:'start'}));
  }
  window.addEventListener('hashchange',goToSection);
  goToSection();
}
init().catch(e=>text('status','Veri yüklenemedi. '+e.message));
})();
