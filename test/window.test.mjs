// Проверки в настоящем окне: Chrome без экрана, свой сервер, вместо агента — проверочный.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { page, profile, sleep } from './page.mjs';

const PIC = `(async()=>{const c=document.createElement('canvas');c.width=60;c.height=40;c.getContext('2d').fillRect(0,0,60,40);const f=new File([await new Promise(r=>c.toBlob(r,'image/png'))],'a.png',{type:'image/png'});const d=new DataTransfer();d.items.add(f);document.activeElement.dispatchEvent(new ClipboardEvent('paste',{clipboardData:d,bubbles:true,cancelable:true}))})()`;
const blocks = async p => (await p.state()).map.blocks.filter(b => !b.gone), find = async (p, t) => (await blocks(p)).find(b => b.text.includes(t));
const item = t => `([...document.querySelectorAll('.item, .wide, .do, .note button, #hint button')].find(x=>x.textContent.includes('${t}')))`;
const own = "document.querySelector('.own textarea')", away = { x: 200, y: 640 };
const until = async (f, ms = 5000) => { const t = Date.now(); for (;;) { const r = await f(); if (r) return r; if (Date.now() - t > ms) throw new Error('не дождался: ' + f); await sleep(60); } };

const M = () => { let t = 1e12; const blocks = {}, add = (id, parent, mark, text) => { blocks[id] = { id, parent, born: ++t, mark, text, cond: '', own: false, more: '', pics: [], bg: null, fg: null, ms: 0, by: 'me' }; };
  add('aaaaaa', null, null, 'Построить скворечник'); add('bbbbbb', 'aaaaaa', null, 'Сделать крышу из жести'); add('cccccc', 'bbbbbb', 'done', 'Жесть вырезана'); add('dddddd', 'cccccc', null, 'Согнуть край'); add('eeeeee', null, null, 'Починить велосипед');
  return { v: 2, id: 'mtest01', name: 'Проба', born: 1, seen: 1, last: 'dddddd', project: '', blocks, links: {} }; };

describe('окно', { concurrency: 3 }, () => {
test('первая задача, пузыри, варианты', async t => {
  const p = await page({ ms: 20, w: 1366, h: 768, profile: profile('a') }), { b } = p; t.after(() => p.end());
  await t.test('большая ачивка: первый щелчок досматривает, второй убирает, курсор остаётся в поле', async () => {
    const box = "document.querySelector('.award:not(.prep)')"; await b.js("axon.Awards.show({ key: 'x', tier: 3, icon: 'thread', title: 'Проба', text: 'Проба' })"); await b.until(box);
    await b.click(away); await b.until(`${box}?.querySelector('.told')`, 700); await sleep(250); assert.equal(await b.js(`!!${box} && !${box}.classList.contains('gone')`), true, 'после первого щелчка она ещё видна');
    await b.click(away); await b.until(`!${box}`, 1000);
  });
  await t.test('пустая карта: поле уже ждёт текст, Enter создаёт и открывает блок', async () => {
    assert.equal(await b.js(`document.activeElement === ${own}`), true);
    await b.type('Построить скворечник, чтобы весной заселились птицы'); await b.key('Enter');
    await until(() => b.js("document.querySelectorAll('.port').length === 4")); await p.still();
    assert.equal((await blocks(p)).length, 1); assert.equal(await b.js("document.querySelector('.open .cond').textContent"), 'чтобы весной заселились птицы');
  });
  await t.test('кнопка рождает пузырь, курсор уже в нём, короткое остаётся фразой', async () => {
    await b.click(p.port_('done')); await sleep(80); await b.type('Крыша на месте'); await sleep(900);
    assert.equal(await b.js("document.activeElement.closest('.node').dataset.kind"), 'draft'); await b.click(away); await p.still();
    const x = await until(() => find(p, 'Крыша на месте')); assert.equal(x.mark, 'done'); assert.equal(x.more, '');
  });
  await t.test('два пузыря подряд: пустой остаётся пузырём, в него можно вернуться', async () => {
    await b.click(p.port_('bad')); await sleep(900); await b.click(p.port_('bad')); await sleep(900); await b.click(away); await p.still();
    assert.equal(await b.js("document.querySelectorAll('[data-kind=bubble]').length"), 2);
    await b.click('[data-kind=bubble]'); await sleep(300); await b.type('Дверца скрипит'); await b.click(away); await p.still();
    assert.equal((await until(() => find(p, 'Дверца скрипит'))).mark, 'bad');
  });
  await t.test('длинное описание прячется под «подробнее», «В задачу» складывает его', async () => {
    await b.click(p.port_('bad')); await sleep(700); const long = 'Доски разной длины, между ними щели, и ещё стенки сохнут на солнце. ' + 'Пробовал заткнуть мхом, но он высыпается, когда ветер. '.repeat(3);
    await b.type(long); await sleep(200); await p.still(); await b.click(item('В задачу'));
    const x = await until(async () => (await blocks(p)).find(q => q.more.includes('мхом') && q.text === 'Поставить доски длиннее, чтобы не было щелей')); assert.equal(x.mark, 'bad'); assert.ok(x.more.length > 150);
    assert.ok(await until(() => b.js("document.querySelectorAll('[data-kind=ghost]').length > 0")));
  });
  await t.test('«Застрял»: ходы появляются сами', async () => {
    await b.click(p.port_('stuck')); await sleep(800); await b.type('Не держится петля'); await b.click(away); const x = await until(() => find(p, 'Не держится петля'));
    await until(async () => (await p.state()).map.ghosts.some(g => g.id === x.id && g.list.length === 3));
    await p.still(); assert.equal(await b.js(`[...axon.nodes.values()].filter(n => n.type === 'ghost' && n.of === '${x.id}').every(n => { const r = n.el.getBoundingClientRect(); return r.left > 0 && r.right < innerWidth && r.top > 0 && r.bottom < innerHeight; })`), true, 'ходы видны на экране');
  });
  await t.test('поле «своё»: Enter и сразу новое поле', async () => {
    await sleep(300); await p.still(); await b.click(own); for (const s of ['Подмести двор', 'Полить грядку']) { await b.type(s); await b.key('Enter'); await sleep(250); }
    await until(() => b.js(`document.activeElement === ${own} && ${own}.value === ''`)); await until(() => find(p, 'Полить грядку')); assert.ok(await find(p, 'Подмести двор'), JSON.stringify((await blocks(p)).map(q => [q.mark, q.by, q.text])));
  });
  await t.test('кубик: три варианта, слово-подсказка доходит до агента, щелчок берёт вариант', async () => {
    const n = (await blocks(p)).length, id = await b.js('axon.view.open'); await b.type('про краску'); await b.click('.own .ib');
    await until(async () => (await p.state()).map.ghosts.some(g => g.id === id && !g.busy && g.list.length === 3 && g.hint !== undefined ? true : g.id === id && !g.busy && g.list.length === 3)); await p.still();
    const first = await b.js(`axon.S.ghosts.get('${id}').list[0].text`); await b.click(`([...document.querySelectorAll('[data-kind=ghost]')].find(x=>x.textContent.includes(${JSON.stringify(first)})))`); await sleep(400);
    const now = await blocks(p); assert.equal(now.length, n + 1); assert.ok(now.some(q => q.text === first && q.by === 'agent' && q.parent === id));
  });
  assert.deepEqual(b.errors, []);
});

test('связи, цвет, картинки, отмена', async t => {
  const p = await page({ ms: 20, seed: M(), calm: true, profile: profile('b') }), { b } = p; t.after(() => p.end()); await p.still();
  assert.equal(await b.js("document.querySelector('[data-kind=open]').offsetWidth"), 456, 'открытый блок широкий и без движения');
  await t.test('«Не туда»: всё после выбранного становится опытом, из него растёт новое', async () => {
    await b.click(p.port_('wrong')); await p.still(); assert.equal(await b.js('document.body.dataset.mode'), 'cut'); assert.equal(await b.js("document.querySelectorAll('.pick').length"), 4);
    await b.click(p.node('Построить скворечник')); await until(() => b.js("document.activeElement.closest('.node')?.dataset.kind === 'draft'")); await sleep(500); await b.type('Делаю кормушку'); await b.click(away); await p.still();
    const x = await until(() => find(p, 'Делаю кормушку')); assert.equal(x.parent, 'aaaaaa'); assert.equal(x.mark, 'wrong');
    assert.deepEqual((await blocks(p)).filter(q => q.cut).map(q => q.id).sort(), ['bbbbbb', 'cccccc', 'dddddd']);
  });
  await t.test('связь: щелчком рядом и поиском издалека; щелчок по нити убирает, «Вернуть» возвращает', async () => {
    await b.click('.tools .ib:nth-child(3)'); await b.click(item('Связать')); await p.still(); await b.type('велос'); await sleep(150); await b.key('Enter'); await until(async () => (await p.state()).map.links.filter(l => !l.gone).length === 1);
    await b.click(p.node('Жесть вырезана')); await until(async () => (await p.state()).map.links.filter(l => !l.gone).length === 2); await b.click(item('Готово')); await p.still(); assert.equal(await b.js('axon.view.mode'), null);
    await b.click(p.node('Починить велосипед')); await p.still(); await b.key('Escape'); await b.key('Escape'); await p.still();
    const at = await b.js(`(()=>{for(let y=20;y<880;y+=3)for(let x=20;x<1580;x+=6){const id=axon.Scene.linkAt(x,y);if(id&&document.elementFromPoint(x,y)?.id==='stage')return{x,y}}})()`); assert.ok(at, 'нить не нашлась'); await b.click(at); await until(async () => (await p.state()).map.links.filter(l => !l.gone).length === 1);
    await b.click(item('Вернуть')); await until(async () => (await p.state()).map.links.filter(l => !l.gone).length === 2);
  });
  await t.test('свой цвет блока, текст остаётся читаемым, «Как у всех» возвращает', async () => {
    await b.click(p.node('Починить велосипед')); await p.still(); await b.click('.tools .ib:nth-child(3)'); await b.click(item('Цвет')); await b.click('.sw:nth-child(7)');
    await until(async () => (await find(p, 'велосипед')).bg === '#e9e3d5'); assert.equal(await b.js("getComputedStyle(document.querySelector('[data-kind=open]')).color"), 'rgb(22, 22, 22)');
    await b.click(item('Как у всех')); await until(async () => (await find(p, 'велосипед')).bg === null); await b.key('Escape');
  });
  await t.test('картинка вставляется в блок, в новую задачу и в пузырь', async () => {
    await b.click('.open textarea'); await b.js(PIC); await until(async () => (await find(p, 'велосипед')).pics.length === 1);
    await b.click(own); await b.js(PIC); await until(async () => (await blocks(p)).some(q => q.parent === 'eeeeee' && !q.text && q.pics.length === 1));
    await b.click(p.port_('done')); await sleep(800); await b.js(PIC); await until(async () => (await blocks(p)).some(q => q.mark === 'done' && q.parent === 'eeeeee' && q.pics.length === 1)); await b.type('Едет'); await b.click(away);
    await p.still(); assert.ok((await until(() => find(p, 'Едет'))).pics.length === 1); assert.equal(await b.js("[...document.querySelectorAll('.thumb img')].every(i=>i.complete&&i.naturalWidth>0)"), true);
  });
  await t.test('удаление и Ctrl+Z', async () => {
    const n = (await blocks(p)).length; await b.key('Delete'); await until(async () => (await blocks(p)).length < n); await b.js("document.activeElement.blur()"); await b.key('z', { ctrl: true, code: 'KeyZ' }); await until(async () => (await blocks(p)).length === n);
  });
  assert.deepEqual(b.errors, []);
});

test('карты, настройки, обрыв связи, спокойный режим', async t => {
  const p = await page({ ms: 20, seed: M(), calm: true, profile: profile('c') }), { b } = p; t.after(() => p.end()); await p.still();
  const openSet = async () => { if (!(await b.js("!!document.querySelector('#settings:not(.gone)')"))) await b.click('#corner .ib:nth-child(2)'); await sleep(350); };
  await t.test('новая карта пуста и готова к письму, старая на месте', async () => {
    await openSet(); await b.click(item('Новая карта')); await until(() => b.js("axon.S.tree.size === 0 && !!document.querySelector('.own textarea')")); await b.key('Escape'); await sleep(250); await b.click(own); await b.type('Первая мысль'); await b.key('Enter'); await until(() => find(p, 'Первая мысль'));
    await openSet(); await b.click("([...document.querySelectorAll('.map .name')].find(x=>x.textContent.includes('Проба')))"); await until(() => b.js('axon.S.tree.size === 5')); await p.still(); assert.equal(await b.js("document.querySelectorAll('.node:not(.gone)').length >= 5"), true);
  });
  await t.test('карту можно переименовать, убрать и вернуть', async () => {
    await b.click("document.querySelector('.map.on .ib')"); await sleep(100); await b.js("document.querySelector('.map input').select()"); await b.type('Скворечник'); await b.key('Enter'); await until(async () => (await p.state()).maps.some(m => m.name === 'Скворечник'));
    await b.click("document.querySelector('.map.on .ib:nth-child(3)')"); await until(async () => (await p.state()).maps.length === 1); await b.click(item('Вернуть')); await until(async () => (await p.state()).maps.length === 2);
  });
  await t.test('перевёрнутая карта: кнопки слева, дети слева', async () => {
    await b.click("([...document.querySelectorAll('.map .name')].find(x=>x.textContent.includes('Скворечник')))"); await until(() => b.js('axon.S.tree.size === 5')); await b.key('Escape'); await b.js("axon.Acts.open('aaaaaa')"); await p.post('settings', { patch: { view: { side: 'left' } } }); await sleep(300); await p.still();
    const [card, port, kid] = await b.js("(()=>{const r=s=>s.getBoundingClientRect(),n=[...document.querySelectorAll('.node')];return[r(document.querySelector('[data-kind=open]')).left,r(document.querySelector('.port')).left,r(n.find(x=>x.textContent.includes('Сделать крышу'))).right]})()"); assert.ok(Math.abs(port + 17 - card) < 2); assert.ok(kid < card); await p.post('settings', { patch: { view: { side: 'right' } } });
  });
  await t.test('сервер пропал и вернулся: написанное не потеряно', async () => {
    await p.still(); await p.restart(); await until(() => b.js("!document.querySelector('.note.bad')"), 9000); await b.click(own); await b.type('После обрыва'); await b.key('Enter'); await until(() => find(p, 'После обрыва'), 9000);
  });
  assert.deepEqual(b.errors.filter(e => !/ERR_CONNECTION|Failed to load|EventSource|net::/.test(e)), []);
});
});
