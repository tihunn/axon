import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { freePort } from './chrome.mjs';

const here = path.dirname(fileURLToPath(import.meta.url)), sleep = ms => new Promise(r => setTimeout(r, ms));
const data = fs.mkdtempSync(path.join(os.tmpdir(), 'axon-s-')), port = await freePort(), url = `http://127.0.0.1:${port}`;
const up = (env = {}) => spawn(process.execPath, [path.join(here, '..', 'server.mjs')], { env: { ...process.env, AXON_DATA: data, AXON_PORT: String(port), AXON_ALONE: '20000', AXON_FAKE: path.join(here, 'fake.mjs'), AXON_FAKE_MS: '2', ...env }, stdio: ['ignore', 'pipe', 'inherit'] });
const alive = async () => { for (let i = 0; i < 100; i++) { try { if ((await fetch(url + '/api/ping')).ok) return; } catch { await sleep(40); } } throw new Error('сервер не поднялся'); };
const post = async (op, body = {}, head = {}) => { const r = await fetch(`${url}/api/${op}`, { method: 'POST', headers: { 'x-axon': '1', ...head }, body: Buffer.isBuffer(body) ? body : JSON.stringify(body) }); return { code: r.status, ...(await r.json()) }; };
const state = async () => (await fetch(url + '/api/state')).json();
const raw = (head, p = '/api/state', method = 'GET') => new Promise(res => { const q = http.request({ host: '127.0.0.1', port, path: p, method, headers: head }, r => { r.resume(); res(r.statusCode); }); q.end(); });
let p, stream; const seen = [];
const listen = async () => { stream = new AbortController(); const r = await fetch(url + '/api/events', { signal: stream.signal }); (async () => { const d = new TextDecoder(); let b = ''; try { for await (const c of r.body) { b += d.decode(c, { stream: true }); let i; while ((i = b.indexOf('\n\n')) >= 0) { const m = /^data: (.*)$/m.exec(b.slice(0, i)); b = b.slice(i + 2); if (m) seen.push(JSON.parse(m[1])); } } } catch { /* закрыли */ } })(); };
const until = async f => { for (let i = 0; i < 250; i++) { const x = seen.find(f); if (x) return x; await sleep(10); } throw new Error('не пришло: ' + f); };

test.before(async () => { p = up(); await alive(); await listen(); });
test.after(async () => { stream.abort(); p.kill(); await new Promise(r => p.on('exit', r)); fs.rmSync(data, { recursive: true, force: true, maxRetries: 5 }); });

test('чужие страницы не читают и не пишут', async () => {
  assert.equal(await raw({ host: `127.0.0.1:${port}` }), 200); assert.equal(await raw({ host: 'evil.com' }), 403);
  assert.equal(await raw({ host: `127.0.0.1:${port}`, origin: 'https://evil.com' }), 403); assert.equal(await raw({ host: `127.0.0.1:${port}`, 'sec-fetch-site': 'cross-site' }), 403);
  assert.equal(await raw({ host: `127.0.0.1:${port}` }, '/api/undo', 'POST'), 403);
  for (const f of ['/../server.mjs', '/..%2fserver.mjs', '/%2e%2e/app.json', '/pic/..%2f..%2fsettings.json']) assert.equal(await raw({ host: `127.0.0.1:${port}` }, f), 404, f);
  assert.equal((await post('constructor')).code, 404); assert.equal((await post('__proto__')).code, 404);
});
test('блоки, метки, связи, шаг назад', async () => {
  const a = await post('add', { id: 'aaaa1111', text: 'Построить скворечник' }); assert.equal(a.id, 'aaaa1111');
  await post('add', { id: 'bbbb2222', parent: 'aaaa1111', mark: 'bad', text: 'Протекает' }); await post('add', { id: 'cccc3333', text: 'Купить гвозди' });
  const l = await post('link', { a: 'bbbb2222', b: 'cccc3333' }); assert.ok(l.id);
  await post('edit', { id: 'bbbb2222', set: { text: 'Протекает крыша', bg: '#223344' } });
  let s = await state(); assert.equal(s.map.blocks.length, 3); assert.equal(s.map.links.length, 1); assert.equal(s.map.blocks[1].text, 'Протекает крыша');
  assert.equal((await post('remove', { id: 'aaaa1111' })).n, 2); await post('undo'); s = await state(); assert.equal(s.map.blocks.filter(b => !b.gone).length, 3);
  assert.equal((await post('edit', { id: 'нету', set: {} })).code, 404); assert.equal((await post('add', { parent: 'нету' })).code, 404);
  await until(m => m.type === 'patch' && m.blocks.some(b => b.id === 'bbbb2222')); await until(m => m.type === 'got' && m.award.key === 'thread');
});
test('варианты приходят в окно и становятся блоками', async () => {
  await post('open', { id: 'aaaa1111' }); await post('ways', { id: 'aaaa1111', hint: 'про краску' });
  const g = await until(m => m.type === 'ghosts' && m.id === 'aaaa1111' && m.list.length === 3 && !m.busy); assert.ok(g.list[0].text.startsWith('про краску'));
  assert.equal((await post('take', { id: 'aaaa1111', ghost: g.list[0].id, as: 'dddd4444' })).id, 'dddd4444'); assert.equal((await post('take', { id: 'aaaa1111', ghost: g.list[0].id })).code, 404);
  const s = await state(); assert.equal(s.map.blocks.find(b => b.id === 'dddd4444').by, 'agent'); assert.equal(s.map.ghosts.find(x => x.id === 'aaaa1111').list.length, 2);
  await post('form', { id: 'bbbb2222' }); assert.equal((await state()).map.blocks.find(b => b.id === 'bbbb2222').text, 'Поставить доски длиннее, чтобы не было щелей');
});
test('картинка сохраняется и отдаётся, мусор — нет', async () => {
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
  const { id } = await post('pic', png); const r = await fetch(`${url}/pic/${id}`); assert.equal(r.headers.get('content-type'), 'image/png'); assert.ok(Buffer.from(await r.arrayBuffer()).equals(png));
  assert.equal((await post('pic', Buffer.from('<html>'))).code, 400); await post('edit', { id: 'aaaa1111', set: { pics: [id] } }); assert.deepEqual((await state()).map.blocks.find(b => b.id === 'aaaa1111').pics, [id]);
});
test('карты: новая чистая, переключение, удаление и возврат', async () => {
  const one = (await state()).map.id; await post('mapnew', { name: 'Вторая' }); let s = await state(); assert.equal(s.map.blocks.length, 0); assert.equal(s.maps.length, 2);
  await post('add', { text: 'Другое дело' }); await post('mapopen', { id: one }); assert.ok((await state()).map.blocks.length >= 4);
  await post('mapdrop', { id: one }); s = await state(); assert.equal(s.maps.length, 1); assert.equal(s.map.name, 'Вторая'); await post('mapundrop'); s = await state(); assert.equal(s.map.id, one); assert.equal(s.maps.length, 2);
  await until(m => m.type === 'got' && m.award.key === 'map2'); assert.equal((await post('awards')).list.find(a => a.key === 'map2').at > 0, true);
});
test('настройки доходят, плохой адрес для ключа отвергается', async () => {
  await post('settings', { patch: { view: { counters: true } } }); assert.equal((await state()).settings.view.counters, true); await until(m => m.type === 'settings' && m.settings.view.counters);
  assert.equal((await post('key', { url: 'http://evil.com', key: 'x' })).code, 400); assert.equal((await post('project', { path: 'C:\\нет' })).code, 400); assert.equal((await post('login', { name: 'fake' })).code, 409);
});
test('второй сервер на тех же данных не поднимается, данные переживают перезапуск', async () => {
  const q = up({ AXON_PORT: String(port + 1) }); let out = ''; q.stdout.on('data', d => { out += d; }); assert.equal(await new Promise(r => q.on('exit', r)), 0); assert.match(out, /Уже открыто/);
  const before = await state(); stream.abort(); await sleep(350); p.kill(); await new Promise(r => p.on('exit', r)); p = up(); await alive(); await listen();
  const after = await state(); assert.deepEqual(after.map.blocks.map(b => b.text), before.map.blocks.map(b => b.text)); assert.equal(after.map.id, before.map.id);
});
