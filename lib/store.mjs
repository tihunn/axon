// Данные человека. Лежат в отдельной папке, не рядом с кодом: карты, картинки, настройки, ачивки, копии.
// Запись всегда через временный файл, перед записью раз в десять минут — копия, удалённое уходит в корзину.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { newMap, valid, upgrade } from './model.mjs';

const pad = n => String(n).padStart(2, '0');
export const dayOf = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const stamp = (d = new Date()) => `${dayOf(d)}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;

/** Где хранить, если человек не сказал иначе: «Документы», чтобы папку было легко найти и скопировать. */
export const defaultDir = () => process.env.AXON_DATA || path.join(os.homedir(), 'Documents', 'Axon');

export const DEFAULTS = {
  view: { braid: true, tint: 'auto', regions: true, chain: 'auto', names: false, counters: false, related: false, asPrompt: false, side: 'right' },
  bubble: { kind: 'mix' },
  award: { center: true, corner: true },
  sound: { on: true, volume: 60 },
  rest: { on: true, eyes: 20, move: 40, clock: true, sound: false },
  agent: { use: 'auto', prepare: true, effort: 'low', reserve: 50, claudeModel: 'claude-opus-5-6', apiUrl: '', apiKind: 'openai', apiModel: '', command: '' },
  guide: { on: true, done: [] },
  pick: {},
};
const merge = (base, extra) => {
  const out = structuredClone(base);
  for (const g of Object.keys(out)) {
    if (g === 'pick') { for (const [k, v] of Object.entries(extra?.pick || {})) if (Number.isInteger(v)) out.pick[k] = v; continue; }
    for (const k of Object.keys(out[g])) {
      const v = extra?.[g]?.[k];
      if (typeof v === typeof out[g][k] && Array.isArray(v) === Array.isArray(out[g][k])) out[g][k] = v;
    }
  }
  return out;
};

export function writeSafe(file, text) {
  const tmp = file + '.tmp', fd = fs.openSync(tmp, 'w');
  try { fs.writeFileSync(fd, text); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
  for (let i = 0; ; i++) {
    try { fs.renameSync(tmp, file); return; } catch (e) {
      if (i >= 8) throw e;                                            // антивирус держит файл пару миллисекунд
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 25);
    }
  }
}
const readJson = f => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } };

export const PIC = /^[0-9a-f]{16}\.(png|jpg|webp|gif)$/;
/** Тип картинки по первым байтам: имени файла не верим. */
export function picType(b) {
  if (b.length > 8 && b.readUInt32BE(0) === 0x89504e47) return 'png';
  if (b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpg';
  if (b.length > 12 && b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') return 'webp';
  if (b.length > 6 && /^GIF8[79]a/.test(b.toString('latin1', 0, 6))) return 'gif';
  return null;
}

export class Store {
  constructor(dir = defaultDir()) {
    this.dir = dir; this.notice = '';
    for (const d of ['maps', 'images', 'backup', 'trash']) fs.mkdirSync(path.join(dir, d), { recursive: true });
    this.settings = merge(DEFAULTS, readJson(this.at('settings.json')));
    const a = readJson(this.at('awards.json'));
    this.awards = { got: a?.got && typeof a.got === 'object' ? a.got : {}, days: Array.isArray(a?.days) ? a.days : [], rests: a?.rests || 0, sums: a?.sums || {}, brought: a?.brought || {} };
    this.maps = new Map();
    for (const f of fs.readdirSync(this.at('maps'))) if (/^[\w-]+\.json$/.test(f)) { const m = this.#read(f.slice(0, -5)); if (m) this.maps.set(m.id, this.#card(m)); }
    this.timer = null; this.lastBackup = new Map(); this.undo = [];
    const want = readJson(this.at('current.json'))?.id;
    const first = this.maps.has(want) ? want : [...this.maps.values()].sort((x, y) => y.seen - x.seen)[0]?.id;
    if (first) this.map = this.#read(first); else this.create('Моя карта');
    this.saved = Object.keys(this.map.blocks).length;
  }
  at(...p) { return path.join(this.dir, ...p); }
  #card(m) { return { id: m.id, name: m.name, born: m.born, seen: m.seen || m.born, count: Object.values(m.blocks).filter(b => !b.gone).length }; }

  #read(id) {
    const file = this.at('maps', id + '.json'), m = upgrade(readJson(file));
    if (valid(m)) return m;
    if (!fs.existsSync(file)) return null;
    const copies = fs.readdirSync(this.at('backup')).filter(f => f.startsWith(id + '~')).sort().reverse();
    fs.renameSync(file, this.at('trash', `${id}-broken-${stamp()}.json`));
    for (const f of copies) {
      const c = upgrade(readJson(this.at('backup', f)));
      if (valid(c)) { this.notice = `Карта «${c.name}» не прочиталась. Открыта последняя копия, испорченный файл лежит в папке trash.`; writeSafe(file, JSON.stringify(c)); return c; }
    }
    this.notice = 'Одна карта не прочиталась, и копий нет. Файл сохранён в папке trash.';
    return null;
  }

  list() { this.maps.set(this.map.id, this.#card(this.map)); return [...this.maps.values()].sort((a, b) => a.born - b.born); }
  #use(m) { this.map = m; this.saved = Object.keys(m.blocks).length; this.undo = []; m.seen = Date.now(); writeSafe(this.at('current.json'), JSON.stringify({ id: m.id })); }
  create(name) {
    if (this.map) this.flush();
    this.#use(newMap(name || `Карта ${this.maps.size + 1}`));
    this.flush(); this.maps.set(this.map.id, this.#card(this.map));
    return this.map;
  }
  open(id) {
    if (id === this.map.id) return this.map;
    this.flush(); this.maps.set(this.map.id, this.#card(this.map));
    const m = this.maps.has(id) && this.#read(id);
    if (!m) throw Object.assign(new Error('Этой карты уже нет'), { status: 404 });
    this.#use(m); this.save();
    return m;
  }
  rename(id, name) {
    name = String(name || '').replace(/\s+/g, ' ').trim().slice(0, 60);
    if (!name) return;
    if (id === this.map.id) { this.map.name = name; this.save(); return; }
    const m = this.maps.has(id) && this.#read(id);
    if (m) { m.name = name; writeSafe(this.at('maps', id + '.json'), JSON.stringify(m)); this.maps.set(id, this.#card(m)); }
  }
  /** Карта уходит в папку trash целиком, оттуда её можно вернуть. */
  drop(id) {
    if (!this.maps.has(id)) return;
    if (id === this.map.id) this.flush();
    fs.renameSync(this.at('maps', id + '.json'), this.at('trash', `${id}-${stamp()}.json`));
    this.maps.delete(id); this.dropped = id;
    if (id !== this.map.id) return;
    const next = [...this.maps.values()].sort((a, b) => b.seen - a.seen)[0];
    this.map = null;
    if (next) this.#use(this.#read(next.id)); else this.create('Моя карта');
  }
  undrop() {
    const id = this.dropped, f = id && fs.readdirSync(this.at('trash')).filter(x => x.startsWith(id + '-') && !x.includes('broken')).sort().pop();
    if (!f) return null;
    fs.renameSync(this.at('trash', f), this.at('maps', id + '.json')); this.dropped = null;
    const m = this.#read(id); if (m) this.maps.set(id, this.#card(m));
    return m && id;
  }

  // ---- шаг назад ----
  /** Запомнить карту до изменения. Правки одного и того же подряд — один шаг. */
  mark(what) {
    const top = this.undo[this.undo.length - 1], now = Date.now();
    if (top && what.startsWith('edit:') && top.what === what && now - top.at < 5000) { top.at = now; return; }
    this.undo.push({ what, at: now, json: JSON.stringify({ blocks: this.map.blocks, links: this.map.links, last: this.map.last }) });
    if (this.undo.length > 60) this.undo.shift();
  }
  back() {
    const u = this.undo.pop();
    if (!u) return false;
    const was = JSON.parse(u.json), now = Date.now();
    // появившееся после этой точки не пропадает из файла, а уходит в корзину карты
    for (const k of ['blocks', 'links']) for (const [id, x] of Object.entries(this.map[k])) if (!was[k][id]) was[k][id] = { ...x, gone: x.gone || now };
    Object.assign(this.map, was);
    this.save();
    return true;
  }

  // ---- запись ----
  save() { this.timer ??= setTimeout(() => this.flush(), 250); }
  flush() {
    clearTimeout(this.timer); this.timer = null;
    const m = this.map, n = Object.keys(m.blocks).length, file = this.at('maps', m.id + '.json');
    if (n < this.saved) throw new Error(`Карта стала короче (${this.saved} → ${n}), запись остановлена`);
    if (this.saved && fs.existsSync(file) && Date.now() - (this.lastBackup.get(m.id) || 0) > 10 * 60e3) this.#backup(m.id, file);
    writeSafe(file, JSON.stringify(m)); this.saved = n;
  }
  #backup(id, file) {
    const dir = this.at('backup');
    fs.copyFileSync(file, path.join(dir, `${id}~${stamp()}.json`)); this.lastBackup.set(id, Date.now());
    const days = new Set();                                            // последние сорок копий и по одной на каждый день
    fs.readdirSync(dir).filter(f => f.startsWith(id + '~')).sort().reverse().forEach((f, i) => {
      const day = f.slice(id.length + 1, id.length + 11);
      if (i >= 40 && days.has(day)) fs.rmSync(path.join(dir, f));
      days.add(day);
    });
  }
  setSettings(patch) {
    const next = structuredClone(this.settings);
    for (const g of Object.keys(patch || {})) if (Object.hasOwn(next, g)) Object.assign(next[g], patch[g]);
    this.settings = merge(DEFAULTS, next);
    writeSafe(this.at('settings.json'), JSON.stringify(this.settings, null, 1));
    return this.settings;
  }
  saveAwards() { writeSafe(this.at('awards.json'), JSON.stringify(this.awards, null, 1)); }

  /** Картинка хранится один раз: имя — это отпечаток содержимого. */
  addPic(buf) {
    const t = picType(buf);
    if (!t) throw Object.assign(new Error('Это не картинка: подходят PNG, JPG, WebP и GIF'), { status: 400 });
    const id = crypto.createHash('sha256').update(buf).digest('hex').slice(0, 16) + '.' + t, f = this.at('images', id);
    if (!fs.existsSync(f)) writeSafe(f, buf);
    return id;
  }
  picFile(id) { const f = PIC.test(id) && this.at('images', id); return f && fs.existsSync(f) ? f : null; }
}
