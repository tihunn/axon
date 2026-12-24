// Общее для всех агентов: запуск программ, поиск их на компьютере, понятные ошибки.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, execFile } from 'node:child_process';

export const SILENCE = 60e3;                                           // столько ждём следующий кусок текста
export const fail = (code, text) => Object.assign(new Error(text), { code });
const WIN = process.platform === 'win32';

export function killTree(p) {
  if (!p || p.exitCode !== null) return;
  if (WIN) execFile('taskkill', ['/PID', String(p.pid), '/T', '/F'], { windowsHide: true }, () => {});
  else p.kill();
}

// сервер могли запустить из сеанса другого агента: его служебные переменные дочернему запуску мешают
export const cleanEnv = () => Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(CLAUDECODE|CLAUDE_CODE_|CLAUDE_AGENT_|ANTHROPIC_|CODEX_SANDBOX)/.test(k)));

/** Запустить программу. Файлы .cmd Windows умеет открывать только через свою оболочку. */
export function start(exe, args, opts = {}) {
  const o = { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'], env: cleanEnv(), ...opts };
  if (WIN && /\.(cmd|bat)$/i.test(exe)) {
    const q = s => (/^[\w./:=\\-]+$/.test(s) ? s : `"${s.replace(/"/g, '\\"')}"`);
    return spawn(process.env.ComSpec || 'cmd.exe', [`/d /s /c "${[exe, ...args].map(q).join(' ')}"`], { ...o, windowsVerbatimArguments: true });
  }
  return spawn(exe, args, o);
}
export const run = (exe, args, ms = 15000) => new Promise(res => {
  let out = '', over = false; const p = start(exe, args);
  const end = ok => { if (over) return; over = true; clearTimeout(t); res({ ok, out, slow: false }); };
  const t = setTimeout(() => { if (over) return; over = true; killTree(p); res({ ok: false, out, slow: true }); }, ms);
  p.stdout.on('data', d => { out += d; }); p.stderr.on('data', d => { out += d; });
  p.stdin.on('error', () => {}); p.stdin.end();
  p.on('error', () => end(false)); p.on('close', c => end(c === 0));
});

const isFile = f => { try { return fs.statSync(f).isFile(); } catch { return false; } };
const list = d => { try { return fs.readdirSync(d, { withFileTypes: true }); } catch { return []; } };
export function onPath(names) {
  for (const d of (process.env.PATH || '').split(path.delimiter)) for (const n of names) { const f = d && path.join(d.replace(/"/g, ''), n); if (f && isFile(f)) return f; }
  return null;
}
/** Самый свежий файл с таким именем не глубже depth папок. */
function newest(dir, name, depth) {
  const found = [];
  const look = (d, left) => { for (const e of list(d)) { const f = path.join(d, e.name); if (e.isFile() && e.name === name) found.push({ f, t: fs.statSync(f).mtimeMs }); else if (e.isDirectory() && left > 0) look(f, left - 1); } };
  look(dir, depth);
  return found.sort((a, b) => b.t - a.t)[0]?.f || null;
}
const home = os.homedir(), local = process.env.LOCALAPPDATA || '', roam = process.env.APPDATA || '';
const first = tries => { for (const t of tries) { const f = t(); if (f && isFile(f)) return f; } return null; };
/** Программа из магазина Windows видит свою копию AppData. То, что поставлено из неё, снаружи лежит здесь. */
const insideApps = rel => { for (const e of list(path.join(local, 'Packages'))) { const f = path.join(local, 'Packages', e.name, 'LocalCache', 'Roaming', rel); if (isFile(f)) return f; } return null; };

export const findCodex = () => first([
  () => onPath(WIN ? ['codex.exe', 'codex.cmd'] : ['codex']),
  () => roam && path.join(roam, 'npm', 'codex.cmd'),
  () => local && newest(path.join(local, 'OpenAI', 'Codex', 'bin'), 'codex.exe', 2),
  () => local && insideApps(path.join('npm', 'codex.cmd')),
  () => path.join(home, '.local', 'bin', WIN ? 'codex.exe' : 'codex'),
]);
export const findClaude = () => first([
  () => onPath(WIN ? ['claude.exe', 'claude.cmd'] : ['claude']),
  () => path.join(home, '.local', 'bin', WIN ? 'claude.exe' : 'claude'),
  () => roam && path.join(roam, 'npm', 'claude.cmd'),
  // копия внутри приложения Claude: папка меняется с каждым обновлением, берём самую свежую
  () => { for (const base of [path.join(local, 'Claude-Data'), path.join(roam, 'Claude')]) { const f = newest(path.join(base, 'claude-code'), 'claude.exe', 2) || list(base).filter(e => e.name.startsWith('claude_')).map(e => newest(path.join(base, e.name, 'claude-code'), 'claude.exe', 2)).find(Boolean); if (f) return f; } return null; },
  () => local && insideApps(path.join('npm', 'claude.cmd')),
]);

/** Общий счётчик тишины и остановки: каждому агенту нужен один и тот же. */
export function guard({ signal, onStop }) {
  let timer, over = false;
  const g = {
    get over() { return over; },
    tick() { clearTimeout(timer); timer = setTimeout(() => g.stop(fail('slow', 'Агент молчит минуту')), SILENCE); },
    stop(e) { if (over) return; over = true; clearTimeout(timer); signal?.removeEventListener('abort', abort); onStop(e); },
  };
  const abort = () => g.stop(fail('stop', 'остановлено'));
  if (signal?.aborted) queueMicrotask(abort); else signal?.addEventListener('abort', abort);
  g.tick();
  return g;
}
