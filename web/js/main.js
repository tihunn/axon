import { S, api, listen, load, flush } from './state.js';
import { $, el, emit, on, typing } from './util.js';
import { icon } from './icons.js';
import { FRAMES, strip } from './medal.js';
import * as Scene from './scene.js';
import { nodes, kick, linkAt, heat, whole, sync } from './scene.js';
import { cam, pan, win, zoomAt, stop } from './camera.js';
import { view } from './view.js';
import * as Acts from './acts.js';
import * as Chrome from './chrome.js';
import * as G from './gl.js';
import { play } from './sound.js';
import { upload } from './fields.js';
import * as Modes from './modes.js';
import * as Menu from './menu.js';
import * as Settings from './settings.js';
import * as Awards from './awards.js';
import './guide.js';

const stage = $('#stage');
Scene.init(); Chrome.init();

// ---------------------------------------------------------------- мышь: тянуть карту, приближать колесом
let drag = null;
const nodeAt = t => nodes.get(t.closest?.('.node')?.dataset.key);
stage.addEventListener('pointerdown', e => {
  if (e.button > 1 || (e.button === 0 && e.target.closest('textarea, button, a, input, .mirror'))) return;
  const on = nodeAt(e.target); if (e.button === 1 || on?.kind === 'draft' || on?.type === 'own') e.preventDefault();     // щелчок по краю пузыря не уводит из него
  const writing = view.drafts.size > 0 || view.root || !!nodes.get('own:' + view.open)?.f?.value.trim();                 // первый щелчок мимо только заканчивает запись
  drag = { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, id: e.pointerId, moved: false, node: on, writing };
});
addEventListener('pointermove', e => {
  if (!drag) { if (e.target.closest?.('#stage')) heat(e.target.closest('.node') || view.mode ? null : linkAt(e.clientX, e.clientY)); return; }
  if (!drag.moved && Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) < 5) return;
  if (!drag.moved) { drag.moved = true; stage.setPointerCapture(drag.id); document.body.classList.add('grab'); getSelection()?.removeAllRanges(); }
  Acts.free(); pan(e.clientX - drag.x, e.clientY - drag.y); drag.x = e.clientX; drag.y = e.clientY; kick();
});
const drop = e => {
  const d = drag; drag = null; if (!d) return; document.body.classList.remove('grab');
  if (d.moved || e.type === 'pointercancel' || e.button !== 0) return;
  if (d.node) return Acts.click(d.node);
  const l = !view.mode && linkAt(e.clientX, e.clientY); if (l) return emit('unlink', l);
  if (view.mode) return emit('pick', null);
  if (typing()) document.activeElement.blur();
  if (!d.writing) Acts.close();
};
addEventListener('pointerup', drop); addEventListener('pointercancel', drop);
stage.addEventListener('dblclick', e => { if (!e.target.closest('.node') && !view.mode) Acts.branch(); });
stage.addEventListener('wheel', e => {
  const t = e.target.closest('textarea, .scroll'); if (t && !e.ctrlKey && t.scrollHeight > t.clientHeight + 1) return;
  e.preventDefault(); Acts.free(); const d = e.deltaY * (e.deltaMode ? 24 : 1); zoomAt(e.clientX, e.clientY, Math.exp(-Math.max(-160, Math.min(160, d)) * (e.ctrlKey ? 0.009 : 0.0021))); kick();
}, { passive: false });
stage.addEventListener('auxclick', e => e.preventDefault());

// ---------------------------------------------------------------- клавиши
addEventListener('keydown', e => {
  if (e.defaultPrevented || document.querySelector('dialog[open]')) return;
  const mod = e.ctrlKey || e.metaKey, ty = typing();
  if (mod && e.code === 'KeyF') { e.preventDefault(); emit('search'); return; }
  if (e.key === 'Escape') { e.preventDefault(); if (emit2('escape')) return; if (view.open) Acts.close(); else whole(); return; }
  if (ty) return;
  if (mod && e.code === 'KeyZ') { e.preventDefault(); Acts.undo(); return; }
  if (mod || e.altKey) return;
  const arrow = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
  if (arrow) { e.preventDefault(); Acts.step(...arrow); return; }
  const n = { Digit1: 'done', Digit2: 'bad', Digit3: 'stuck', Digit4: 'wrong' }[e.code];
  if (n && view.open) { e.preventDefault(); Acts.mark(view.open, n); return; }
  if (e.target.closest?.('button') && (e.key === 'Enter' || e.code === 'Space')) return;
  if (e.key === 'Enter') { e.preventDefault(); if (view.open) Acts.next(); else if (S.map.last) Acts.open(S.map.last); return; }
  if (e.code === 'Space' && view.open) { e.preventDefault(); Acts.dice(view.open); return; }
  if (e.code === 'KeyN') { e.preventDefault(); Acts.branch(); return; }
  if (e.key === 'Delete' && (view.open || S.map.last)) { e.preventDefault(); Acts.remove(view.open || S.map.last); return; }
  if (e.code === 'Digit0') { e.preventDefault(); whole(); }
});
const emit2 = () => Awards.escape() || Menu.escape() || Modes.escape() || Settings.escape();

// ---------------------------------------------------------------- картинки: бросить или вставить куда угодно
addEventListener('dragover', e => { if ([...(e.dataTransfer?.items || [])].some(i => i.kind === 'file')) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; } });
addEventListener('drop', async e => {
  const files = [...(e.dataTransfer?.files || [])].filter(f => f.type.startsWith('image/')); if (!files.length) return; e.preventDefault();
  const n = nodeAt(e.target); toBlock(n, await upload(files));
});
addEventListener('paste', async e => { if (typing()) return; const files = [...(e.clipboardData?.files || [])].filter(f => f.type.startsWith('image/')); if (files.length) { e.preventDefault(); toBlock(null, await upload(files)); } });
function toBlock(n, ids) { if (!ids.length) return; if (n?.type === 'own') return emit('own-pics', { id: n.id, n, ids }); const id = n?.type === 'block' ? n.id : view.open; if (id) return emit('pics', { id, add: ids }); Acts.branch(); const o = nodes.get('own:'); if (o) emit('own-pics', { id: null, n: o, ids }); }

// ---------------------------------------------------------------- связь с остальным
on('branch', () => Acts.branch()); on('undo', () => Acts.undo()); on('rest-toggle', () => api('rest', { act: S.rest?.paused ? 'go' : 'pause' }).catch(() => {}));
on('settings', () => { const side = S.settings.view.side, turned = document.body.dataset.side && document.body.dataset.side !== side; document.body.dataset.side = side; G.setBraid(S.settings.view.braid); if (nodes.size) sync({ still: turned }); if (turned) view.open ? Acts.show(view.open) : whole(); });
on('rest-sound', () => play('rest'));
on('map', ({ other }) => {
  if (other) { Scene.clear(); view.open = null; view.more = false; view.drafts.clear(); view.mode = null; view.root = !S.tree.size; }
  document.title = S.map.name && S.maps.length > 1 ? `${S.app.name} — ${S.map.name}` : S.app.name;
  if (view.open && !S.tree.get(view.open)) view.open = null;
  sync({ still: other });
  if (other) { stop(); const l = S.map.last && S.tree.get(S.map.last); if (l) { whole(true); Acts.open(l.id); } else if (S.tree.size) whole(true); else Acts.branch(true); }
});
addEventListener('beforeunload', () => { Acts.commitAll(); flush(); });
addEventListener('focus', () => { if (S.agent && !S.agent.now) api('check').catch(() => {}); });

/** Когда Chrome впервые рисует новый вид блока, он секунду собирает шейдеры. Показываем ему все виды сразу, почти прозрачными, пока окно открывается. */
function warm() {
  const card = (kind, cls = '') => el('div.node' + cls, { data: { kind }, style: { width: '200px', height: '60px', '--solid': 0.5 } }, el('div.box', { style: { borderRadius: '12px' } }, el('div.in.' + kind, {}, el('div.row', {}, icon('done'), el('div.t0', {}, el('span.cond', {}, 'Проба'))))), kind === 'open' && el('button.port', { style: { '--c': '#7fc99a', '--y': '0px' } }, icon('bad')));
  const w = el('div#warm', { 'aria-hidden': 'true', inert: true }, card('open', '.here'), card('closed'), card('ghost'), card('own'), el('div.area', { style: { width: '90px', height: '90px', '--hue': 40 } }), el('div.mini', {}, el('i.coin.spin', { style: { backgroundImage: `url(${strip('pencil')})`, '--n': FRAMES } }), el('span', {}, el('b', {}, 'Проба'))), el('div.note', {}, 'Проба'));
  document.body.append(w); requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(() => w.remove(), 120)));
}
warm();
for (let k = 0; ; k++) {                                                // без карты показывать нечего: спрашиваем, пока не ответит
  try { await load(); if (k) emit('online'); break; } catch (e) { if (!k) { console.warn(e); emit('offline'); } await new Promise(r => setTimeout(r, 600)); }
}
listen();
document.body.classList.add('ready');
Object.assign(window, { axon: { S, view, nodes, cam, win, Scene, Acts, Awards } });     // для проверок и для любопытных
