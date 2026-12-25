import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname } from 'node:path';

const assets = JSON.parse(readFileSync('manifest.json','utf8'));
let bytes = 0;
for (const {path, parts, sha256} of assets) {
  if (!/^dist\/[a-zA-Z0-9_.\/-]+$/.test(path) || path.includes('..')) throw Error('Geçersiz yol');
  let data;
  if (parts.length) {
    data = Buffer.concat(parts.map(part=>readFileSync(part)));
  } else {
    data = readFileSync(path);
  }
  if (createHash('sha256').update(data).digest('hex') !== sha256) throw Error('Eksik veya hatalı dosya '+path);
  if (parts.length) {
    mkdirSync(dirname(path), {recursive:true});
    writeFileSync(path,data);
  }
  bytes += data.byteLength;
}
if(!existsSync('dist/index.html')) throw Error('Ana sayfa bulunamadı.');
console.log('TerraTrace',assets.length,'dosya doğrulandı.', bytes, 'bayt.');
