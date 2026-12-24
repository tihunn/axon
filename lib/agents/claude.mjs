// Claude по подписке: `claude -p`, отдельный запуск на каждую просьбу, текст тоже приходит по кускам.
import fs from 'node:fs';
import readline from 'node:readline';
import { fail, findClaude, guard, killTree, run, start } from './base.mjs';

export class Claude {
  name = 'claude'; title = 'Claude'; pics = true; canLogin = true;
  constructor(cwd) { this.cwd = cwd; this.live = new Set(); this.limits = null; this.onLimits = () => {}; }

  /** Сколько подписки потрачено, Claude говорит сам после каждого ответа. Вид — как у Codex. */
  spent(info) {
    const one = k => { const w = info?.unifiedWindows?.[k]; return Number.isFinite(w?.utilization) ? { usedPercent: Math.round(w.utilization * 100), resetsAt: w.resetsAt } : null; };
    const primary = one('five_hour'), secondary = one('seven_day'); if (primary || secondary) { this.limits = { primary, secondary }; this.onLimits(); }
  }

  async ready() {
    this.exe = findClaude();
    if (!this.exe) return { ok: false, found: false, why: 'не установлен' };
    const r = await run(this.exe, ['auth', 'status']);
    let j = {}; try { j = JSON.parse(r.out); } catch { /* старая версия */ }
    return { ok: j.loggedIn === true, found: true, slow: r.slow, why: j.loggedIn ? '' : r.slow ? 'долго не отвечает' : 'нужен вход' };
  }
  loginCommand() { return this.exe && [this.exe, 'auth', 'login']; }

  run({ system, prompt, effort, model, images = [], onText, signal }) {
    if (!fs.existsSync(this.exe || '')) this.exe = findClaude();       // приложение обновилось, и папка сменилась
    if (!this.exe) return Promise.reject(fail('down', 'Claude не найден'));
    return new Promise((res, rej) => {
      const p = start(this.exe, ['-p', '--output-format', 'stream-json', '--verbose', '--include-partial-messages', '--tools', '', '--safe-mode', '--strict-mcp-config',
        '--no-session-persistence', '--system-prompt', system, '--model', model, '--effort', effort, ...(images.length ? ['--input-format', 'stream-json'] : [])], { cwd: this.cwd });
      this.live.add(p);
      let text = '', err = '';
      const g = guard({ signal, onStop: e => { this.live.delete(p); if (e) killTree(p); e ? rej(e) : res(text); } });
      p.on('error', () => g.stop(fail('down', 'Claude не запустился')));
      p.stderr.on('data', d => { err = (err + d).slice(-400); });
      p.on('close', c => g.stop(fail('fail', c ? `Claude остановился: ${err.trim().split('\n').pop() || 'код ' + c}` : 'Claude не дописал ответ')));
      readline.createInterface({ input: p.stdout }).on('line', l => {
        let m; try { m = JSON.parse(l); } catch { return; }
        if (m.type === 'stream_event' && m.event?.delta?.type === 'text_delta') { text += m.event.delta.text; g.tick(); onText?.(m.event.delta.text); }
        else if (m.type === 'rate_limit_event') this.spent(m.rate_limit_info);
        else if (m.type === 'result') {
          if (!m.is_error) { if (!text && m.result) { text = m.result; onText?.(text); } return g.stop(); }
          const why = String(m.result || '');
          g.stop(/log ?in|auth/i.test(why) ? fail('auth', 'Claude просит войти заново') : /limit/i.test(why) ? fail('limit', 'Лимит подписки Claude на сейчас закончился') : fail('fail', why.slice(0, 160) || 'Claude ответил ошибкой'));
        }
      });
      p.stdin.on('error', () => {});
      p.stdin.end(images.length ? JSON.stringify({ type: 'user', message: { role: 'user', content: [{ type: 'text', text: prompt }, ...images.map(i => ({ type: 'image', source: { type: 'base64', media_type: i.type, data: fs.readFileSync(i.file, 'base64') } }))] } }) + '\n' : prompt);
    });
  }
  close() { this.kill(); }
  kill() { for (const p of this.live) killTree(p); }
}
