// Что знает окно: карта, настройки, агент. Изменения видны сразу, сервер узнаёт о них следом.
import { treeOf } from '../shared/tree.js';
import { emit, uid } from './util.js';

export const MARK = {
  done: { icon: 'done', name: 'Готово', ask: 'Что вышло?', color: '#7fc99a' },
  bad: { icon: 'bad', name: 'Криво', ask: 'Что криво?', color: '#d9a95f' },
  stuck: { icon: 'stuck', name: 'Застрял', ask: 'Что не получается?', color: '#a79be0' },
  wrong: { icon: 'wrong', name: 'Не туда', ask: 'Куда теперь?', color: '#8fb0c9' },
};
export const S = { app: { name: '' }, map: { id: '', name: '', last: null, project: '' }, maps: [], blocks: new Map(), links: new Map(), ghosts: new Map(), settings: null, agent: null, rest: null, tree: treeOf([]) };
export const get = id => S.tree.get(id);
export const alive = () => [...S.tree.by.values()];
export const retree = () => { S.tree = treeOf([...S.blocks.values()]); };
export const linksOf = id => [...S.links.values()].filter(l => !l.gone && (l.a === id || l.b === id) && get(l.a) && get(l.b));
export const allLinks = () => [...S.links.values()].filter(l => !l.gone && get(l.a) && get(l.b));

export async function api(op, body = {}, raw = false) {
  const r = await fetch('api/' + op, { method: 'POST', headers: { 'x-axon': '1' }, body: raw ? body : JSON.stringify(body), keepalive: !raw && op !== 'form', signal: AbortSignal.timeout(op === 'form' ? 150e3 : raw ? 60e3 : 12e3) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || 'Сервер не ответил');
  return j;
}
/** То же, но неудача показывается сама, а карта возвращается к тому, что на сервере. */
export const tell = (op, body) => api(op, body).catch(e => { emit('note', { text: e.message === 'Failed to fetch' ? 'Нет связи с картой, жду…' : e.name === 'TimeoutError' ? 'Карта долго не отвечает, перечитываю' : e.message, bad: true }); if (e.message !== 'Failed to fetch') load().catch(() => {}); return null; });

function takeMap(m) {
  pending.clear();
  S.map = { id: m.id, name: m.name, last: m.last, project: m.project };
  S.blocks = new Map(m.blocks.map(b => [b.id, b])); S.links = new Map(m.links.map(l => [l.id, l])); S.ghosts = new Map(m.ghosts.map(g => [g.id, g]));
  retree();
}
export async function load() {
  await flush();
  const s = await (await fetch('api/state', { signal: AbortSignal.timeout(8e3) })).json(), other = s.map.id !== S.map.id;
  takeMap(s.map); Object.assign(S, { app: s.app, maps: s.maps, settings: s.settings, agent: s.agent, rest: s.rest });
  if (s.notice) emit('note', { text: s.notice, bad: true });
  emit('map', { other }); emit('settings'); emit('agent'); emit('rest');
}

// ---- правки текста копятся и уходят раз в четверть секунды ----
const pending = new Map(); let timer = null;
export function edit(id, set) {
  const b = S.blocks.get(id); if (!b) return;
  Object.assign(b, set); pending.set(id, { ...pending.get(id), ...set });
  clearTimeout(timer); timer = setTimeout(flush, 250);
  emit('edited', { id, set });
}
export function flush() { clearTimeout(timer); const all = [...pending]; pending.clear(); return Promise.all(all.map(([id, set]) => tell('edit', { id, set }))); }

export function add(d) {
  const b = { id: uid(), parent: null, born: Date.now(), mark: null, text: '', cond: '', own: false, more: '', pics: [], bg: null, fg: null, ms: 0, by: 'me', ...d };
  const born = Math.max(0, ...S.tree.childrenOf(b.parent).map(k => k.born)); if (b.born <= born) b.born = born + 1;
  S.blocks.set(b.id, b); retree(); emit('blocks', { fresh: [b.id] });
  flush(); tell('add', { id: b.id, parent: b.parent, mark: b.mark, text: b.text, cond: b.cond, own: b.own, more: b.more, pics: b.pics, by: b.by });
  return b;
}
/** Взять возможный блок: он сразу становится настоящим, сервер узнаёт следом. */
export function take(owner, g) {
  const id = uid(), l = S.ghosts.get(owner); if (l) l.list = l.list.filter(x => x.id !== g.id);
  const born = Math.max(Date.now(), ...S.tree.childrenOf(owner).map(k => k.born + 1));
  S.blocks.set(id, { id, parent: owner, born, mark: g.mark || null, text: g.text, cond: g.cond || '', own: false, more: '', pics: [], bg: null, fg: null, ms: 0, by: 'agent' }); retree();
  return { id, send: () => { emit('blocks', { fresh: [id] }); tell('take', { id: owner, ghost: g.id, as: id }); } };
}
export function remove(id) { const ids = [id, ...S.tree.below(id).map(b => b.id)]; flush(); for (const x of ids) S.blocks.get(x).gone = Date.now(); retree(); emit('blocks', { gone: ids }); tell('remove', { id }); return ids.length; }
export async function undo() { await flush(); const r = await tell('undo'); return !!r?.ok; }
export function link(a, b) { const l = { id: 'tmp' + uid(), a, b, born: Date.now() }; S.links.set(l.id, l); emit('links'); api('link', { a, b }).then(r => { S.links.delete(l.id); if (!S.links.has(r.id)) S.links.set(r.id, { ...l, id: r.id }); emit('links', { rename: [l.id, r.id] }); }, e => { S.links.delete(l.id); emit('links'); emit('note', { text: e.message, bad: true }); }); return l; }
export function unlink(id) { const l = S.links.get(id); if (!l) return; l.gone = Date.now(); emit('links'); if (!id.startsWith('tmp')) tell('unlink', { id }); }
export const setting = patch => { for (const g of Object.keys(patch)) Object.assign(S.settings[g], patch[g]); emit('settings'); return tell('settings', { patch }); };

// ---- новости с сервера ----
export function listen() {
  const src = new EventSource('api/events'); let lost = false;
  src.onopen = () => { if (lost) { lost = false; emit('online'); load().catch(() => {}); } };
  src.onerror = () => { if (!lost) { lost = true; emit('offline'); } };
  src.onmessage = e => {
    const m = JSON.parse(e.data);
    if (m.type === 'patch') {
      if (m.map !== S.map.id) return;
      const fresh = [];
      for (const b of m.blocks) { const was = S.blocks.get(b.id); if (!was || (was.gone && !b.gone)) fresh.push(b.id); S.blocks.set(b.id, was ? Object.assign(was, { gone: undefined, cut: undefined }, b, pending.get(b.id)) : b); }
      for (const l of m.links) S.links.set(l.id, l);
      S.map.last = m.last; retree(); emit('blocks', { fresh, server: true, changed: m.blocks.map(b => b.id) }); if (m.links.length) emit('links');
    } else if (m.type === 'map') { const other = m.map.id !== S.map.id; takeMap(m.map); S.maps = m.maps; emit('map', { other }); }
    else if (m.type === 'ghosts') { if (m.map !== S.map.id) return; S.ghosts.set(m.id, m); emit('ghosts', m); }
    else if (m.type === 'maps') { S.maps = m.maps; S.map.name = m.maps.find(x => x.id === S.map.id)?.name || S.map.name; emit('maps'); }
    else if (m.type === 'settings') { S.settings = m.settings; emit('settings'); }
    else if (m.type === 'agent') { S.agent = m.agent; emit('agent'); }
    else if (m.type === 'rest') { S.rest = m.rest; emit('rest'); }
    else if (m.type === 'project') { S.map.project = m.project; emit('maps'); }
    else if (m.type === 'time') { const b = S.blocks.get(m.id); if (b) { b.ms = m.ms; emit('time', m); } }
    else if (m.type === 'got') emit('got', m.award);
    else if (m.type === 'note') emit('note', m);
    else if (m.type === 'rest-sound') emit('rest-sound');
  };
}
