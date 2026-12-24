// Переносит карту первой версии отдельной картой. Старый файл только читается.
//   node tools/import-v1.mjs <старая map.json> <папка данных> [название]
// Перенесённое не считается в ачивках: они за то, что сделано здесь.
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import * as M from '../lib/model.mjs';
import { Store, writeSafe } from '../lib/store.mjs';

const MARK = { ok: 'done', meh: 'bad', stuck: 'stuck', turn: 'wrong' };
const low = s => (/^[А-ЯЁA-Z][а-яёa-z]/.test(s) ? s[0].toLowerCase() + s.slice(1) : s), tidy = s => String(s || '').replace(/\s+/g, ' ').trim();

/** Было: заголовок, описание, «готово, когда» и исход у самого блока. Стало: одна фраза, подробности под ней, исход отдельным блоком. */
export function convert(old, name, now = Date.now()) {
  const map = M.newMap(name, now), ids = new Map(), live = Object.values(old.blocks).filter(b => !b.gone && b.title).sort((a, b) => a.born - b.born);
  const put = b => {
    if (ids.has(b.id)) return ids.get(b.id);
    const up = live.find(x => x.id === b.parent), title = tidy(b.title), cond = tidy(b.done).replace(/[.;]$/, ''), more = String(b.desc || '').trim();
    const me = M.add(map, { parent: up ? put(up) : null, text: cond ? `${title} — ${low(cond)}` : title, cond: cond && low(cond), own: !!cond, more: more === title ? '' : more }, b.born || now);
    me.ms = b.ms || 0; ids.set(b.id, me.id); return me.id;
  };
  for (const b of live) { const id = put(b); if (MARK[b.outcome]) M.add(map, { parent: id, mark: MARK[b.outcome], text: tidy(b.note) }, b.doneAt || now); }
  for (const l of Object.values(old.links || {})) if (l.s > 0 && ids.has(l.a) && ids.has(l.b)) try { M.link(map, ids.get(l.a), ids.get(l.b), now); } catch { /* уже соединены нитью */ }
  map.last = ids.get(old.last) || null; map.base = M.sums(map);
  return map;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [, , file, dir, name = 'Старая карта'] = process.argv;
  if (!file || !dir) { console.error('node tools/import-v1.mjs <старая map.json> <папка данных> [название]'); process.exit(1); }
  const store = new Store(dir), map = convert(JSON.parse(fs.readFileSync(file, 'utf8')), name, Date.now() + 1);
  writeSafe(store.at('maps', map.id + '.json'), JSON.stringify(map)); store.awards.brought[map.id] = 1; store.saveAwards(); store.flush();
  console.log(`Перенесено блоков: ${Object.keys(map.blocks).length}, связей: ${Object.keys(map.links).length}. Открыта карта «${store.map.name}», перенесённая лежит в настройках: «${name}»`);
}
