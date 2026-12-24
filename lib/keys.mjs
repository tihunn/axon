// Ключи доступа. На диске лежат только зашифрованными: открыть их может лишь тот же пользователь Windows на этом компьютере.
import fs from 'node:fs';
import { spawn } from 'node:child_process';
import { writeSafe } from './store.mjs';

const SCRIPT = way => `$ErrorActionPreference='Stop';Add-Type -AssemblyName System.Security;$b=[Convert]::FromBase64String([Console]::In.ReadToEnd().Trim());[Console]::Out.Write([Convert]::ToBase64String([Security.Cryptography.ProtectedData]::${way}($b,$null,'CurrentUser')))`;
// ключ идёт через ввод программы, а не в командной строке: её видно в списке задач
const dpapi = (way, buf) => new Promise((res, rej) => {
  const p = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', SCRIPT(way)], { windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] });
  let out = ''; p.stdout.on('data', d => { out += d; });
  p.on('error', rej); p.on('close', c => (c === 0 && out ? res(Buffer.from(out, 'base64')) : rej(new Error('Windows не смогла зашифровать ключ'))));
  p.stdin.end(buf.toString('base64'));
});

export class Keys {
  constructor(file) { this.file = file; this.open = new Map(); try { this.box = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { this.box = {}; } }
  has(url) { return !!this.box[url]; }
  get(url) { return this.open.get(url) || ''; }
  async load(url) { if (this.box[url] && !this.open.has(url)) try { this.open.set(url, (await dpapi('Unprotect', Buffer.from(this.box[url], 'base64'))).toString('utf8')); } catch { /* ключ с другого компьютера: попросим заново */ } return this.get(url); }
  async set(url, key) {
    key = String(key || '').trim();
    if (key) { this.box[url] = (await dpapi('Protect', Buffer.from(key, 'utf8'))).toString('base64'); this.open.set(url, key); } else { delete this.box[url]; this.open.delete(url); }
    writeSafe(this.file, JSON.stringify(this.box));
  }
}
