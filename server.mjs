// Сервер карты: хранит данные, зовёт агента, следит за перерывами и отдаёт страницу. Слушает только этот компьютер.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Store, dayOf, defaultDir, PIC } from './lib/store.mjs';
import * as M from './lib/model.mjs';
import * as A from './lib/awards.mjs';
import { Asks } from './lib/asks.mjs';
import { Rest } from './lib/rest.mjs';
import { Helper } from './lib/helper.mjs';
import { Keys } from './lib/keys.mjs';
import { killTree, cleanEnv } from './lib/agents/base.mjs';
import { Codex } from './lib/agents/codex.mjs';
import { Claude } from './lib/agents/claude.mjs';
import { Cli } from './lib/agents/cli.mjs';
import { Api, PRESETS, safeUrl } from './lib/agents/api.mjs';
import { fold } from './web/shared/text.js';

const here = path.dirname(fileURLToPath(import.meta.url)), web = path.join(here, 'web');
const APP = JSON.parse(fs.readFileSync(path.join(here, 'app.json'), 'utf8'));
const dir = defaultDir(), infoFile = path.join(dir, 'server.json');
const ALONE = Number(process.env.AXON_ALONE || 90e3), FAKE = process.env.AXON_FAKE;
fs.mkdirSync(dir, { recursive: true });

// второй сервер на тех же данных затирал бы карту первого
let old = null;
try { old = JSON.parse(fs.readFileSync(infoFile, 'utf8')); process.kill(old.pid, 0); } catch { old = null; }
for (const end = Date.now() + 12e3; old;) {
  try {
    const r = await fetch(`http://127.0.0.1:${old.port}/api/ping`, { signal: AbortSignal.timeout(2000) });
    if ((await r.json()).app === APP.id) { console.log(`Уже открыто: http://127.0.0.1:${old.port}`); process.exit(0); }
    old = null;                                                        // порт занял кто-то другой
  } catch (e) {
    if (e.name !== 'TimeoutError') old = null;                         // порт закрыт: прошлый сервер упал
    else if (Date.now() > end) { console.error('Прошлый сервер ещё работает, но не отвечает'); process.exit(1); }
  }
}

const store = new Store(dir), keys = new Keys(path.join(dir, 'keys.json'));
const conf = g => store.settings[g];

// ---------------------------------------------------------------- окна
const windows = new Set();
const send = msg => { const s = `data: ${JSON.stringify(msg)}\n\n`; for (const w of windows) w.write(s); };
const note = (text, bad = false) => send({ type: 'note', text, bad });

const dirty = { blocks: new Set(), links: new Set() };
let timer = null, broken = '';
function touch(blocks = [], links = []) {
  blocks.forEach(x => dirty.blocks.add(x)); links.forEach(x => dirty.links.add(x));
  store.save();
  timer ||= setImmediate(() => {
    timer = null;
    const m = store.map;
    send({ type: 'patch', map: m.id, last: m.last, blocks: [...dirty.blocks].map(i => m.blocks[i]).filter(Boolean), links: [...dirty.links].map(i => m.links[i]).filter(Boolean) });
    dirty.blocks.clear(); dirty.links.clear();
    awards();
  });
}
const mapView = () => ({ id: store.map.id, name: store.map.name, last: store.map.last, project: store.map.project || '', blocks: Object.values(store.map.blocks), links: Object.values(store.map.links), ghosts: asks.all() });
const sendMap = () => send({ type: 'map', map: mapView(), maps: store.list() });
process.on('uncaughtException', e => { console.error(e); if (broken !== e.message) { broken = e.message; note(`Карта не сохранилась: ${e.message}`, true); } });

// ---------------------------------------------------------------- ачивки
/** Принесённое из другой программы не считается: base — числа карты в день переноса. */
const own = m => { const s = M.sums(m), b = m.base; if (b) for (const k of Object.keys(s)) s[k] = k === 'deep' || k === 'wide' ? (s[k] > (b[k] || 0) ? s[k] : 0) : Math.max(0, s[k] - (b[k] || 0)); return s; };
const totals = () => A.total([...Object.entries(store.awards.sums).filter(([id]) => id !== store.map.id).map(([, s]) => s), own(store.map)], { days: store.awards.days.length, maps: store.list().filter(m => !store.awards.brought?.[m.id]).length, rests: store.awards.rests });
function awards() {
  store.awards.sums[store.map.id] = own(store.map);
  if (store.map.base) (store.awards.brought ||= {})[store.map.id] = 1;
  const fresh = A.check(store.awards.got, totals());
  if (fresh.length) { store.saveAwards(); for (const a of fresh) send({ type: 'got', award: A.view(a) }); }
}
function acted() { const d = dayOf(); if (!store.awards.days.includes(d)) { store.awards.days.push(d); store.saveAwards(); } }

// ---------------------------------------------------------------- агенты
const agentDir = path.join(dir, 'agent');                              // пустая папка: агенту нечего здесь читать
fs.mkdirSync(agentDir, { recursive: true });
const apiConf = () => { const a = conf('agent'); return { url: a.apiUrl, kind: a.apiKind, model: a.apiModel, key: keys.get(a.apiUrl) }; };
const ALL = FAKE ? { fake: new (await import(pathToFileURL(FAKE).href)).default() } : { claude: new Claude(agentDir), codex: new Codex(agentDir), cli: new Cli(agentDir, () => conf('agent').command), api: new Api(apiConf) };
const health = {}; let agent = null, checking = false, again = false, logging = null, checkedAt = 0;
const agentView = () => ({ use: conf('agent').use, now: agent?.name || null, title: agent?.title || null, checking, logging: logging?.name || null, saving: asks.saving,
  limits: agent?.limits ? { hour: agent.limits.primary?.usedPercent ?? null, week: agent.limits.secondary?.usedPercent ?? null } : null,
  all: Object.fromEntries(Object.entries(ALL).map(([k, a]) => [k, { title: a.title, canLogin: a.canLogin, ...health[k] }])), hasKey: keys.has(conf('agent').apiUrl), models: ALL.api?.models || [], presets: PRESETS });
const sendAgent = () => send({ type: 'agent', agent: agentView() });
/** Claude первым: он отвечает вдвое быстрее Codex. У кого кончился лимит, тот отдыхает, и просьба уходит следующему. */
const tired = new Map();
function choose() {
  const use = conf('agent').use, order = FAKE ? Object.keys(ALL) : use === 'auto' ? ['claude', 'codex', 'api', 'cli'] : [use], ok = order.filter(k => health[k]?.ok).map(k => ALL[k]), was = agent;
  for (const [a, till] of tired) if (till < Date.now()) tired.delete(a);
  agent = ok.find(a => !tired.has(a)) || ok[0] || null; sendAgent();
  if (agent && agent !== was) { agent.warm?.(); if (opened.id) prepareSoon(opened.id); }
  return agent;
}
/** Кто сейчас готов работать. Проверка, которая не успела, ничего не меняет: молчание — ещё не «нет». */
async function check() {
  if (checking) { again = true; return; }
  checking = true; checkedAt = Date.now(); sendAgent();
  const a = conf('agent');
  if (a.apiUrl) await keys.load(a.apiUrl);
  await Promise.all(Object.entries(ALL).map(async ([k, e]) => { const h = await e.ready().catch(x => ({ ok: false, why: x.message })); if (!h.slow || !health[k]) health[k] = h; }));
  checking = false; checkedAt = Date.now(); choose();
  if (again) { again = false; return check(); }
}
for (const a of Object.values(ALL)) a.onLimits = () => { if (a === agent) sendAgent(); };

/** Вход делает сам человек: открывается окно с командой входа. Как только вход виден, окно закрывается, а агент включается. */
function login(name) {
  const a = ALL[name], cmd = a?.loginCommand?.();
  if (!cmd) throw Object.assign(new Error(`${a?.title || 'Агент'} не найден на этом компьютере`), { status: 409 });
  if (logging) { clearInterval(logging.timer); killTree(logging.p); }
  const q = s => (/[\s&()^]/.test(s) ? `"${s}"` : s);
  const p = spawn(process.env.ComSpec || 'cmd.exe', [`/d /s /c "start "${APP.name}: вход в ${a.title}" /wait ${process.env.ComSpec || 'cmd.exe'} /d /s /c "${cmd.map(q).join(' ')}""`], { windowsHide: true, windowsVerbatimArguments: true, stdio: 'ignore', env: cleanEnv() });
  const me = logging = { name, p, busy: false, until: Date.now() + 10 * 60e3 };
  const done = async ok => {
    if (logging !== me) return;
    clearInterval(me.timer); logging = null; killTree(p);
    if (ok) { store.setSettings({ agent: { use: name } }); send({ type: 'settings', settings: store.settings }); }
    await check();
    note(ok ? `${a.title} подключён` : `Вход в ${a.title} не завершён`, !ok);
  };
  const look = async () => { if (me.busy || logging !== me) return; me.busy = true; const h = await a.ready().catch(() => ({})); me.busy = false; if (h.ok) done(true); else if (Date.now() > me.until) done(false); };
  me.timer = setInterval(look, 2500);
  p.on('exit', async () => { if (logging !== me) return; const h = await a.ready().catch(() => ({})); done(!!h.ok); });
  sendAgent();
}

const asks = new Asks({
  store, agent: () => (tired.size && [...tired.values()].some(t => t < Date.now()) ? choose() : agent), show: id => send({ type: 'ghosts', map: store.map.id, ...asks.view(id) }),
  failed: (a, e) => { tired.set(a, Date.now() + (e.code === 'limit' ? 20 : 2) * 60e3); return choose() === a ? null : agent; },
  change: (id, set) => { store.mark('form:' + id); M.edit(store.map, id, set); touch([id]); },
});

// ---------------------------------------------------------------- открытый блок, время, перерывы
const opened = { id: null, soon: null, ms: 0 };
function prepareSoon(id) { clearTimeout(opened.soon); opened.soon = setTimeout(() => { if (opened.id === id) asks.prepare(id); }, FAKE ? 30 : 2500); }
const helper = new Helper(APP.name), rest = new Rest(() => conf('rest'));
const awake = () => windows.size > 0 && helper.win !== 'min';
const TEXT = { eyes: ['Посмотри вдаль', '20 секунд на что-нибудь за окном'], move: ['Встань и пройдись', 'Минуты хватит: плечи, шея, пара шагов'] };
let restSent = '';
const sendRest = () => { const v = rest.view(awake()), s = JSON.stringify({ ...v, left: v.left > 90 ? Math.ceil(v.left / 60) * 60 : Math.ceil(v.left / 10) * 10 }); if (s !== restSent) { restSent = s; send({ type: 'rest', rest: v }); } };
helper.onSeen = () => rest.seen();
helper.onTick = () => {
  const r = rest.tick(1, helper.idle, awake());
  if (r?.show) { helper.toast(r.kind, ...TEXT[r.kind]); if (conf('rest').sound) send({ type: 'rest-sound' }); }
  if (r?.rested) { store.awards.rests++; store.saveAwards(); awards(); }
  sendRest();
};
const helperNeeded = () => { if (!FAKE && (conf('rest').on || conf('view').counters)) helper.on(); else helper.off(); };
const clock = setInterval(() => {
  const b = opened.id && store.map.blocks[opened.id];
  if (b && awake() && helper.idle < 180) { b.ms = (b.ms || 0) + 5000; if ((opened.ms += 5000) >= 60e3) { opened.ms = 0; store.save(); send({ type: 'time', id: b.id, ms: b.ms }); } }
  if (!agent && !logging && windows.size && Date.now() - checkedAt > 30e3) check();      // агента могли подключить снаружи
}, 5000);

// ---------------------------------------------------------------- действия
const bad = (text, status = 400) => Object.assign(new Error(text), { status });
const ops = {
  add(d) { store.mark('add'); const b = M.add(store.map, d); acted(); touch([b.id]); return { id: b.id }; },
  edit({ id, set }) { store.mark('edit:' + id); M.edit(store.map, id, set || {}); acted(); touch([id]); if (opened.id === id) prepareSoon(id); },
  remove({ id }) { store.mark('remove'); const ids = M.remove(store.map, id); if (ids.includes(opened.id)) opened.id = null; ids.forEach(x => asks.hide(x)); touch(ids); return { n: ids.length }; },
  cut({ from, to }) { store.mark('cut'); const ids = M.cut(store.map, from, to); touch(ids); return { ids }; },
  uncut({ id }) { store.mark('cut'); const ids = M.uncut(store.map, id); touch(ids); return { ids }; },
  link({ a, b }) { store.mark('link'); const l = M.link(store.map, a, b); touch([], [l.id]); return { id: l.id }; },
  unlink({ id }) { store.mark('unlink'); if (M.unlink(store.map, id)) touch([], [id]); },
  undo() { if (!store.back()) return { ok: false }; opened.id = null; sendMap(); awards(); return { ok: true }; },
  open({ id }) { if (id) { M.need(store.map, id); store.map.last = id; store.save(); prepareSoon(id); } opened.id = id || null; },
  ways({ id, hint }) { M.need(store.map, id); asks.ways(id, String(hint || '').trim()); },
  hide({ id }) { asks.hide(id); },
  take({ id, ghost, as }) {
    M.need(store.map, id);
    const g = asks.take(id, ghost); if (!g) throw bad('Этого варианта уже нет', 404);
    store.mark('add'); const b = M.add(store.map, { id: as, parent: id, mark: g.mark || null, text: g.text, cond: g.cond, by: 'agent' }); acted(); touch([b.id]);
    return { id: b.id };
  },
  async form({ id }) {
    const b = M.need(store.map, id), raw = b.more || b.text;
    if (!raw.trim()) throw bad('Сначала напиши пару слов');
    if (agent) return asks.form(id);
    const f = fold(raw, 84); store.mark('form:' + id); M.edit(store.map, id, { text: f.text, more: f.more, cond: '', own: false }); touch([id]);
    return { local: true };
  },
  prompt({ id }) { M.need(store.map, id); return { text: M.promptOf(store.map, id) }; },

  mapnew({ name }) { leave(); store.create(String(name || '').replace(/\s+/g, ' ').trim()); sendMap(); awards(); },
  mapopen({ id }) { leave(); store.open(id); sendMap(); awards(); },
  maprename({ id, name }) { store.rename(id, name); send({ type: 'maps', maps: store.list() }); },
  mapdrop({ id }) { if (id === store.map.id) leave(); store.drop(id); delete store.awards.sums[id]; sendMap(); },
  mapundrop() { const id = store.undrop(); if (!id) throw bad('Вернуть уже нечего', 404); leave(); store.open(id); sendMap(); },
  project({ path: p }) {
    const d = String(p || '').trim().replace(/^"|"$/g, '');
    if (d && !fs.existsSync(path.join(d, '.git'))) throw bad('В этой папке нет git');
    store.map.project = d; store.save(); asks.stock.clear(); send({ type: 'project', project: d });
  },

  settings({ patch }) {
    const a = JSON.stringify(conf('agent')); store.setSettings(patch); send({ type: 'settings', settings: store.settings });
    helperNeeded(); restSent = ''; sendRest();
    if (a !== JSON.stringify(conf('agent'))) check();
  },
  check() { check(); },
  login({ name }) { login(name); },
  async key({ url, key }) { if (!safeUrl(url)) throw bad('Адрес должен начинаться с https'); await keys.set(url, key); await check(); },
  rest({ act }) { if (act === 'pause') rest.paused = true; if (act === 'go') { rest.paused = false; } if (act === 'try') helper.toast('eyes', ...TEXT.eyes); restSent = ''; sendRest(); },
  awards() { return { list: A.board(store.awards.got, totals()), totals: totals() }; },
  folder() { spawn('explorer.exe', [dir], { detached: true, stdio: 'ignore' }).unref(); },
};
function leave() { opened.id = null; asks.reset(); }

// ---------------------------------------------------------------- http
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif', '.ico': 'image/x-icon', '.ogg': 'audio/ogg', '.webmanifest': 'application/manifest+json' };
const CSP = "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";
let port = Number(process.env.AXON_PORT || APP.port);
const mine = req => {
  const ok = [`127.0.0.1:${port}`, `localhost:${port}`];
  if (!ok.includes(req.headers.host)) return false;                                                  // чужое имя, ведущее на этот адрес
  if (req.headers.origin && !ok.some(h => req.headers.origin === `http://${h}`)) return false;       // чужая страница
  const site = req.headers['sec-fetch-site'];
  return !site || site === 'same-origin' || site === 'none';
};
const reply = (res, code, body, type = 'application/json; charset=utf-8', cache = 'no-store') => { res.writeHead(code, { 'Content-Type': type, 'Cache-Control': cache, 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': CSP }); res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body)); };
async function read(req, max) { const parts = []; let n = 0; for await (const c of req) { n += c.length; if (n > max) throw bad('Слишком большой файл', 413); parts.push(c); } return Buffer.concat(parts); }

const server = http.createServer(async (req, res) => {
  try {
    if (!mine(req)) return reply(res, 403, { error: 'чужой запрос' });
    const url = new URL(req.url, `http://127.0.0.1:${port}`);
    if (url.pathname === '/api/ping') return reply(res, 200, { app: APP.id });
    if (req.method === 'POST' && url.pathname.startsWith('/api/')) {
      if (req.headers['x-axon'] !== '1') return reply(res, 403, { error: 'чужой запрос' });
      const op = url.pathname.slice(5);
      if (op === 'pic') return reply(res, 200, { id: store.addPic(await read(req, 24e6)) });
      if (!Object.hasOwn(ops, op)) return reply(res, 404, { error: 'нет такого действия' });
      const raw = (await read(req, 512e3)).toString('utf8');
      return reply(res, 200, (await ops[op](raw ? JSON.parse(raw) : {})) || {});
    }
    if (req.method !== 'GET') return reply(res, 405, { error: 'только чтение' });
    if (url.pathname === '/api/state') { const { notice } = store; store.notice = ''; return reply(res, 200, { app: { name: APP.name }, notice, map: mapView(), maps: store.list(), settings: store.settings, agent: agentView(), rest: rest.view(awake()) }); }
    if (url.pathname === '/api/events') {
      res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-store', Connection: 'keep-alive' });
      res.write('retry: 800\n\n'); windows.add(res);
      req.on('close', () => { windows.delete(res); if (!windows.size) opened.id = null; alone = Date.now(); });
      return;
    }
    if (url.pathname.startsWith('/pic/')) {
      const id = url.pathname.slice(5), f = PIC.test(id) && store.picFile(id);
      return f ? reply(res, 200, fs.readFileSync(f), TYPES[path.extname(f)], 'private, max-age=31536000, immutable') : reply(res, 404, { error: 'нет такой картинки' });
    }
    const file = path.normalize(path.join(web, url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname))), type = TYPES[path.extname(file)];
    if (!file.startsWith(web + path.sep) || !type || !fs.existsSync(file)) return reply(res, 404, { error: 'нет такого файла' });
    reply(res, 200, fs.readFileSync(file), type, type === 'audio/ogg' ? 'max-age=3600' : 'no-store');
  } catch (e) {
    if (!e.status && !e.code) console.error(e);
    if (!res.headersSent) reply(res, e.status || (e.code ? 409 : 500), { error: e.message }); else res.end();
  }
});

// окон нет и агент ничего не пишет — сервер закрывается сам
let alone = Date.now();
const watch = setInterval(() => { if (windows.size || asks.busy || logging) alone = Date.now(); else if (Date.now() - alone > ALONE) quit(); }, 1000);
const beat = setInterval(() => { for (const w of windows) w.write(': \n\n'); }, 20e3);
let quitting = false;
function quit() {
  if (quitting) return; quitting = true;
  for (const t of [watch, beat, clock]) clearInterval(t);
  try { store.flush(); store.saveAwards(); } catch (e) { console.error(e); }
  helper.off(); if (logging) killTree(logging.p);
  for (const a of Object.values(ALL)) a.close?.();
  try { fs.rmSync(infoFile, { force: true }); } catch { /* не страшно */ }
  setTimeout(() => { for (const a of Object.values(ALL)) a.kill?.(); process.exit(0); }, FAKE ? 50 : 1200);
}
for (const s of ['SIGINT', 'SIGTERM', 'SIGBREAK']) process.on(s, quit);

const lastPort = port + (process.env.AXON_PORT ? 0 : 12);
server.on('error', e => { if (e.code === 'EADDRINUSE' && port < lastPort) { port++; server.listen(port, '127.0.0.1'); } else { console.error(e.message); process.exit(1); } });
server.on('listening', () => { fs.writeFileSync(infoFile, JSON.stringify({ port, pid: process.pid })); console.log(`${APP.name}: http://127.0.0.1:${port}`); helperNeeded(); check(); });
server.listen(port, '127.0.0.1');
