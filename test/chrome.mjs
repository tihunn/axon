// Управляет отдельным Chrome без окна: временный профиль, свой сервер, ненастоящий агент, временная карта.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
export const sleep = ms => new Promise(r => setTimeout(r, ms));
const EXE = ['C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', 'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe'].find(f => fs.existsSync(f));

/** Порт просим у системы: случайный может оказаться занятым или из тех, куда браузеры не ходят. */
const BLOCKED = new Set([6000, 6566, 6665, 6666, 6667, 6668, 6669, 6679, 6697, 10080]);
export const freePort = () => new Promise((res, rej) => { const s = net.createServer(); s.on('error', rej); s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => (BLOCKED.has(port) ? freePort().then(res, rej) : res(port))); }); });

export async function server({ port, data, ms = 5, env = {} }) {
  const p = spawn(process.execPath, [path.join(here, '..', 'server.mjs')], { env: { ...process.env, AXON_DATA: data, AXON_PORT: String(port), AXON_ALONE: '20000', AXON_FAKE: path.join(here, 'fake.mjs'), AXON_FAKE_MS: String(ms), ...env }, stdio: ['ignore', 'ignore', 'pipe'] });
  let said = '', code = null; p.stderr.on('data', d => { said += d; }); p.on('exit', (c, sig) => { code = sig || String(c); });
  for (const t = Date.now(); ;) {
    try { if ((await fetch(`http://127.0.0.1:${port}/api/ping`)).ok) break; } catch { /* ещё не поднялся */ }
    if (code !== null || Date.now() - t > 15000) throw new Error(`сервер не поднялся на ${port}: выход ${code}, за ${Date.now() - t} мс. ${said}`);
    await sleep(50);
  }
  return { said: () => said, stop: () => new Promise(r => { if (code !== null) return r(); p.on('exit', r); p.kill(); }) };
}

/** profile — своя папка профиля: в ней остаются собранные шейдеры, как у обычного Chrome. */
export async function browser({ w = 1600, h = 900, profile = '' } = {}) {
  const dir = profile || fs.mkdtempSync(path.join(os.tmpdir(), 'axon-ui-')); if (profile) { fs.mkdirSync(dir, { recursive: true }); fs.rmSync(path.join(dir, 'DevToolsActivePort'), { force: true }); }
  const p = spawn(EXE, ['--headless=new', `--user-data-dir=${dir}`, '--remote-debugging-port=0', '--no-first-run', '--disable-extensions', '--disable-sync', '--mute-audio', '--ignore-gpu-blocklist', `--window-size=${w},${h}`, 'about:blank'], { stdio: 'ignore' });
  let port;
  for (let i = 0; i < 200 && !port; i++) { await sleep(50); try { port = fs.readFileSync(path.join(dir, 'DevToolsActivePort'), 'utf8').split('\n')[0]; } catch { /* ещё не готов */ } }
  const tab = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find(x => x.type === 'page');
  const ws = new WebSocket(tab.webSocketDebuggerUrl); await new Promise(r => { ws.onopen = r; });
  let id = 0; const wait = new Map(), errors = [], me = { events: [], traceDone: false };
  ws.onmessage = e => {
    const m = JSON.parse(e.data);
    if (m.id) { const q = wait.get(m.id); wait.delete(m.id); return m.error ? q.rej(new Error(m.error.message)) : q.res(m.result); }
    if (m.method === 'Tracing.dataCollected') me.events.push(...m.params.value); if (m.method === 'Tracing.tracingComplete') me.traceDone = true;
    if (me.net && m.method.startsWith('Network.')) me.net(m);
    if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
    if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errors.push(m.params.args.map(a => a.value || a.description).join(' '));
  };
  const cmd = (method, params = {}) => new Promise((res, rej) => { wait.set(++id, { res, rej }); ws.send(JSON.stringify({ id, method, params })); });
  await cmd('Runtime.enable'); await cmd('Page.enable');
  await cmd('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: false });
  const js = async expression => { const r = await cmd('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result.value; };
  const until = async (expr, ms = 5000) => { const t = Date.now(); for (;;) { if (await js(expr).catch(() => false)) return Date.now() - t; if (Date.now() - t > ms) throw new Error('не дождался: ' + expr); await sleep(25); } };
  const at = async (sel, ms = 2500) => { const t0 = Date.now(); for (;;) { const q = await spot(sel); if (q) return q; if (Date.now() - t0 > ms) throw new Error('нет ' + sel); await sleep(40); } };
  const spot = sel => js(`(()=>{const e=${/^(\(|document\.)/.test(sel) ? sel : `document.querySelector(${JSON.stringify(sel)})`};if(!e)return null;const r=e.getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2}})()`);
  const mouse = (type, x, y, button = 'left', drag = false) => cmd('Input.dispatchMouseEvent', { type, x, y, button, buttons: type === 'mousePressed' || drag ? (button === 'right' ? 2 : 1) : 0, clickCount: 1 });
  const click = async (sel, button = 'left', hold = 0) => { const q = typeof sel === 'string' ? await at(sel) : sel; await mouse('mouseMoved', q.x, q.y, 'none'); await mouse('mousePressed', q.x, q.y, button); if (hold) await sleep(hold); await mouse('mouseReleased', q.x, q.y, button); return q; };
  const CODE = { Enter: 13, Escape: 27, ArrowLeft: 37, ArrowUp: 38, ArrowRight: 39, ArrowDown: 40, Delete: 46, Tab: 9 };
  const key = async (k, { ctrl = false, code } = {}) => { const one = k.length === 1 && !ctrl, base = { key: k, code: code || (k.length === 1 ? (/\d/.test(k) ? 'Digit' + k : k === ' ' ? 'Space' : 'Key' + k.toUpperCase()) : k), modifiers: ctrl ? 2 : 0, windowsVirtualKeyCode: CODE[k] || k.toUpperCase().charCodeAt(0) }; await cmd('Input.dispatchKeyEvent', { type: one || k === 'Enter' ? 'keyDown' : 'rawKeyDown', ...base, text: k === 'Enter' ? '\r' : one ? k : undefined }); await cmd('Input.dispatchKeyEvent', { type: 'keyUp', ...base }); };
  const shot = async f => fs.writeFileSync(f, Buffer.from((await cmd('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
  const close = async () => { await Promise.race([cmd('Browser.close').catch(() => {}), sleep(400)]); await new Promise(r => { if (p.exitCode !== null) r(); else { p.on('exit', r); setTimeout(r, 2500); } }); if (!profile) try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 8, retryDelay: 100 }); } catch { /* профиль ещё занят, система уберёт */ } };
  const until2 = async (f, ms = 5000) => { const t = Date.now(); while (!f()) { if (Date.now() - t > ms) throw new Error('не дождался'); await sleep(25); } };
  return Object.assign(me, { cmd, js, until, until2, at, mouse, click, key, type: text => cmd('Input.insertText', { text }), go: url => cmd('Page.navigate', { url }), shot, close, errors });
}
