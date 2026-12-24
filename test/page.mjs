// Общее для проверок окна: свой сервер, свой Chrome, временная папка с картой.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { browser, server, sleep } from './chrome.mjs';

/** Профиль Chrome между запусками остаётся: в нём собранные шейдеры, без них каждая проверка ждёт лишние секунды. */
export const profile = name => path.join(path.dirname(fileURLToPath(import.meta.url)), '.chrome', name);

export { sleep };
export async function page({ w = 1600, h = 900, ms = 5, env = {}, seed, profile, calm = false } = {}) {
  const port = 5600 + Math.floor(Math.random() * 3000), data = fs.mkdtempSync(path.join(os.tmpdir(), 'axon-data-')), url = `http://127.0.0.1:${port}/`;
  if (seed) { fs.mkdirSync(path.join(data, 'maps'), { recursive: true }); fs.writeFileSync(path.join(data, 'maps', seed.id + '.json'), JSON.stringify(seed)); }
  let [s, b] = await Promise.all([server({ port, data, ms, env }), browser({ w, h, profile })]);
  if (calm) await b.cmd('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  const open = async () => { await b.go(url); await b.until("document.body.classList.contains('ready')", 10000); await sleep(150); };
  await open();
  const still = async (max = 6000) => { const t = Date.now(); let ok = 0; while (Date.now() - t < max) { ok = (await b.js('axon.Scene.moving()')) ? 0 : ok + 1; if (ok > 2) return; await sleep(50); } };
  return { b, url, data, port, open, still, sleep,
    post: async (op, body = {}) => (await fetch(`${url}api/${op}`, { method: 'POST', headers: { 'x-axon': '1' }, body: JSON.stringify(body) })).json(),
    state: async () => (await fetch(url + 'api/state')).json(),
    restart: async opts => { await s.stop(); s = await server({ port, data, ms, env, ...opts }); },
    node: t => `([...document.querySelectorAll('.node:not(.gone)')].find(x=>x.querySelector('.t0, .mirror')?.textContent.includes(${JSON.stringify(t)})))`,
    port_: m => `document.querySelector('.port[data-mark="${m}"]')`,
    end: async () => { await b.close(); await s.stop(); fs.rmSync(data, { recursive: true, force: true, maxRetries: 5 }); } };
}
/** Остановить часы страницы и двигать их руками: любой кадр анимации можно снять точно. */
export async function freeze(b) {
  await b.js(`(()=>{ const now = performance.now.bind(performance), raf = requestAnimationFrame.bind(window); let t = now(), q = []; const st = window.setTimeout.bind(window); let ts = [];
    performance.now = () => t; window.requestAnimationFrame = f => { q.push(f); return q.length; }; window.cancelAnimationFrame = () => {};
    window.setTimeout = (f, ms = 0, ...a) => { const x = { f, at: t + ms, a }; ts.push(x); return x; }; const ct = window.clearTimeout.bind(window); window.clearTimeout = x => { if (x && typeof x === 'object') ts = ts.filter(y => y !== x); else ct(x); };
    window.step = (ms, d = 1000 / 60) => { for (let left = ms; left > 0; left -= d) { t += Math.min(d, left); const due = ts.filter(x => x.at <= t); ts = ts.filter(x => x.at > t); due.forEach(x => x.f(...x.a)); const now_ = q; q = []; now_.forEach(f => f(t)); } }; st(() => {}, 0); })()`);
  return (ms, d) => b.js(`step(${ms}${d ? ',' + d : ''})`);
}
