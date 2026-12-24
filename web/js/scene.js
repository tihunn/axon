// Сцена: какие блоки сейчас есть, где они стоят и что видно в кадре. Кадры идут, только пока что-то движется.
import { S, allLinks, get } from './state.js';
import { alike, shortName, taskOf } from '../shared/text.js';
import { calm, clamp, el, emit, hsl, lerp, on, rgb, spring, hash } from './util.js';
import { cam, toScreen, win, fit, aim, aimed } from './camera.js';
import * as Cam from './camera.js';
import * as G from './gl.js';
import * as B from './bubble.js';
import { GAP, order, place } from './layout.js';
import { PORT, W, fill, kindOf, portY, signOf, sizeOf } from './cards.js';
import { dir, filmOf, hueOf, showsGhosts, view } from './view.js';
import { MARK } from './state.js';
import { play } from './sound.js';

export const nodes = new Map();                                        // всё, что стоит на карте: блоки, возможные блоки, поле «своё»
const dying = new Set(), areas = new Map(), NONE = [];
const TINT = Object.fromEntries(Object.entries(MARK).map(([k, m]) => [k, rgb(m.color)])), WHITE = [1, 1, 1];
let stage, world, back, canvas, raf = 0, last = 0, lazy = 0, anchor = null, dirty = true, shown = '', links = [], curves = [], related = [], first = true;
export const stats = { frames: 0, worst: 0 };

export function init() {
  stage = document.querySelector('#stage'); world = document.querySelector('#world'); back = document.querySelector('#regions'); canvas = document.querySelector('#gl');
  G.init(canvas, kick); resize(); addEventListener('resize', resize); on('renamed', ([a, b]) => G.rename('l:' + a, 'l:' + b));
}
function resize() { win.w = innerWidth; win.h = innerHeight; G.size(win.w, win.h); reach(); dirty = true; kick(); }
/** Отдалять дальше, чем нужно для всей карты, незачем: блоки превратятся в точку посреди пустоты. */
function reach() { const r = bounds(); Cam.Z.min = r ? clamp(Math.min((win.w - 120) / (r.r - r.l), (win.h - 120) / (r.b - r.t)) * 0.72, 0.05, 0.62) : 0.62; }
export const kick = () => { if (!raf && S.settings) { clearTimeout(lazy); lazy = 0; raf = requestAnimationFrame(tick); } };
/** Движется ли сейчас что-нибудь. */
export const moving = () => !!raf;
export const redraw = () => { dirty = true; kick(); };

// ---------------------------------------------------------------- прямоугольники
/** Блок в координатах карты. x узла — край со стороны родителя, поэтому открытый блок растёт наружу. */
export function rect(n, target = false) { const x = target ? n.tx : n.x, y = target ? n.ty : n.y, w = target ? n.tw : n.w, h = target ? n.th : n.h, l = n.dir > 0 ? x : x - w; return { l, r: l + w, t: y - h / 2, b: y + h / 2, w, h, cx: l + w / 2, cy: y }; }
const far = n => n.x + n.dir * n.w;
const roundOf = n => lerp(Math.min(n.w, n.h) / 2, 12, n.sq / 100);
/** Откуда выходит нить: у открытого блока из своей кнопки, у закрытого из середины края. */
const outY = (up, mark) => up.y + (mark ? portY(mark) : PORT.step * 1.5 + 31) * (up.open / 100);

// ---------------------------------------------------------------- состав сцены
function create(key, w) {
  const box = el('div.box'), inner = el('div.in'); box.append(inner);
  const n = { key, ...w, el: el('div.node', { data: { key } }, box), box, in: inner, x: 0, y: 0, w: 0, h: 0, o: 0, sq: 100, solid: 100, open: 0, vx: 0, vy: 0, vw: 0, vh: 0, vo: 0, vsq: 0, vsolid: 0, vopen: 0, dir: dir(), sqTo: 100, seed: hash(key), isNew: true, born: performance.now() };
  world.append(n.el); nodes.set(key, n); return n;
}
/** Сверить сцену с картой. still — без движения, сразу на места. */
export function sync({ still = false } = {}) {
  const d = dir(), want = new Map(), kidsOf = new Map(), kids = k => kidsOf.get(k) || NONE;
  const walk = (b, root, up) => {
    want.set(b.id, { type: 'block', id: b.id, up, root });
    const list = [...S.tree.childrenOf(b.id)].sort(order), keys = list.map(c => c.id), g = showsGhosts(b.id) && !view.mode && S.ghosts.get(b.id);
    if (g) {
      for (const x of g.list) { want.set(x.id, { type: 'ghost', id: x.id, of: b.id, g: x, up: b.id, root }); keys.push(x.id); }
      if (g.busy) for (let i = g.list.length; i < 3; i++) { const k = `bone:${b.id}:${i}`; want.set(k, { type: 'bone', of: b.id, up: b.id, root }); keys.push(k); }
    }
    if (view.open === b.id && !view.mode) { const k = 'own:' + b.id; want.set(k, { type: 'own', id: b.id, up: b.id, root }); keys.push(k); }
    kidsOf.set(b.id, keys);
    for (const c of list) walk(c, root, b.id);
  };
  const roots = S.tree.roots.map(b => b.id);
  for (const b of S.tree.roots) walk(b, b.id, null);
  if (view.root) { want.set('own:', { type: 'own', id: null, up: null, root: 'own:' }); roots.push('own:'); }

  // кого больше нет — гаснет на месте; возможный блок появляется там, где была его заготовка
  for (const [k, n] of nodes) if (!want.has(k)) { nodes.delete(k); n.f?.ta.blur(); n.el.classList.add('gone'); n.el.inert = true; dying.add(n); if (n.type === 'bone') for (const [k2, w] of want) if (w.type === 'ghost' && w.of === n.of && !nodes.has(k2) && !view.spawn.has(k2)) { view.spawn.set(k2, { x: n.x, y: n.y, w: n.w, h: n.h }); break; } }
  const fresh = [], redo = [];
  for (const [k, w] of want) {
    let n = nodes.get(k); if (!n) { n = create(k, w); fresh.push(n); } else Object.assign(n, w);
    n.dir = d;
    const kind = kindOf(n), sign = signOf(n, kind);
    if (sign !== n.sign) { fill(n, kind); n.sign = sign; n.kind = kind; redo.push(n); }
    const b = n.type === 'block' && get(n.id);
    if (b) { const c = n.el.classList; c.toggle('here', (view.open || S.map.last) === b.id); c.toggle('ended', kind !== 'open' && !b.cut && S.tree.closed(b.id) && b.mark !== 'done'); c.toggle('cut', !!b.cut); c.toggle('root', !b.parent || !get(b.parent)); c.toggle('forming', view.forming.has(b.id)); }
  }
  for (const n of redo) { const s = sizeOf(n, n.kind); n.tw = s.w; n.th = s.h; }

  // расстановка: открытый блок остаётся на месте, остальные раздвигаются вокруг него
  const at = place(roots, kids, k => { const n = nodes.get(k); return { w: n.tw, h: n.th }; }, d);
  const pin = [view.open, anchor, S.map.last, roots[0]].find(k => k && at.has(k) && nodes.get(k).tx !== undefined), p = pin && nodes.get(pin), q = pin && at.get(pin), dx = pin ? p.tx - q.x : 0, dy = pin ? p.ty - q.y : 0;
  anchor = view.open || pin || roots[0] || null;
  for (const [k, a] of at) { const n = nodes.get(k); n.tx = a.x + dx; n.ty = a.y + dy; }
  for (const n of fresh) {
    const from = view.spawn.get(n.key); view.spawn.delete(n.key); n.x = n.tx; n.y = n.ty; n.w = n.tw; n.h = n.th;
    if (from?.port && !calm()) {
      const up = nodes.get(n.up), mark = from.port;
      n.body = B.start(filmOf(n.id), () => ({ x: far(up), y: up.y + portY(mark) }), d); n.sq = 0; n.solid = 0; n.o = 100; n.sqTo = 0; n.el.style.setProperty('--in', 0); n.el.style.setProperty('--solid', 0);
    } else if (from && !from.port) { n.x = from.x; n.y = from.y; n.w = from.w; n.h = from.h; n.o = from.o ?? 60; }
    else if (still || first || calm()) n.o = first || still ? 0 : 100;
    n.isNew = !still && !first;
    if (n.kind === 'bubble' || n.kind === 'draft') { n.sq = n.body ? 0 : n.sqTo; n.solid = 0; }
    if (from && !from.port) n.isNew = false;
  }
  if (still || first) for (const n of nodes.values()) if (!n.body) { n.x = n.tx; n.y = n.ty; n.w = n.tw; n.h = n.th; n.vx = n.vy = n.vw = n.vh = 0; }
  links = allLinks(); findRelated();
  if (nodes.size) first = false;
  reach(); fitText(); redraw();
}
/** Новая карта: старое убрать сразу. */
export function clear() { for (const n of [...nodes.values(), ...dying]) n.el.remove(); nodes.clear(); dying.clear(); for (const a of areas.values()) a.remove(); areas.clear(); anchor = null; first = true; }
/** Текст в открытом поле изменился: размер пересчитать, соседей подвинуть. */
export function measure(n) { const s = sizeOf(n, n.kind); if (s.w === n.tw && s.h === n.th) { kick(); return; } n.tw = s.w; n.th = s.h; sync(); }
/** Дальний вид: буквы крупнее, зато строк меньше. Сколько строк влезает, решает высота блока. */
let letters = 0;
function fitText() { if (letters) for (const n of nodes.values()) { const k = Math.max(1, Math.floor((n.th - 4) / (letters * 1.18))); if (k !== n._lines) { n._lines = k; n.el.style.setProperty('--lines', k); n.el.classList.toggle('line1', k === 1); } } }
function zoomText(lod) {
  const want = lod === 0 || lod === 3 ? 0 : [18, 21, 24, 28, 33, 39].find(f => f * cam.z >= 11) || 39; if (want === letters) return;
  letters = want; if (want) world.style.setProperty('--fs', want + 'px'); fitText();
}
function findRelated() {
  related = [];
  if (!S.settings.view.related || !view.open || view.mode) return;
  const b = get(view.open), near = new Set([b.id, b.parent, ...S.tree.childrenOf(b.id).map(c => c.id), ...links.filter(l => l.a === b.id || l.b === b.id).flatMap(l => [l.a, l.b])]);
  related = [...S.tree.by.values()].filter(x => !near.has(x.id) && !x.cut && x.text).map(x => [x.id, alike(b.text, x.text)]).filter(x => x[1] > 0.34).sort((x, y) => y[1] - x[1]).slice(0, 6);
}

// ---------------------------------------------------------------- кадр
function tick(now) {
  raf = 0; const gap = now - last, dt = clamp(gap > 300 ? 1 / 60 : gap / 1000, 0.001, 0.045); last = now;
  const t0 = performance.now(), z0 = cam.z; let busy = Cam.step(dt); if (cam.z !== z0) dirty = true;
  for (const n of nodes.values()) if (move(n, dt)) busy = true;
  bump(dt);
  for (const n of dying) { n.o -= dt * 700; if (n.o <= 0) { n.el.remove(); dying.delete(n); G.forget('t:' + n.key); } else { n.el.style.opacity = n.o / 100; busy = true; } }
  const lod = cam.z < 0.25 ? 3 : cam.z < 0.37 ? 2 : cam.z < 0.62 ? 1 : 0, tr = `translate(${(win.w / 2 - cam.x * cam.z).toFixed(2)}px, ${(win.h / 2 - cam.y * cam.z).toFixed(2)}px) scale(${cam.z.toFixed(4)})`;
  if (tr !== shown) { shown = tr; world.style.transform = back.style.transform = tr; back.style.setProperty('--far', `${clamp(12 / cam.z, 14, 120).toFixed(1)}px`); world.style.setProperty('--far', `${clamp(11.5 / cam.z, 40, 120).toFixed(1)}px`); zoomText(lod); world.style.setProperty('--ln', `${Math.max(1, 1 / cam.z).toFixed(2)}px`); emit('camera'); }
  if (world.dataset.lod !== String(lod)) world.dataset.lod = lod;
  for (const n of nodes.values()) if (n.moved || dirty) write(n);
  paintAreas();
  const list = threadList(dt), films = filmList();
  busy = G.step(dt * 1000) || busy || list.busy;
  G.draw(list, films, now); dirty = false;
  stats.frames++; stats.worst = Math.max(stats.worst, performance.now() - t0);
  if (busy) raf = requestAnimationFrame(tick);
  else { emit('still'); if (films.some(f => f.kind === 0 && f.alive) && !document.hidden) lazy = setTimeout(kick, 60); }      // плёнка переливается, пока в пузыре пишут
}

function move(n, dt) {
  let busy = false;
  busy = spring(n, 'w', n.tw, dt, 19) || busy; busy = spring(n, 'h', n.th, dt, 19) || busy;
  busy = spring(n, 'o', 100, dt, 16) || busy; busy = spring(n, 'open', n.kind === 'open' ? 100 : 0, dt, 17) || busy;
  busy = spring(n, 'sq', n.sqTo, dt, 15) || busy;
  const film = n.kind === 'draft' || n.kind === 'bubble' || (n.body && n.body.phase !== 'home');
  busy = spring(n, 'solid', film ? clamp((n.sq - 60) / 40) * 100 : 100, dt, 15) || busy;
  if (n.body) busy = fly(n, dt) || busy;
  else { busy = spring(n, 'x', n.tx, dt, 12.5) || busy; busy = spring(n, 'y', n.ty, dt, 12.5) || busy; }
  n.moved = busy || n.moved0; n.moved0 = busy;                          // ещё один кадр после остановки: дописать конечные числа
  return busy;
}
function fly(n, dt) {
  const b = n.body, d = n.dir, slot = { x: n.tx + d * n.w / 2, y: n.ty }, pan = clamp((toScreen(far(n), 0)[0] / win.w) * 2 - 1, -1, 1) * 0.6, name = b.k.draw ? 'balloon' : 'soap';
  if (n.mk === undefined || n.mkOf !== n.sign) { n.mk = n.in.querySelector('.mk'); n.mkOf = n.sign; }
  const home = n.kind === 'draft' && n.mk ? (n.w - n.in.offsetWidth) / 2 + 10 - n.w / 2 : 0;
  b.home = b.cx + home;
  if (b.phase === 'grow' && b.t === 0) play('grow' + name, { pan });
  for (const what of B.step(b, dt, slot)) {
    if (what === 'shot') { play('shot', { pan }); n.el.classList.add('loaded'); emit('regrow', n); }
    if (what === 'off') play('off' + name, { pan });
    if (what === 'tie') play('knot', { pan, vol: 0.8 });
  }
  if (b.phase === 'grow' || b.phase === 'pinch') { const s = b.R / b.k.full; n.x = b.cx - d * b.R; n.y = b.cy; n.grown = s; n.vx = n.vy = 0; }
  else { n.grown = 1; n.x = b.cx - d * n.w / 2; n.y = b.cy; }
  if (b.phase === 'home' && !b.busy && Math.abs(n.w - n.tw) < 0.5) { n.x = n.tx; n.y = n.ty; n.vx = n.vy = 0; n.body = null; n.mk?.style.removeProperty('transform'); n.el.classList.remove('loaded'); return true; }
  return true;
}

/** Столкновения: летящий пузырь расталкивает соседей, сам отскакивает и дрожит. */
let quiet = 0;
function bump(dt) {
  quiet -= dt;
  const fliers = [...nodes.values()].filter(n => n.body && (n.body.phase === 'free' || n.body.phase === 'home'));
  for (const n of fliers) {
    for (const m of nodes.values()) {
      if (m === n || m.key === n.up || (m.body && m.body.phase !== 'free' && m.body.phase !== 'home') || (m.body && m.key < n.key)) continue;
      const a = rect(n), b = rect(m); if (a.l > b.r + 8 || b.l > a.r + 8 || a.t > b.b + 8 || b.t > a.b + 8) continue;
      const h = B.apart({ x: a.cx, y: a.cy, hw: a.w / 2, hh: a.h / 2, r: Math.min(roundOf(n), a.w / 2, a.h / 2) }, { x: b.cx, y: b.cy, hw: b.w / 2, hh: b.h / 2, r: Math.min(roundOf(m), b.w / 2, b.h / 2) });
      if (h.d > 3) continue;
      const mn = 1, mm = m.body ? 1 : 5, over = (3 - h.d) * Math.min(1, dt * 26), kn = mm / (mn + mm), km = mn / (mn + mm), A = n.body, M = m.body;
      A.cx -= h.nx * over * kn; A.cy -= h.ny * over * kn; A.phase = 'free';
      if (M) { M.cx += h.nx * over * km; M.cy += h.ny * over * km; M.phase = 'free'; } else { m.x += h.nx * over * km; m.y += h.ny * over * km; m.moved = m.moved0 = true; }
      const v = (A.vx - (M ? M.vx : m.vx)) * h.nx + (A.vy - (M ? M.vy : m.vy)) * h.ny; if (v <= 0) continue;
      const j = (1 + A.k.bounce) * v / (1 / mn + 1 / mm);
      A.vx -= j * h.nx; A.vy -= j * h.ny; if (M) { M.vx += j * h.nx; M.vy += j * h.ny; } else { m.vx += j / mm * h.nx; m.vy += j / mm * h.ny; }
      const th = Math.atan2(h.ny, h.nx), hit = clamp(v / 300); B.poke(A, th, hit * 7); if (M) B.poke(M, th, hit * 7);
      if (v > 45 && quiet <= 0) { quiet = 0.09; play('bump', { vol: 0.35 + hit * 0.65, pan: clamp((toScreen(a.cx, 0)[0] / win.w) * 2 - 1, -1, 1) * 0.6 }); }
    }
  }
}

function write(n) {
  const r = rect(n), s = n.el.style, b = n.body, grow = b && (b.phase === 'grow' || b.phase === 'pinch');
  if (grow) { s.transform = `translate(${(b.cx - n.w / 2).toFixed(2)}px, ${(b.cy - n.h / 2).toFixed(2)}px)`; s.setProperty('--in', clamp((b.t - b.k.shot + 40) / 160).toFixed(2)); }
  if (n._grow !== !!grow) { n._grow = !!grow; s.pointerEvents = grow ? 'none' : ''; }                  // растущий пузырь не заслоняет соседние кнопки
  else { s.transform = `translate(${r.l.toFixed(2)}px, ${r.t.toFixed(2)}px)${n.isNew && n.o < 100 ? ` scale(${(0.86 + 0.14 * n.o / 100).toFixed(3)})` : ''}`; if (n.o >= 100) n.isNew = false; if (b) s.setProperty('--in', 1); }
  const w = n.w.toFixed(1), h = n.h.toFixed(1), rr = roundOf(n).toFixed(1);
  if (w !== n._w) { n._w = w; s.width = w + 'px'; } if (h !== n._h) { n._h = h; s.height = h + 'px'; } if (rr !== n._r) { n._r = rr; n.box.style.borderRadius = rr + 'px'; }
  s.opacity = n.o >= 99.5 ? '' : (n.o / 100).toFixed(3);
  const solid = (n.solid / 100).toFixed(2); if (solid !== n._s) { n._s = solid; s.setProperty('--solid', solid); }
  if (b && n.mk) n.mk.style.transform = b.ix != null ? `translateX(${(b.ix - b.home).toFixed(1)}px)` : '';
}

// ---------------------------------------------------------------- фон веток
function paintAreas() {
  const on = S.settings.view.regions, roots = new Map();
  if (on) for (const n of nodes.values()) { if (n.root === 'own:') continue; const r = rect(n), a = roots.get(n.root); if (!a) roots.set(n.root, { ...r }); else { a.l = Math.min(a.l, r.l); a.r = Math.max(a.r, r.r); a.t = Math.min(a.t, r.t); a.b = Math.max(a.b, r.b); } }
  const show = roots.size > 1, taken = [];
  for (const [k, a] of areas) if (!show || !roots.has(k)) { a.remove(); areas.delete(k); }
  if (!show) return;
  for (const [k, r] of roots) {
    let hue = hueOf(k); for (let i = 0; i < 9 && taken.some(h => Math.abs(((hue - h + 540) % 360) - 180) < 46); i++) hue = (hue + 137) % 360;      // соседние ветки не бывают одного цвета
    taken.push(hue); if (taken.length > 4) taken.shift();
    let a = areas.get(k); if (!a) { a = el('div.area', {}, el('span')); areas.set(k, a); back.append(a); } if (a._h !== hue) { a._h = hue; a.style.setProperty('--hue', hue); }
    const p = 28, key = `${(r.l - p).toFixed(1)}|${(r.t - p).toFixed(1)}|${(r.r - r.l + p * 2).toFixed(1)}|${(r.b - r.t + p * 2).toFixed(1)}`;
    if (a._k !== key) { a._k = key; const [l, t, w, h] = key.split('|'); a.style.transform = `translate(${l}px, ${t}px)`; a.style.width = w + 'px'; a.style.height = h + 'px'; }
    const name = S.settings.view.names ? shortName(taskOf(get(k)), 26) : ''; if (a._n !== name) { a._n = name; a.firstChild.textContent = name; }
  }
}

// ---------------------------------------------------------------- нити
const lookOf = (len, base) => clamp(base * Math.sqrt(150 / Math.max(150, len)), 1.15, base);      // шерсти столько же, а нить длиннее — значит, тоньше
function threadList() {
  const out = [], z = cam.z, thin = clamp(z ** 0.72, 0.28, 1.35), v = S.settings.view, many = v.tint === 'always' || (v.tint === 'auto' && S.tree.size + links.length >= 14), focus = view.open || S.map.last, hair = z > 0.55 ? 1 : z > 0.35 ? 0.5 : 0, out_ = 60;
  out.busy = false; curves = [];
  const add = (id, c, look, start, slack = 0, phase = 0) => {
    const seen = !(Math.max(c[0], c[6]) < -out_ || Math.min(c[0], c[6]) > win.w + out_ || Math.max(c[1], c[7], c[3]) < -out_ || Math.min(c[1], c[7], c[3]) > win.h + out_);
    G.look(id, look, start); if (seen) out.push({ id, pts: G.points(c, slack, phase) }); return seen;
  };
  const tone = id => hsl(hueOf(id), 0.5, 0.7);
  for (const n of nodes.values()) {
    const up = n.up && nodes.get(n.up); if (!up) continue;
    const b = n.type === 'block' ? get(n.id) : null, mark = b?.mark || n.g?.mark, d = n.dir;
    const [x1, y1] = toScreen(far(up) - d * 3, outY(up, mark)), nearX = n.x, [x2, y2] = toScreen(nearX + d * 2, n.y), len = Math.hypot(x2 - x1, y2 - y1) / z;
    const maybe = n.type !== 'block', lit = n.key === focus || n.up === focus, cut = b?.cut, body = n.body, fly = body && body.phase !== 'home';
    if (body && body.phase === 'grow') continue;                        // пока пузырь держится за блок, нити ещё нет
    const slack = fly && body.tie < 0 ? clamp(len / 14, 0, 11) * z : body ? (1 - Math.max(0, body.tie)) * 5 * z : 0; if (slack) out.busy = true;
    add('t:' + n.key, G.curve(x1, y1, x2, y2, fly ? 0.12 : 0.03, d), { r: lookOf(len, maybe ? 1.5 : 3.2) * thin * (cut ? 0.7 : 1), a: (maybe ? (n.type === 'own' ? 0.3 : 0.42) : cut ? 0.45 : 1) * clamp(n.o / 100), b: maybe ? 0.5 : cut ? 0.2 : lit ? 0.95 : 0.6, q: maybe || cut ? 0 : many ? 0.85 : 0, prog: 1, cut: 0, glow: 0, hair: maybe ? 0 : hair, seed: n.seed, tint: b?.mark ? TINT[b.mark] : WHITE, c1: tone(n.up), c2: tone(n.key), weave: 620 },
      G.known('t:' + n.key) ? null : { prog: n.isNew && !body ? 0 : 1, a: first || !n.isNew ? 1 : 0.6 }, slack, performance.now() / 130);
  }
  const wire = (id, a, b, look) => {
    const A = rect(a), Z = rect(b), sag = 0.05; let c;
    const [al, ay] = toScreen(A.l, A.cy), [ar] = toScreen(A.r, 0), [bl, by] = toScreen(Z.l, Z.cy), [br] = toScreen(Z.r, 0);
    if (ar + 24 * z < bl) c = G.curve(ar - 3, ay, bl + 3, by, sag, 1); else if (br + 24 * z < al) c = G.curve(al + 3, ay, br - 3, by, sag, -1);
    else { const x = Math.max(ar, br), k = (46 + Math.abs(by - ay) / z * 0.22) * z; c = [ar - 3, ay, x + k, ay, x + k, by, br - 3, by]; }   // стоят друг над другом: нить обходит справа
    const len = Math.hypot(c[6] - c[0], c[7] - c[1]) / z;
    if (add(id, c, look(len), G.known(id) ? null : { prog: look.now ? 1 : 0 }) && id[0] === 'l') curves.push({ id: id.slice(2), c });
  };
  for (const l of links) { const a = nodes.get(l.a), b = nodes.get(l.b); if (!a || !b) continue; const lit = l.a === focus || l.b === focus || hot === l.id; wire('l:' + l.id, a, b, len => ({ r: lookOf(len, 2.6) * thin, a: lit ? 1 : 0.72, b: hot === l.id ? 1 : lit ? 0.85 : 0.45, q: many ? 0.85 : 0, prog: 1, cut: 0, glow: 0, hair: hair * 0.8, seed: hash(l.a + l.b), tint: WHITE, c1: tone(l.a), c2: tone(l.b), weave: 700 })); }
  for (const [id, k] of related) { const a = nodes.get(view.open), b = nodes.get(id); if (a && b) wire('r:' + id, a, b, () => ({ r: 1 * thin, a: 0.16 + k * 0.3, b: 0.5, q: 0, prog: 1, cut: 0, glow: 0, hair: 0, seed: hash(id), tint: WHITE, weave: 900 })); }
  return out;
}
let hot = null;
/** Ручная связь под мышью. */
export function linkAt(x, y) { let best = null, m = 9; for (const { id, c } of curves) { if (x < Math.min(c[0], c[2], c[4], c[6]) - 12 || x > Math.max(c[0], c[2], c[4], c[6]) + 12) continue; const d = G.distance(c, x, y); if (d < m) { m = d; best = id; } } return best; }
export function heat(id) { if (id !== hot) { hot = id; stage.classList.toggle('onlink', !!id); redraw(); } }

// ---------------------------------------------------------------- пузыри и узелки
function filmList() {
  const out = [], z = cam.z;
  for (const n of nodes.values()) {
    const b = n.body, fade = 1 - n.solid / 100; if (fade < 0.01 && !(b && b.tie >= 0 && b.tie < 1)) continue;
    const block = get(n.id); if (!block?.mark) continue;
    const tint = TINT[block.mark], soap = (b ? b.k.draw : filmOf(n.id) === 'soap' ? 0 : 1) === 0, grow = b && (b.phase === 'grow' || b.phase === 'pinch'), r = rect(n);
    const cx = grow ? b.cx : r.cx, cy = grow ? b.cy : r.cy, hw = (grow ? b.R : r.w / 2) * z, hh = (grow ? b.R : r.h / 2) * z, [x, y] = toScreen(cx, cy);
    if (x + hw < -40 || x - hw > win.w + 40 || y + hh < -40 || y - hh > win.h + 40) continue;
    const f = { x, y, hw, hh, round: (grow ? b.R : roundOf(n)) * z, kind: soap ? 0 : 1, tint, fade: Math.max(0, fade) * clamp(n.o / 100), seed: n.seed, alive: n.kind === 'draft', puff: grow ? clamp((b.R - b.k.ring) / (b.k.full - b.k.ring)) : 1 };
    if (b) {
      const c = Math.hypot(b.c2, b.s2), e = Math.hypot(b.c3, b.s3), lim = Math.min(hw, hh) * 0.3;
      f.a2 = Math.min(c * z, lim); f.p2 = Math.atan2(b.s2, b.c2) / 2; f.a3 = Math.min(e * z, lim * 0.6); f.p3 = Math.atan2(b.s3, b.c3) / 3; f.dent = clamp(b.dent * z, -12, 16); f.pd = b.pd;
      if (grow) { const p = b.port(), w = (p.x - b.cx) * z; f.side = b.dir; f.wall = w; if (b.phase === 'pinch') { f.nx = w - b.dir * 2; f.ny = (p.y - b.cy) * z; f.neck = Math.max(0.4, b.neck * z); f.soft = (soap ? 7 : 15) * z; } }
    }
    if (!soap && !grow) f.tail = (b ? clamp((b.t - b.k.grow - b.k.pinch) / 90) : 1) * z * (1 - n.sq / 100);
    if (fade >= 0.01) out.push(f);
    if (b && b.tie >= 0 && b.tie < 1) { const q = b.tie, R = (q < 0.45 ? 12 * (q / 0.45) : lerp(12, 2.4, (q - 0.45) / 0.55)) * z, [kx, ky] = toScreen(n.x - n.dir * 5, n.y); out.push({ x: kx, y: ky, hw: Math.max(1, R), hh: 1.5 * z, round: 1, kind: 2, tint: [0.85, 0.85, 0.85], fade: q < 0.8 ? 1 : (1 - q) / 0.2, seed: n.seed }); }
  }
  return out;
}

// ---------------------------------------------------------------- куда смотреть
export function bounds(keys = [...nodes.keys()], target = true) { let o = null; for (const k of keys) { const n = nodes.get(k); if (!n) continue; const r = rect(n, target); o = o ? { l: Math.min(o.l, r.l), t: Math.min(o.t, r.t), r: Math.max(o.r, r.r), b: Math.max(o.b, r.b) } : { l: r.l, t: r.t, r: r.r, b: r.b }; } return o; }
export function whole(now = false) { const r = bounds(); if (r) fit(r, 80, 1, now); else aim(0, 0, 1, now); kick(); }
/** Подвинуть карту ровно настолько, чтобы прямоугольник был виден. Приблизить, если слишком далеко. */
export function reveal(r, { pad = [70, 70, 70, 60], zoom = false } = {}) {
  const c = aimed(); let z = c.z; if (zoom && (z < 0.82 || z > 1.35)) z = 1;
  const [t, rt, b, l] = pad, W_ = (win.w - l - rt) / z, H_ = (win.h - t - b) / z, vl = c.x - win.w / 2 / z + l / z, vt = c.y - win.h / 2 / z + t / z;
  let dx = 0, dy = 0;
  if (r.r - r.l > W_) dx = dir() > 0 ? r.l - vl : r.r - (vl + W_); else if (r.l < vl) dx = r.l - vl; else if (r.r > vl + W_) dx = r.r - (vl + W_);
  if (r.b - r.t > H_) dy = (r.t + r.b) / 2 - (vt + H_ / 2); else if (r.t < vt) dy = r.t - vt; else if (r.b > vt + H_) dy = r.b - (vt + H_);
  if (z !== c.z || Math.abs(dx) > 1 || Math.abs(dy) > 1) aim(c.x + dx, c.y + dy, z);
  kick();
}
export function flash(id, tint = WHITE, g) { G.flash(id, tint, g); redraw(); }
export { W, GAP };
