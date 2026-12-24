// Любая программа, которая читает просьбу из ввода и печатает ответ: gemini, ollama run, llm, свой скрипт.
import { fail, guard, killTree, onPath } from './base.mjs';
import fs from 'node:fs';
import { spawn } from 'node:child_process';
import { StringDecoder } from 'node:string_decoder';

/** Первое слово команды, с учётом кавычек. */
export const program = cmd => { const m = /^\s*(?:"([^"]+)"|(\S+))/.exec(cmd || ''); return m ? m[1] || m[2] : ''; };

export class Cli {
  name = 'cli'; title = 'Своя команда'; pics = false; canLogin = false;
  constructor(cwd, command) { this.cwd = cwd; this.command = command; this.live = new Set(); }
  async ready() {
    const exe = program(this.command());
    if (!exe) return { ok: false, found: false, why: 'команда не задана' };
    const there = fs.existsSync(exe) || onPath(process.platform === 'win32' && !/\.\w+$/.test(exe) ? ['.exe', '.cmd', '.bat'].map(x => exe + x) : [exe]);
    return { ok: !!there, found: !!there, why: there ? '' : `не нашлась программа ${exe}` };
  }
  run({ system, prompt, onText, signal }) {
    return new Promise((res, rej) => {
      const p = spawn(this.command(), { shell: true, windowsHide: true, cwd: this.cwd, stdio: ['pipe', 'pipe', 'pipe'] });
      this.live.add(p);
      let text = '', err = ''; const dec = new StringDecoder('utf8');
      const g = guard({ signal, onStop: e => { this.live.delete(p); if (e) killTree(p); e ? rej(e) : res(text); } });
      p.stdout.on('data', d => { const s = dec.write(d); text += s; g.tick(); onText?.(s); });
      p.stderr.on('data', d => { err = (err + d).slice(-300); g.tick(); });
      p.on('error', () => g.stop(fail('down', 'Команда не запустилась')));
      p.on('close', c => g.stop(c === 0 || text.trim() ? undefined : fail('fail', `Команда остановилась: ${err.trim().split('\n').pop() || 'код ' + c}`)));
      p.stdin.on('error', () => {});
      p.stdin.end(`${system}\n\n${prompt}\n`);
    });
  }
  close() { this.kill(); }
  kill() { for (const p of this.live) killTree(p); }
}
