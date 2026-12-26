'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..', 'dist');
const read = p => fs.readFileSync(path.join(root, p), 'utf8');
const pages = new Map();
const origin = 'https://terratrace.tugcetay.tr';
function documentFor(file) {
  if (!pages.has(file)) {
    const html = read(file).replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, '');
    const ids = [...html.matchAll(/<[a-z][^>]*?\sid="([^"]+)"/gi)].map(m => m[1]);
    assert.equal(ids.length, new Set(ids).size, file + ' yinelenen kimlik ' + ids.filter((x,i) => ids.indexOf(x)!==i));
    pages.set(file, {html, ids:new Set(ids)});
  }
  return pages.get(file);
}
let checked = 0;
for (const name of ['index','dogrulama','yontem','sinirlar','kilavuz']) {
  const file = name + '.html';
  const {html} = documentFor(file);
  for (const [,href] of html.matchAll(/<a\b[^>]*?\shref="([^"]+)"/gi)) {
    const url = new URL(href.replaceAll('&amp;', '&'), origin + '/' + file);
    if (url.origin !== origin) continue;
    let target = url.pathname.slice(1) || 'index.html';
    if (!path.extname(target)) target += '.html';
    const context = file + ' → ' + href;
    assert(fs.existsSync(path.join(root,target)), context);
    if (url.hash && target.endsWith('.html')) {
      assert(documentFor(target).ids.has(decodeURIComponent(url.hash.slice(1))), context);
    }
    checked++;
  }
  assert(html.includes('yontem.html#kaynakca') || html.includes('href="#kaynakca"'), file);
  if (name!=='index') assert(html.includes('/uyum/karsilastirmalar.csv'), file);
}
const method = documentFor('yontem.html').html;
const guide = documentFor('kilavuz.html').html;
const scope = documentFor('sinirlar.html').html;
const observations = read('veri/gozlemler.csv').trim().split(/\r?\n/).slice(1).map(line=>line.split(';'));
assert.equal(observations.length,117);
assert.equal(new Set(observations.map(r=>r[0])).size,13);
assert.equal(new Set(observations.map(r=>r[4])).size,101);
const rows = read('uyum/karsilastirmalar.csv').trim().split(/\r?\n/).slice(1).map(line=>
  line.split(';').map(v=>v.startsWith('"') ? JSON.parse(v) : Number(v.replace(',','.'))));
assert.equal(rows.length,57);
function sample(site,code) {
  const matches = rows.filter(r=>r[0]===site && r[1].startsWith('2021-') && r[2]===code);
  assert.equal(matches.length,1,site+' '+code);
  return matches[0];
}
function fmt(n,d=2) {
  return n.toLocaleString('tr-TR',{minimumFractionDigits:d,maximumFractionDigits:d});
}
const percent = n => '%'+fmt(n);
function values(table) {
  return Array.from(table.matchAll(/<tr>([\s\S]*?)<\/tr>/g),m=>
    Array.from(m[1].matchAll(/<td>([^<]+)<\/td>/g),cell=>cell[1])).filter(r=>r.length);
}
const table = (html,marker) => values(html.split(marker)[1].split('</table>')[0]);
const sites = ['Çökertme','Akbelen','Bafa'];
const triples = ['TED','TDE','EDT'];
const bySite = sites.map(site=>sample(site,'TDE'));
assert.deepEqual(table(scope,'aria-labelledby="ortak-alan-2021"'), [
  bySite.map(r=>fmt(r[8])), bySite.map(r=>percent(r[9])),
  ...triples.map(code=>sites.map(site=>percent(sample(site,code)[12]))),
  bySite.map(r=>percent(r[15]))
]);
const pairs = triples.map(code=>sample(sites[0],code));
assert.deepEqual(table(method,'class="uyum-ozet"'),pairs.map(r=>[fmt(r[10])+' ha',percent(r[12]),fmt(r[13],3)]));
const common = pairs[1];
for (const text of [fmt(common[8])+' ha',percent(common[9]),percent(common[12]),fmt(common[13],3),percent(common[15])]) {
  assert(guide.includes(text) && method.includes(text),text);
}
for (const doc of [method,scope,guide]) {
  assert(doc.includes('alan=cokertme&amp;yil=2021&amp;urun=TD&amp;ortak=1'));
}
for (const r of JSON.parse(read('uyum/ornek.json')).filter(r=>r.name==='Yedi kesit')) {
  for (const text of [fmt(r.accepted,0),percent(r.po*100),fmt(r.k,3)]) assert(method.includes(text),text);
}
console.log(checked+' iç bağlantı, 117 gözlem, 2021 tabloları ve Çökertme örneği doğrulandı.');
