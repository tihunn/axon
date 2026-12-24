import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { alike, condOf, findCond, fold, gist, shortName, taskOf } from '../web/shared/text.js';
import { treeOf } from '../web/shared/tree.js';
import { moves } from '../web/shared/moves.js';
import * as M from '../lib/model.mjs';
import * as A from '../lib/awards.mjs';
import { Store } from '../lib/store.mjs';
import { Asks, lines, mapText, parse } from '../lib/asks.mjs';
import { Rest } from '../lib/rest.mjs';
import { safeUrl } from '../lib/agents/api.mjs';
import { Claude } from '../lib/agents/claude.mjs';
import { convert } from '../tools/import-v1.mjs';
import Fake from './fake.mjs';

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'axon-t-'));
const wait = ms => new Promise(r => setTimeout(r, ms));
const until = async f => { for (let i = 0; i < 200; i++) { if (f()) return; await wait(10); } throw new Error('не дождался'); };
const cond = s => { const c = findCond(s); return c && s.slice(...c); };

test('условие находится внутри фразы', () => {
  assert.equal(cond('Повесить полку, чтобы книги не лежали на полу'), 'чтобы книги не лежали на полу');
  assert.equal(cond('Отшлифовать дверцу — пальцы не цепляются'), 'пальцы не цепляются');
  assert.equal(cond('Собрать скворечник\nкрыша не протекает'), 'крыша не протекает');
  assert.equal(cond('Когда пойдёт дождь, закрыть окно на чердаке'), 'Когда пойдёт дождь');
  assert.equal(cond('Красить забор, пока не стемнеет. Потом отдохнуть'), 'пока не стемнеет');
  assert.equal(cond('Покрасить крышу'), null);
  assert.equal(cond(''), null);
  assert.equal(cond('чтобы'), null);
});
test('своё условие важнее найденного', () => {
  const s = 'Повесить полку, чтобы книги не лежали на полу';
  assert.deepEqual(condOf({ text: s, own: true, cond: 'полку' }), [9, 14]);
  assert.equal(condOf({ text: s, own: true, cond: '' }), null);
  assert.equal(taskOf({ text: s }), 'Повесить полку');
});
test('длинная запись складывается в короткую', () => {
  assert.deepEqual(fold('Крыша протекает'), { text: 'Крыша протекает', more: '' });
  const f = fold('ну короче, я прибил доски к крыше, но между ними остались щели и вода течёт прямо внутрь, а ещё краска облезла со всех сторон');
  assert.ok(f.text.length <= 84 && f.more.startsWith('ну короче'), f.text);
  assert.ok(!/^ну/i.test(f.text));
  assert.ok(gist('а'.repeat(400)).length <= 84);
  assert.equal(gist('   '), '');
  assert.equal(shortName('Проверить новую крышу скворечника'), 'Крышу');
});
test('похожее похоже, разное — нет', () => {
  assert.ok(alike('Покрасить крышу скворечника', 'Крыша скворечника протекает') > 0.5);
  assert.equal(alike('Покрасить крышу', 'Купить хлеба'), 0);
});

const grow = () => { const m = M.newMap('Проба'); const a = M.add(m, { text: 'Построить скворечник' }), b = M.add(m, { parent: a.id, text: 'Прибить крышу' }), c = M.add(m, { parent: b.id, mark: 'bad', text: 'Протекает' }); return { m, a, b, c }; };
test('цепочка закрыта, когда всё кривое исправлено', () => {
  const { m, a, b, c } = grow();
  assert.equal(M.tree(m).closed(b.id), false);
  M.add(m, { parent: c.id, mark: 'done', text: 'Доски длиннее' });
  assert.equal(M.tree(m).closed(c.id), true); assert.equal(M.tree(m).closed(b.id), true); assert.equal(M.tree(m).closed(a.id), false);
  M.add(m, { parent: b.id, mark: 'stuck' });
  assert.equal(M.tree(m).closed(b.id), false);
});
test('не туда: хвост становится опытом, начало остаётся', () => {
  const { m, a, b, c } = grow();
  assert.deepEqual(M.cut(m, a.id, c.id), [b.id, c.id]);
  assert.ok(m.blocks[b.id].cut && m.blocks[c.id].cut && !m.blocks[a.id].cut);
  assert.throws(() => M.cut(m, c.id, a.id));
});
test('блоки чистятся от лишнего', () => {
  const { m, a } = grow();
  const x = M.add(m, { id: 'abcd1234', parent: a.id, text: 'к'.repeat(900), bg: 'red', fg: '#AABBCC', pics: ['../../x.png', '0123456789abcdef.png'], hack: 1 });
  assert.equal(x.text.length, 600); assert.equal(x.bg, null); assert.equal(x.fg, '#aabbcc'); assert.deepEqual(x.pics, ['0123456789abcdef.png']); assert.equal(x.hack, undefined);
  assert.equal(M.add(m, { id: 'abcd1234', text: 'ещё раз' }), x);
  assert.throws(() => M.add(m, { id: '../x' })); assert.throws(() => M.add(m, { parent: 'нет такого' })); assert.throws(() => M.add(m, { mark: '__proto__' }));
  M.edit(m, a.id, { text: 'Новый текст', id: 'zzz', parent: 'zzz' }); assert.equal(a.parent, null); assert.equal(a.text, 'Новый текст');
});
test('связи и удаление', () => {
  const { m, a, b, c } = grow();
  const l = M.link(m, a.id, c.id); assert.equal(M.link(m, c.id, a.id), l);
  assert.throws(() => M.link(m, a.id, b.id)); assert.throws(() => M.link(m, a.id, a.id));
  M.unlink(m, l.id); assert.ok(l.gone); M.link(m, a.id, c.id); assert.ok(!l.gone);
  assert.deepEqual(M.remove(m, b.id), [b.id, c.id]); assert.equal(M.alive(m).length, 1);
});
test('кольцо в файле не вешает карту', () => {
  const t = treeOf([{ id: 'a', parent: 'b', born: 1 }, { id: 'b', parent: 'a', born: 2 }]);
  assert.equal(t.chain('a').length, 2); assert.equal(t.closed('a'), false);
});

test('хранилище: запись, шаг назад, копии, порча', async () => {
  const d = tmp(), s = new Store(d);
  s.mark('add'); const a = M.add(s.map, { text: 'раз' }); s.mark('add'); const b = M.add(s.map, { text: 'два' });
  s.mark('edit:' + a.id); M.edit(s.map, a.id, { text: 'р' }); s.mark('edit:' + a.id); M.edit(s.map, a.id, { text: 'раз-раз' });
  assert.ok(s.back()); assert.equal(s.map.blocks[a.id].text, 'раз');
  assert.ok(s.back()); assert.ok(s.map.blocks[b.id].gone); s.flush();
  const id = s.map.id; s.create('Другая'); assert.equal(s.list().length, 2); s.open(id); assert.equal(s.map.blocks[a.id].text, 'раз');
  s.drop(id); assert.equal(s.list().length, 1); assert.equal(s.undrop(), id); assert.equal(s.list().length, 2);
  s.open(id); s.flush(); fs.copyFileSync(path.join(d, 'maps', id + '.json'), path.join(d, 'backup', `${id}~2026-01-01-000000.json`)); fs.writeFileSync(path.join(d, 'maps', id + '.json'), '{обрыв');
  const again = new Store(d); assert.equal(again.map.blocks[a.id].text, 'раз'); assert.match(again.notice, /последняя копия/);
  assert.throws(() => { again.map.blocks = {}; again.flush(); }, /короче/);
  fs.rmSync(d, { recursive: true });
});
test('настройки: чужие поля и типы не проходят', () => {
  const d = tmp(), s = new Store(d);
  s.setSettings({ view: { braid: false, chain: 5, evil: 1 }, evil: { a: 1 }, pick: { done: 2, bad: 'x' } });
  assert.equal(s.settings.view.braid, false); assert.equal(s.settings.view.chain, 'auto'); assert.equal(s.settings.view.evil, undefined); assert.equal(s.settings.evil, undefined); assert.deepEqual(s.settings.pick, { done: 2 });
  assert.equal(new Store(d).settings.view.braid, false); fs.rmSync(d, { recursive: true });
});
test('картинки: только настоящие, одинаковые хранятся один раз', () => {
  const d = tmp(), s = new Store(d), png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10]), Buffer.alloc(20)]);
  const id = s.addPic(png); assert.equal(s.addPic(png), id); assert.equal(fs.readdirSync(path.join(d, 'images')).length, 1);
  assert.throws(() => s.addPic(Buffer.from('<svg onload=alert(1)>'))); assert.equal(s.picFile('../settings.json'), null); fs.rmSync(d, { recursive: true });
});

test('ачивки: по одной, полученное не отбирается', () => {
  const { m } = grow(), got = {}, s = A.total([M.sums(m)], { days: 1, maps: 1 });
  assert.deepEqual(A.check(got, s).map(a => a.key), ['first', 'thread', 'bad1']); assert.equal(A.check(got, s).length, 0);
  assert.equal(A.check(got, A.total([], {})).length, 0); assert.ok(got.first);
  const two = A.total([{ deep: 5, threads: 60 }, { deep: 7, threads: 41 }]); assert.equal(two.deep, 7); assert.equal(two.threads, 101);
  assert.equal(new Set(A.AWARDS.map(a => a.key)).size, A.AWARDS.length); assert.ok(A.AWARDS.every(a => a.of(two).every(Number.isFinite)));
});

test('ответ агента: кавычки, списки, обрывки', () => {
  assert.deepEqual(parse('{"t":"Поставить доски длиннее, чтобы не было щелей.","c":"чтобы не было щелей."}'), { text: 'Поставить доски длиннее, чтобы не было щелей', cond: 'чтобы не было щелей' });
  assert.equal(parse('1. {"t":"Покрасить дверь до обеда завтра","c":"чего нет в тексте"}').cond, '');
  for (const x of ['', '```json', 'Вот варианты:', '{"t":', '{"t":""}', '[']) assert.equal(parse(x), null);
  const got = [], r = lines(x => got.push(x.text)); for (const c of '[{"t":"Первая задача"},\n{"t":"Вторая задача"}]') r.push(c); r.end(); assert.deepEqual(got, ['Первая задача', 'Вторая задача']);
});
test('агент видит цепочку, соседей и связи, но не удалённое', () => {
  const { m, a, b, c } = grow(); const x = M.add(m, { text: 'Купить гвозди' }); const y = M.add(m, { text: 'Тайна' }); M.remove(m, y.id); M.link(m, c.id, x.id); M.edit(m, c.id, { more: 'Вода по углам' });
  const s = mapText(m, c.id); assert.match(s, /▶ \(криво\) Протекает \| подробно: Вода по углам/); assert.match(s, /Построить скворечник[\s\S]*Прибить крышу/); assert.match(s, /Связано с ▶: Купить гвозди/); assert.ok(!s.includes('Тайна'));
});
const asker = (on = true) => { const d = tmp(), store = new Store(d), fake = new Fake(), shown = []; const asks = new Asks({ store, agent: () => (on ? fake : null), show: id => shown.push(id), change: (id, set) => M.edit(store.map, id, set) }); return { store, fake, asks, m: store.map, end: () => { store.flush(); fs.rmSync(d, { recursive: true }); } }; };
test('три варианта, кубик даёт другие, подсказка доходит', async () => {
  const { asks, m, fake, end } = asker(), a = M.add(m, { text: 'Построить скворечник' });
  asks.ways(a.id); await until(() => !asks.view(a.id).busy); const one = asks.view(a.id).list.map(x => x.text); assert.equal(one.length, 3); assert.equal(asks.view(a.id).list[0].cond, 'пока не стемнело');
  asks.ways(a.id, 'про краску'); await until(() => !asks.view(a.id).busy); assert.ok(asks.view(a.id).list[0].text.startsWith('про краску')); assert.ok(fake.calls[1].prompt.includes(one[0]));
  const g = asks.view(a.id).list[1]; assert.equal(asks.take(a.id, g.id).text, g.text); assert.equal(asks.view(a.id).list.length, 2); assert.equal(asks.take(a.id, g.id), null);
  asks.hide(a.id); assert.equal(asks.view(a.id).list.length, 0); end();
});
test('готовое заранее появляется сразу, устаревшее не показывается', async () => {
  const { asks, m, fake, end } = asker(), a = M.add(m, { text: 'Построить скворечник' });
  asks.prepare(a.id); await until(() => fake.calls.length === 1 && !asks.busy); asks.ways(a.id); assert.equal(asks.view(a.id).list.length, 3); assert.equal(fake.calls.length, 1);
  asks.prepare(a.id); await until(() => fake.calls.length === 2 && !asks.busy); M.edit(m, a.id, { text: 'Построить кормушку' }); asks.ways(a.id); assert.equal(asks.view(a.id).busy, true); await until(() => !asks.view(a.id).busy); assert.equal(fake.calls.length, 3); end();
});
test('просьба посреди подготовки подхватывает её', async () => {
  const { asks, m, fake, end } = asker(), a = M.add(m, { text: 'Построить скворечник' });
  asks.prepare(a.id); asks.ways(a.id); await until(() => !asks.view(a.id).busy); assert.equal(asks.view(a.id).list.length, 3); assert.equal(fake.calls.length, 1); end();
});
test('без агента выпадают общие ходы, ошибка агента видна', async () => {
  const off = asker(false), a = M.add(off.m, { text: 'Построить', mark: 'stuck' }); off.asks.ways(a.id); assert.equal(off.asks.view(a.id).list.length, 3); assert.equal(off.asks.view(a.id).kind, 'free'); off.end();
  const on = asker(), b = M.add(on.m, { text: 'УПАДИ' }); on.asks.ways(b.id); await until(() => !on.asks.view(b.id).busy); assert.match(on.asks.view(b.id).err, /Лимит/); on.end();
  assert.equal(new Set(moves('next', moves('next').map(m => m.text)).map(m => m.text)).size, 3);
});
test('запись складывается в задачу, лишнее ложится рядом', async () => {
  const { asks, m, end } = asker(), a = M.add(m, { text: 'Построить скворечник' }), b = M.add(m, { parent: a.id, mark: 'bad', text: 'Доски короткие', more: 'Доски короткие, щели, и ещё стенки сохнут' });
  await asks.form(b.id); assert.equal(b.text, 'Поставить доски длиннее, чтобы не было щелей'); assert.equal(b.cond, 'чтобы не было щелей'); assert.match(b.more, /и ещё стенки/);
  assert.deepEqual(asks.view(a.id).list.map(x => [x.text, x.mark]), [['Покрасить стенки, чтобы не сохли', 'bad']]); end();
});

test('перерывы: срок, пауза в работе, отдых, повтор один раз', () => {
  const c = { on: true, eyes: 20, move: 40 }, r = new Rest(() => c), go = (sec, idle = 0, open = true) => { const out = []; for (let i = 0; i < sec; i++) { const x = r.tick(1, typeof idle === 'function' ? idle(i) : idle, open); if (x) out.push([i, x.show ? x.kind + (x.again ? '+' : '') : 'отдых ' + x.rested]); } return out; };
  assert.deepEqual(go(1199), []); assert.deepEqual(go(1, 4), [[0, 'eyes']]);                       // двадцать минут и пауза в четыре секунды
  assert.deepEqual(go(25, i => i), [[20, 'отдых eyes']].map(x => [x[0], x[1]]));
  assert.equal(go(1200 + 179).length, 1);                                                          // печатает без остановки: не дольше трёх минут
  r.reset(); r.eyes = 1; r.move = 99999; assert.equal(go(2, 5)[0][1], 'eyes'); const more = go(1000, i => (i % 10 < 5 ? 0 : 4)); assert.deepEqual(more.map(x => x[1]), ['eyes+']);
  r.reset(); r.eyes = 1; r.move = 99999; go(2, 5); r.seen(); assert.deepEqual(go(1000, 4), []);     // навёл мышь — больше не напоминает
});
test('перерывы: свёрнутая карта и пауза останавливают отсчёт', () => {
  const c = { on: true, eyes: 20, move: 40 }, r = new Rest(() => c);
  for (let i = 0; i < 600; i++) r.tick(1, 0, true); const left = r.view().left; for (let i = 0; i < 5000; i++) r.tick(1, 0, false); assert.equal(r.view().left, left);
  r.paused = true; for (let i = 0; i < 5000; i++) r.tick(1, 0, true); assert.equal(r.view().left, left); r.paused = false; c.on = false; for (let i = 0; i < 5000; i++) assert.equal(r.tick(1, 0, true), null);
  c.on = true; r.tick(1, 400, true); assert.equal(r.view().left, 1200);                            // ушёл на пять минут — отдохнул
});
test('ключ не уйдёт открытым текстом в интернет', () => {
  for (const u of ['https://api.openai.com/v1', 'http://127.0.0.1:11434/v1', 'http://192.168.0.5:1234/v1', 'http://10.0.0.2/v1']) assert.ok(safeUrl(u), u);
  for (const u of ['http://api.openai.com/v1', 'ftp://x', 'пусто', 'http://127.0.0.1.evil.com/v1', 'http://localhost.evil.com/']) assert.ok(!safeUrl(u), u);
});
test('лимит у агента: просьба уходит другому, а заранее ничего не готовится', async () => {
  const { asks, store, m, end } = asker(), a = M.add(m, { text: 'Построить скворечник' }), one = { run: async () => { throw Object.assign(new Error('Лимит'), { code: 'limit' }); } }, two = new Fake(); let now = one, asked = 0;
  asks.agent = () => now; asks.failed = () => { asked++; return (now = two); };
  asks.ways(a.id); await until(() => !asks.view(a.id).busy); assert.equal(asks.view(a.id).list.length, 3); assert.equal(asks.view(a.id).err, ''); assert.equal(asked, 1);
  now = one; asks.failed = () => null; asks.ways(a.id); await until(() => !asks.view(a.id).busy); assert.equal(asks.view(a.id).err, 'Лимит');
  const c = new Claude('.'), at = Date.now() / 1000 + 600; let said = 0; c.onLimits = () => said++; now = c;
  c.spent({ unifiedWindows: { five_hour: { utilization: 0.38, resetsAt: at }, seven_day: { utilization: 0.11, resetsAt: at } } }); assert.equal(c.limits.primary.usedPercent, 38); assert.equal(said, 1); assert.equal(asks.saving, false);
  c.spent({ unifiedWindows: { five_hour: { utilization: 0.71, resetsAt: at } } }); assert.equal(asks.saving, true); c.spent({ unifiedWindows: { five_hour: { utilization: 0.71, resetsAt: at - 900 } } }); assert.equal(asks.saving, false); c.spent({}); assert.equal(said, 3);
  assert.equal(store.settings.agent.reserve, 50); end();
});
test('карта первой версии переносится: фраза с условием, исход отдельным блоком, ачивки с нуля', () => {
  const b = (id, parent, title, more = {}) => ({ id, parent, title, born: 1000 + Number(id.slice(1)), desc: '', done: '', outcome: null, note: '', ms: 0, gone: 0, ...more });
  const old = { v: 1, last: 'b2', blocks: { b1: b('b1', null, 'Построить скворечник', { done: 'Весной заселились птицы.', desc: 'Из старых досок' }), b2: b('b2', 'b1', 'Сделать крышу', { outcome: 'meh', note: 'Протекает угол', doneAt: 5000 }), b3: b('b3', 'b1', 'Лишнее', { gone: 9 }), b4: b('b4', null, 'Починить велосипед') },
    links: { l1: { id: 'l1', a: 'b2', b: 'b4', s: 1 }, l2: { id: 'l2', a: 'b1', b: 'b4', s: 0 }, l3: { id: 'l3', a: 'b1', b: 'b2', s: 1 } } };
  const m = convert(old, 'Старая'), all = Object.values(m.blocks), by = t => all.find(x => x.text.startsWith(t));
  assert.equal(all.length, 4); assert.equal(by('Построить').text, 'Построить скворечник — весной заселились птицы'); assert.equal(by('Построить').cond, 'весной заселились птицы'); assert.equal(by('Построить').more, 'Из старых досок');
  assert.equal(by('Протекает').mark, 'bad'); assert.equal(by('Протекает').parent, by('Сделать').id); assert.equal(m.last, by('Сделать').id); assert.equal(Object.keys(m.links).length, 1); assert.equal(m.base.blocks, 4); assert.ok(Object.keys(m.blocks).every(k => /^[a-z0-9]{4,14}$/.test(k)));
});
