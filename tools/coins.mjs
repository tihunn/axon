// Рисует монеты для всех ачивок: полоска из 20 кадров поворота, web/coins/<значок>.webp. node tools/coins.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { AWARDS } from '../lib/awards.mjs';
import { page } from '../test/page.mjs';

const out = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'web', 'coins'), SIZE = 96;
fs.rmSync(out, { recursive: true, force: true }); fs.mkdirSync(out);
const p = await page({ w: 400, h: 300 });
await p.b.js(`(async()=>{const {Medal,FRAMES}=await import('/js/medal.js');const m=new Medal(document.createElement('canvas'));if(!await m.ready())throw new Error('нет видеокарты');m.size(${SIZE}*FRAMES,${SIZE});window.coin=name=>{m.icon(name);m.clear();for(let i=0;i<FRAMES;i++)m.coin(${SIZE}*(i+.5),${SIZE / 2},${SIZE * 0.44},i/FRAMES*Math.PI*2,.1,9);return m.cv.toDataURL('image/webp',.9)}})()`);
let sum = 0; for (const name of new Set(AWARDS.map(a => a.icon))) { const b = Buffer.from((await p.b.js(`coin('${name}')`)).split(',')[1], 'base64'); sum += b.length; fs.writeFileSync(path.join(out, name + '.webp'), b); }
console.log(fs.readdirSync(out).length, 'монет,', Math.round(sum / 1024), 'КБ'); await p.end();
