// Codex по подписке: `codex app-server` живёт рядом и отдаёт текст по кускам.
// Инструменты выключены: агент только пишет текст, файлы и команды ему недоступны.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import { fail, findCodex, guard, killTree, run, start } from './base.mjs';

export class Codex {
  name = 'codex'; title = 'Codex'; pics = true; canLogin = true;
  constructor(cwd) { this.cwd = cwd; this.link = null; this.turns = new Map(); this.limits = null; this.onLimits = () => {}; }

  async ready() {
    this.exe = findCodex();
    if (!this.exe) return { ok: false, found: false, why: 'не установлен' };
    const r = await run(this.exe, ['login', 'status']);
    return { ok: r.ok && /logged in/i.test(r.out), found: true, slow: r.slow, why: r.slow ? 'долго не отвечает' : r.ok ? '' : 'нужен вход' };
  }
  loginCommand() { return this.exe && [this.exe, 'login']; }

  // чужие серверы инструментов карте не нужны: не запускаем их
  #args(plain) {
    if (plain) return [];
    let names = [];
    try { names = [...fs.readFileSync(path.join(process.env.CODEX_HOME || path.join(os.homedir(), '.codex'), 'config.toml'), 'utf8').matchAll(/^\[mcp_servers\.([\w-]+)\]/gm)].map(m => m[1]); } catch { /* без настроек */ }
    return [...names.flatMap(n => ['-c', `mcp_servers.${n}.enabled=false`]),
      ...['shell_tool', 'apps', 'plugins', 'hooks', 'browser_use', 'browser_use_external', 'computer_use', 'image_generation', 'multi_agent'].flatMap(f => ['--disable', f])];
  }
  async #start(plain = false) {
    const p = start(this.exe, ['app-server', ...this.#args(plain)], { cwd: this.cwd });
    const link = { p, id: 0, wait: new Map(), dead: false };
    p.stderr.resume(); p.stdin.on('error', () => {});
    const down = () => {
      if (link.dead) return;
      link.dead = true;
      for (const w of link.wait.values()) w.rej(fail('down', 'Codex закрылся'));
      for (const [k, t] of this.turns) if (t.link === link) { this.turns.delete(k); t.stop(fail('down', 'Codex закрылся')); }
      if (this.link === link) this.link = null;
    };
    p.on('exit', down); p.on('error', down);
    link.call = (method, params) => new Promise((res, rej) => {
      if (link.dead) return rej(fail('down', 'Codex закрылся'));
      const id = ++link.id; link.wait.set(id, { res, rej });
      p.stdin.write(JSON.stringify({ id, method, params }) + '\n');
    });
    readline.createInterface({ input: p.stdout }).on('line', l => this.#line(link, l));
    try {
      await Promise.race([link.call('initialize', { clientInfo: { name: 'axon', title: 'Axon', version: '2.0.0' } }), new Promise((_, rej) => setTimeout(() => rej(fail('slow', 'Codex не отвечает')), 20000).unref())]);
    } catch (e) { killTree(p); if (!plain) return this.#start(true); throw e; }     // старая версия могла не знать флагов
    p.stdin.write(JSON.stringify({ method: 'initialized' }) + '\n');
    return link;
  }
  #line(link, l) {
    let m; try { m = JSON.parse(l); } catch { return; }
    if (m.id !== undefined && !m.method) { const w = link.wait.get(m.id); link.wait.delete(m.id); if (w) m.error ? w.rej(fail('rpc', m.error.message || 'ошибка Codex')) : w.res(m.result); return; }
    if (m.id !== undefined) { link.p.stdin.write(JSON.stringify({ id: m.id, error: { code: -32601, message: 'not supported' } }) + '\n'); return; }
    const t = this.turns.get(m.params?.threadId);
    if (m.method === 'item/agentMessage/delta') t?.delta(m.params.delta);
    else if (m.method === 'turn/completed') t?.done(m.params.turn);
    else if (m.method === 'account/rateLimits/updated') { this.limits = m.params.rateLimits; this.onLimits(); }
  }
  async #open() {
    clearTimeout(this.rest);
    this.link ||= this.#start().catch(e => { this.link = null; throw e; });
    return this.link = await this.link;
  }
  #idle() { clearTimeout(this.rest); this.rest = setTimeout(() => { if (!this.turns.size) this.close(); }, 5 * 60e3); this.rest.unref(); }   // без дела пять минут — освобождаем память

  /** Запустить заранее: первый ответ тогда приходит на пару секунд раньше. Заодно узнаём остаток подписки. */
  async warm() {
    try { const link = await this.#open(); this.#idle(); const r = await link.call('account/rateLimits/read'); if (r?.rateLimits) { this.limits = r.rateLimits; this.onLimits(); } } catch { /* запустится при первой просьбе */ }
  }
  async run({ system, prompt, effort, images = [], onText, signal }) {
    const link = await this.#open();
    const { thread } = await link.call('thread/start', { ephemeral: true, sandbox: 'read-only', approvalPolicy: 'never', baseInstructions: system, cwd: this.cwd });
    try {
      return await new Promise((res, rej) => {
        let text = '', turnId, done = false;
        const g = guard({ signal, onStop: e => { this.turns.delete(thread.id); if (e && turnId && !done) link.call('turn/interrupt', { threadId: thread.id, turnId }).catch(() => {}); e ? rej(e) : res(text); } });
        this.turns.set(thread.id, {
          link, stop: g.stop,
          delta: d => { text += d; g.tick(); onText?.(d); },
          done: turn => {
            done = true;
            if (turn.status === 'completed') return g.stop();
            g.stop(/usageLimit|rate.?limit/i.test(JSON.stringify(turn.error || {})) ? fail('limit', 'Лимит подписки Codex на сейчас закончился') : fail('fail', turn.error?.message || 'Codex не дописал ответ'));
          },
        });
        link.call('turn/start', { threadId: thread.id, effort, input: [{ type: 'text', text: prompt }, ...images.map(i => ({ type: 'localImage', path: i.file }))] }).then(r => { turnId = r?.turn?.id; }, g.stop);
      });
    } finally { this.#idle(); }
  }
  close() { const l = this.link; this.link = null; if (l?.p) { l.p.stdin.end(); setTimeout(() => killTree(l.p), 800).unref(); } }
  kill() { if (this.link?.p) killTree(this.link.p); }
}
