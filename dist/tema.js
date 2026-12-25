(()=>{
 'use strict';
 const doc=document, root=doc.documentElement, key='terratrace-v60-theme';
 const meta=doc.querySelector('meta[name="theme-color"]'), initial=meta?.dataset.aoLight||meta?.getAttribute('content')||'#103f3b';
 if(meta)meta.dataset.aoLight=initial;
 const query=new URL(location.href).searchParams.get('tema');
 const valid=t=>t==='dark'||t==='light';
 let choice=null, ctl, bridge;
 try{ choice=localStorage.getItem(key) }catch{}
 function set(t){
   const dark=t==='dark';
   root.dataset.aoTheme=t;
   if(meta)meta.content=dark?'#1b181e':'#f8f8f5';
   if(ctl){
     ctl.title=dark?'Açık moda geç':'Koyu moda geç';
     ctl.setAttribute('aria-label',ctl.title);
     ctl.querySelector('span').textContent=dark?'Açık mod':'Koyu mod';
   }
   if(bridge)bridge(t);
 }
 function save(t){try{localStorage.setItem(key,t)}catch{}}
 const reload=performance.getEntriesByType?.('navigation')?.[0]?.type==='reload';
 const preferred=valid(query)&&!(reload&&valid(choice))?query:choice;
 set(valid(preferred)?preferred:'light');
 if(valid(query))save(root.dataset.aoTheme);
 window.addEventListener('storage',e=>{if(e.key===key && valid(e.newValue)) set(e.newValue)});
 
 doc.addEventListener('DOMContentLoaded',()=>{
   ctl=doc.getElementById('ao-theme-switch');
   set(root.dataset.aoTheme);
   if(!ctl)return;
   ctl.addEventListener('click',()=>{
      const t=root.dataset.aoTheme==='dark'?'light':'dark';
      set(t);save(t);
      try{
       const url=new URL(location.href);
       if(url.searchParams.has('tema')){url.searchParams.set('tema',t);history.replaceState(history.state,'',url)}
      }catch{}
   });
   function link(e){
     const a=e.target.closest?.('a[href]');
     if(!a||a.hasAttribute('download')||a.getAttribute('href').startsWith('#'))return;
     try{
       const url=new URL(a.href);
       if(url.protocol!==location.protocol||url.origin!==location.origin)return;
       if(!/(?:\/|\.html|\/(?:kilavuz|kabul|yontem|cep|alan))$/i.test(url.pathname))return;
       if(url.protocol!=='file:'){
         try{if(localStorage.getItem(key)===root.dataset.aoTheme||!localStorage.getItem(key)&&root.dataset.aoTheme==='light')return}catch{}
       }
       url.searchParams.set('tema',root.dataset.aoTheme);a.href=url.href;
     }catch{}
   }
   doc.addEventListener('click',link,true);doc.addEventListener('auxclick',link,true);
 },{once:true});
 window.addEventListener('pageshow',e=>{
   if(e.persisted){try{const stored=localStorage.getItem(key);if(valid(stored))set(stored)}catch{}}
 });
})();
