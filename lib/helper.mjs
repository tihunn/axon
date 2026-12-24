// Помощник Windows: простой мыши и клавиш, свёрнуто ли окно карты, тихое напоминание в углу экрана.
import path from 'node:path';
import readline from 'node:readline';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const file = path.join(path.dirname(fileURLToPath(import.meta.url)), 'helper.ps1');
export class Helper {
  constructor(title) { this.title = title; this.proc = null; this.idle = 0; this.win = 'none'; this.tries = 0; this.onTick = () => {}; this.onSeen = () => {}; }
  get alive() { return !!this.proc; }
  start() {
    if (this.proc || process.platform !== 'win32') return;
    const p = this.proc = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', file, '-Title', this.title], { windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] });
    p.stdin.on('error', () => {});
    readline.createInterface({ input: p.stdout }).on('line', l => {
      const m = /^tick (\d+) (\w+)/.exec(l);
      if (m) { this.idle = Number(m[1]); this.win = m[2]; this.tries = 0; this.onTick(); } else if (l.startsWith('seen')) this.onSeen();
    });
    const down = () => { if (this.proc !== p) return; this.proc = null; if (++this.tries < 4) setTimeout(() => { if (this.want) this.start(); }, 3000 * this.tries).unref(); };
    p.on('exit', down); p.on('error', down);
  }
  on() { this.want = true; this.start(); }
  off() { this.want = false; const p = this.proc; this.proc = null; p?.stdin.end(); setTimeout(() => { if (p && p.exitCode === null) p.kill(); }, 1500).unref(); }
  toast(kind, title, text) { this.proc?.stdin.write(['toast', kind, title, text].map(s => s.replace(/[\t\r\n]+/g, ' ')).join('\t') + '\n'); }
}
