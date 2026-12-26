'use strict';
// node test/uyum.cjs   (Node 24, no network or credentials)
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const {gunzipSync,gzipSync}=require('node:zlib');
const api=require('../dist/uyum/hesap.js');
const read=name=>JSON.parse(fs.readFileSync(path.join(__dirname,'..','dist',name),'utf8'));
const sites=read('uyum/alanlar.json');
const scenes=read('uyum/sahneler.json');
const clips=read('veri/degisim.json');
const collection='GOOGLE/DYNAMICWORLD/V1';
const six=[1,2,3,4,5,6];
const approx=(a,b,tol=2e-7)=>{
  if(b===null)return assert.equal(a,null);
  assert.ok(Number.isFinite(a)&&Math.abs(a-b)<tol,`${a} != ${b}`);
};
const percent=x=>(x*100).toFixed(4);
const at=(site,y)=>{
  const spec=sites[site],date=spec.dates[y];
  const hits=scenes.filter(e=>e.date===date);
  assert.equal(hits.length,1);
  const item=hits[0];
  assert.equal(item.datatake.slice(0,8),date.replaceAll('-',''));
  assert.ok(spec.products[y].includes('_'+item.tile+'_'));
  return {...item,site,grid:spec.grid,year:+y};
};

// Reference calculation uses the archival binary encoding and fixed-point
// hectare sums. It does not call cells, weights, compare or summarize.
function independent(tt,esa,edges){
  const scale=1e11,bins=new Float64Array(100),edgeMap=new Map(edges);
  const mask=new Uint8Array(tt.length);
  for(let i=0;i<tt.length;i++){
    const x=tt[i]===7?0:tt[i], y=esa[i];
    const ha=edgeMap.get(i)??(tt[i]===7?0:.04);
    if(!ha)continue;
    bins[x*10+y]+=Math.round(ha*scale);
    mask[i]=!x||y<1||y>6?3:x===y?1:2;
  }
  const sum=values=>values.reduce((a,b)=>a+b,0);
  const byLeft=six.map(x=>sum(six.map(y=>bins[x*10+y])));
  const byRight=six.map(y=>sum(six.map(x=>bins[x*10+y])));
  const diagonals=six.map(x=>bins[11*x]);
  const n=sum(byLeft), d=sum(diagonals);
  const pe=sum(byLeft.map((a,j)=>(a/n)*(byRight[j]/n)));
  const k=(d/n-pe)/(1-pe);
  const omit=code=>sum(six.map(x=>bins[x*10+code]))/scale;
  return {total:sum(bins)/scale,classified:sum(bins.slice(10))/scale,area:n/scale,
    agree:d/scale,po:d/n,pe,k,mask,missing:sum(bins.slice(0,10))/scale+omit(0),
    other:omit(8),ties:omit(7),left:byLeft.map(v=>v/scale),right:byRight.map(v=>v/scale),
    mat:six.map(y=>six.map(x=>bins[x*10+y]/scale))};
}

async function pair(site,y){
  const target=at(site,y), {w,h}=target.grid;
  const file=read(`uyum/${site}-${y}.json`);
  const map=read(`gozlem/${site}.json`)[y];
  const tt=Uint8Array.from(Buffer.from(map,'base64').toJSON().data.flatMap(v=>Array(1+Math.floor(v/8)).fill(v%8)));
  const esa=gunzipSync(Buffer.from(file.bytes,'base64'));
  const edges=clips[site].weights;
  assert.equal(tt.length,w*h); assert.equal(esa.length,w*h);
  const ref=independent(tt,esa,edges);
  approx(ref.total,sites[site].ha);
  approx(ref.classified,sites[site].classified[y]);
  const a=api.cells(map,w*h),b=await api.worldCover(file,target);
  assert.deepEqual(a,tt);
  assert.deepEqual(b,Uint8Array.from(esa));
  const weights=api.weights(a,edges,sites[site].ha);
  const clean=a.map(v=>v===7?0:v);
  const out=api.compare(clean,b,weights);
  for(const key of ['area','total','agree','missing','ties','other','po','pe','k'])approx(out[key],ref[key]);
  assert.deepEqual(out.mask,ref.mask);
  for(let i=0;i<6;i++){
    approx(out.left[i],ref.left[i]); approx(out.right[i],ref.right[i]);
    for(let j=0;j<6;j++)approx(out.mat[i][j],ref.mat[i][j]);
    const diag=ref.mat[i][i],left=ref.left[i],right=ref.right[i];
    approx(out.scores[i].left,left?diag/left:null);
    approx(out.scores[i].right,right?diag/right:null);
    approx(out.scores[i].f1,left+right?2*diag/(left+right):null);
  }
  assert.equal(out.mask.length,w*h);
  console.log(site,y,'classified',ref.classified.toFixed(6),'ha; common',ref.area.toFixed(6),
    'ha; agreement',ref.agree.toFixed(6),'ha;',percent(ref.po)+'%; coverage',
    percent(ref.area/ref.total)+'%; kappa',ref.k.toFixed(6),'excluded',ref.other.toFixed(6),'ha');
  if(site==='cokertme'&&+y===2021){
    for(const patch of [{grid:{...target.grid,x0:target.grid.x0+10}},{year:2020},{site:'bafa'},
      {version:'v100'},{bytes:''},{bytes:'bad!'},
      {bytes:gzipSync(Buffer.alloc(w*h,9)).toString('base64')}]){
      await assert.rejects(api.worldCover({...file,...patch},target));
    }
  }
}

function plurality(arr){
  if(arr.includes(0))return 0;
  if(arr.includes(8))return 8;
  const counts=six.map(k=>arr.filter(v=>v===k).length);
  const first=Math.max(...counts);
  return counts.filter(n=>n===first).length===1?1+counts.indexOf(first):7;
}
function synth(w,h){
  const scene=at('cokertme',2021);
  return {...scene,grid:{...scene.grid,w,h}};
}
function documentOf(scene,rows,block=2){
  const {site,grid:g,date,datatake,tile}=scene,features=[];
  const image=scene.image;
  for(let start=0;start<rows.length;start+=block){
    features.push({type:'Feature',geometry:null,properties:{
      format:'TT-DW-1',collection,site,date,image,width:2*g.w,height:2*g.h,
      crs:'EPSG:'+g.epsg,cell:10,left:g.x0,top:g.y0,start,rows:rows.slice(start,start+block)
    }});
  }
  return {type:'FeatureCollection',features};
}
function enumerate(){
  const mapped=[0,...six,8];
  for(const a of mapped)for(const b of mapped)for(const c of mapped)for(const d of mapped)
    assert.equal(api.combine(a,b,c,d),plurality([a,b,c,d]));
  // All 10^4 combinations of native Dynamic World code values including fill 9.
  const target=synth(100,100);
  const rows=Array.from({length:200},()=>Array(200));
  const dw=[6,1,2,8,3,2,4,5,8,0];
  const expected=new Uint8Array(10000);
  for(let i=0;i<10000;i++){
    const codes=String(i).padStart(4,'0').split('').map(Number);
    const y=2*Math.floor(i/100),x=2*(i%100);
    [rows[y][x],rows[y][x+1],rows[y+1][x],rows[y+1][x+1]]=codes;
    expected[i]=plurality(codes.map(k=>dw[k]));
  }
  const doc=documentOf(target,rows,96);
  doc.features.reverse();
  const p=doc.features[1].properties;
  p.rows=JSON.stringify(p.rows);
  const result=api.dynamic(doc,target);
  assert.deepEqual(result.data,expected); assert.equal(result.image,p.image);
}
function guardrails(){
  const target=synth(2,2);
  const rows=[[0,0,1,2],[0,9,1,2],[4,5,6,7],[4,2,6,6]];
  const good=documentOf(target,rows);
  const bad=doc=>assert.throws(()=>api.dynamic(doc,target));
  assert.deepEqual([...api.dynamic(good,target).data],[0,7,7,4]);
  for(const d of [null,{},[],{type:'Feature',features:good.features},{...good,features:[]},
    {...good,features:[null]},{...good,features:[{}]},{...good,features:[good.features[0]]},
    {...good,features:[good.features[1],good.features[1]]},
    {...good,features:Array(25).fill(good.features[0])}])bad(d);
  const wrong=[
    {collection:'other'},{format:'TT-DW-2'},{date:'2021-08-15'},{site:'bafa'},
    {width:3},{height:2},{cell:20},{top:0},{left:0},{crs:'EPSG:4326'},
    {image:null},{image:'bad'},{image:'20210817T084600_20210817T084601_T35SNB'},
    {image:'20210817T084601_20210817T084601_T35SNB'},
    {image:'20210817T084601_20210817T084601_T35SNA'},
    {image:'20210817T084601_20210817T084603_T35SNB'},
    {start:-1},{start:1},{start:4},{start:1.5},{start:null},
    {rows:null},{rows:[]},{rows:'['},{rows:[null]},{rows:[[1,2,3]]},
    ...[-1,10,0.5,null,'0',false,NaN].map(k=>({rows:[[k,1,2,3],rows[1]]}))
  ];
  for(const patch of wrong){
    const d=structuredClone(good);
    Object.assign(d.features[0].properties,patch);
    bad(d);
  }
  assert.throws(()=>api.cells('AA==',2));
  assert.throws(()=>api.weights([1],[[0,.05]],.05));
  assert.throws(()=>api.weights([1],[],.03));
  assert.throws(()=>api.compare([1],[1,1],[1]));
  const no=api.compare([0,7,8],[2,1,2],[1,1,1]);
  assert.equal(no.po,null);assert.equal(no.k,null);assert.equal(no.area,0);
  assert.equal(api.compare([1],[1],[1]).k,null);
  const third=api.compare([1,2,4,1,7,8],[1,2,3,0,2,6],[1,2,3,4,5,6],[0,2,1,7,8,7]);
  assert.deepEqual([...third.mask],[3,1,2,3,3,3]);
  assert.equal(third.area,5);assert.equal(third.agree,2);
  assert.equal(third.missing,5);assert.equal(third.other,11);
  assert.equal(third.mat[2][3],3);
}
function checkScene(site,y,target){
  const key='dw-'+site+'-'+y+'.json',g=target.grid;
  assert.equal(sites[site].dw[y],key);
  const f=read('uyum/'+key);
  assert.equal(f.site,site);assert.equal(f.year,y);assert.equal(f.date,target.date);
  assert.deepEqual(f.grid,g);assert.equal(f.image,target.image);
  const d=gunzipSync(Buffer.from(f.bytes,'base64'));
  assert.equal(d.length,g.w*g.h);assert(d.every(n=>n<=8));
  const t=api.cells(read('gozlem/'+site+'.json')[y],d.length);
  const w=api.weights(t,clips[site].weights,sites[site].ha);
  const clean=t.map(v=>v===7?0:v);
  const q=api.compare(clean,d,w);
  const ref=independent(t,d,clips[site].weights);
  for(const k of ['area','agree','po','k'])approx(q[k],ref[k]);
  assert.deepEqual(q.mask,ref.mask);
  assert(q.area>0);
  if(y==='2024')assert.equal(f.image,'20240816T084559_20240816T085951_T35SNB');
  if(y==='2020'||y==='2021'){
    const e=gunzipSync(Buffer.from(read('uyum/'+site+'-'+y+'.json').bytes,'base64'));
    const common=[api.compare(clean,e,w,d),api.compare(clean,d,w,e),api.compare(e,d,w,clean)];
    const valid=common[0].mask.map(x=>x===1||x===2?1:0);
    for(const item of common){
      approx(item.area,common[0].area);
      assert.deepEqual(item.mask.map(x=>x===1||x===2?1:0),valid);
    }
    if(site==='cokertme'&&y==='2021'){
      assert.equal(common[1].area.toFixed(2),'1604.35');
      assert.equal(percent(common[1].po),'55.4805');
      assert.equal(common[1].k.toFixed(6),'0.423536');
    }
    const old=Uint8Array.from(e);
    for(const [i,c] of read('uyum/sulak.json')[site+'-'+y]){
      assert.equal(old[i],8);assert(c>=1&&c<=7);old[i]=c;
    }
    assert(api.compare(clean,old,w).area>=api.compare(clean,e,w).area-1e-7);
  }
}
async function run(){
  enumerate();guardrails();
  for(const [site,spec] of Object.entries(sites)){
    for(const y of Object.keys(spec.dates)){
      const target=at(site,y);
      const src=api.gee(target);
      new vm.Script(src);
      assert.ok(src.includes(collection)&&src.includes(target.datatake)&&src.includes(target.tile)&&src.includes(target.image));
      checkScene(site,y,target);
    }
    for(const y of [2020,2021])await pair(site,y);
  }
  for(const r of read('uyum/ornek.json')){
    const calc=api.summarize(r.mat);
    approx(calc.area,r.accepted); approx(calc.agree,r.agree);
    for(const k of ['po','pe','k'])approx(calc[k],r[k],1e-12);
  }
  console.log('OK • 4096 votes, 10000 DW cases, malformed input, GEE syntax, 27 DW layers, 6 ESA pairs, triple masks, wetland rules and archive matrices.');
}
run().catch(e=>{console.error(e);process.exitCode=1});
