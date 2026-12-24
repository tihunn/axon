// Настройки: одна полка справа. Каждая строка — одно решение, всё применяется сразу.
import { S, api, setting, tell } from './state.js';
import { el, emit, on, plural } from './util.js';
import { icon } from './icons.js';
import { SOUNDS, play } from './sound.js';

let box = null, tab = null; const openGroups = new Set(['maps']);
export function close() { if (!box) return; box.classList.add('gone'); const b = box; box = null; setTimeout(() => b.remove(), 200); }
export const escape = () => { if (!box) return false; close(); return true; };
addEventListener('pointerdown', e => { if (box && !box.contains(e.target) && !e.target.closest('#corner, .pop, dialog, #notes')) close(); }, true);

// ---------------------------------------------------------------- кирпичики
const row = (name, control, about) => el('label.set', {}, el('span', {}, name, about && el('small', {}, about)), control);
const flip = (group, key, after) => { const i = el('input.flip', { type: 'checkbox', role: 'switch', checked: S.settings[group][key], onchange: () => { setting({ [group]: { [key]: i.checked } }); after?.(i.checked); } }); return i; };
const pickOne = (group, key, opts, after) => el('div.seg', { role: 'radiogroup' }, ...opts.map(([v, name]) => el('button', { role: 'radio', 'aria-checked': String(S.settings[group][key] === v), onclick: () => { setting({ [group]: { [key]: v } }); after?.(v); draw(); } }, name)));
const num = (group, key, min, max, unit) => el('span.num', {}, el('input', { type: 'number', min, max, value: S.settings[group][key], 'aria-label': unit, onchange: e => { const v = Math.round(Math.max(min, Math.min(max, +e.target.value || min))); e.target.value = v; setting({ [group]: { [key]: v } }); } }), unit);
const group = (id, name, ...kids) => { const d = el('details.group', { open: openGroups.has(id) }, el('summary', {}, name, icon('down', 15)), el('div', {}, ...kids)); d.addEventListener('toggle', e => e.target === d && (d.open ? openGroups.add(id) : openGroups.delete(id))); return d; };
const say = e => emit('note', { text: e.message, bad: true });

// ---------------------------------------------------------------- карты
const editing = { id: null };
function maps() {
  const list = [...S.maps].sort((a, b) => a.born - b.born).map(m => editing.id === m.id
    ? el('div.map', {}, el('input', { type: 'text', value: m.name, maxLength: 60, 'aria-label': 'Название карты', onkeydown: e => { if (e.key === 'Enter') e.target.blur(); if (e.key === 'Escape') { e.stopPropagation(); editing.id = null; draw(); } }, onblur: e => { if (editing.id !== m.id) return; editing.id = null; const v = e.target.value.trim(); if (v && v !== m.name) tell('maprename', { id: m.id, name: v }); else draw(); } }))
    : el('div.map' + (m.id === S.map.id ? '.on' : ''), {}, el('button.name', { onclick: () => m.id !== S.map.id && tell('mapopen', { id: m.id }) }, el('span', {}, m.name), el('small', {}, `${m.id === S.map.id ? S.tree.size : m.count} ${plural(m.id === S.map.id ? S.tree.size : m.count, 'блок', 'блока', 'блоков')}`)),
      el('button.ib', { title: 'Переименовать', 'aria-label': 'Переименовать', onclick: () => { editing.id = m.id; draw(); box.querySelector('.map input')?.select(); } }, icon('pencil', 15)),
      el('button.ib', { title: 'Удалить карту', 'aria-label': 'Удалить карту', onclick: () => tell('mapdrop', { id: m.id }).then(r => r && emit('note', { text: `Карта «${m.name}» убрана`, act: { name: 'Вернуть', run: () => tell('mapundrop') } })) }, icon('trash', 15))));
  return group('maps', 'Карты', ...list, el('button.wide', { onclick: () => tell('mapnew', { name: `Карта ${S.maps.length + 1}` }) }, icon('plus', 16), 'Новая карта'));
}
// ---------------------------------------------------------------- агент
const WHO = { auto: 'Сам выберет', claude: 'Claude', codex: 'Codex', api: 'По ключу', cli: 'Своя команда' };
let keyOpen = false;
function agent() {
  const a = S.agent || { all: {} }, c = S.settings.agent, h = a.all[c.use];
  const state = a.logging ? 'Жду, пока закончишь вход в открывшемся окне' : a.checking && !a.now ? 'Проверяю…' : a.now ? `Работает: ${a.title}` : 'Агент не подключён. Варианты пока берутся из готового набора';
  const kids = [el('p.state' + (a.now ? '.ok' : ''), {}, state), el('div.seg.wrap', { role: 'radiogroup', 'aria-label': 'Кто помогает' }, ...Object.entries(WHO).map(([k, n]) => el('button', { role: 'radio', 'aria-checked': String(c.use === k), onclick: () => { setting({ agent: { use: k } }); draw(); } }, n)))];
  const who = c.use === 'auto' ? ['claude', 'codex'] : ['codex', 'claude'].includes(c.use) ? [c.use] : [];
  for (const k of who) { const x = a.all[k]; if (x) kids.push(el('div.line', {}, el('span', {}, x.title, el('small', {}, x.ok ? 'подключён' : x.why || 'не найден')), !x.ok && x.found && x.canLogin && el('button.do', { disabled: a.logging === k, onclick: () => api('login', { name: k }).catch(say) }, a.logging === k ? 'Жду…' : 'Войти'))); }
  if (c.use === 'cli') kids.push(el('label.stack', {}, 'Команда. Просьба приходит ей на вход, ответ читается с выхода', el('input', { type: 'text', value: c.command, placeholder: 'gemini -p', spellcheck: false, onchange: e => setting({ agent: { command: e.target.value.trim() } }) })), h && !h.ok && el('p.dim', {}, h.why));
  if (c.use === 'api') {
    const set = p => setting({ agent: p });
    kids.push(el('div.seg.wrap', {}, ...(a.presets || []).map(p => el('button', { 'aria-checked': String(c.apiUrl === p.url), role: 'radio', onclick: () => { set({ apiUrl: p.url, apiKind: p.kind, apiModel: p.model || '' }); draw(); } }, p.title.split(' на ')[0]))),
      el('label.stack', {}, 'Адрес', el('input', { type: 'text', value: c.apiUrl, placeholder: 'https://…/v1', spellcheck: false, onchange: e => { set({ apiUrl: e.target.value.trim(), apiKind: /anthropic/i.test(e.target.value) ? 'anthropic' : 'openai' }); draw(); } })),
      el('label.stack', {}, 'Модель', el('input', { type: 'text', value: c.apiModel, spellcheck: false, list: null, onchange: e => set({ apiModel: e.target.value.trim() }) }), a.models?.length > 0 && el('div.models', {}, ...a.models.slice(0, 40).map(m => el('button', { onclick: () => { set({ apiModel: m }); draw(); } }, m)))),
      a.hasKey && !keyOpen ? el('div.line', {}, el('span', {}, 'Ключ сохранён', el('small', {}, 'зашифрован для этой учётной записи Windows')), el('button.do', { onclick: () => { keyOpen = true; draw(); } }, 'Заменить'))
        : el('form.stack', { onsubmit: e => { e.preventDefault(); const f = e.target.elements.key, v = f.value.trim(); f.value = ''; keyOpen = false; api('key', { url: c.apiUrl, key: v }).then(() => draw(), say); } }, el('label', {}, 'Ключ', el('input', { type: 'password', name: 'key', autocomplete: 'off', placeholder: a.hasKey ? 'пусто — убрать ключ' : 'для своей программы на этом компьютере не нужен' })), el('button.do', { type: 'submit' }, 'Сохранить')),
      h && !h.ok && h.why && el('p.dim', {}, h.why));
  }
  if (c.use === 'claude' || (c.use === 'auto' && a.now === 'claude')) kids.push(el('label.stack', {}, 'Модель Claude', el('input', { type: 'text', value: c.claudeModel, spellcheck: false, onchange: e => setting({ agent: { claudeModel: e.target.value.trim() } }) })));
  kids.push(row('Готовить варианты заранее', flip('agent', 'prepare'), 'Кубик отвечает сразу. Когда подписки осталось меньше половины, перестаёт'),
    el('label.stack', {}, 'Папка проекта с git: агент увидит последние записи', el('input', { type: 'text', value: S.map.project || '', placeholder: 'D:\\проект', spellcheck: false, onchange: e => api('project', { path: e.target.value }).catch(x => { say(x); e.target.value = S.map.project || ''; }) })),
    el('button.wide', { onclick: () => api('check').catch(say) }, icon('refresh', 16), a.checking ? 'Проверяю…' : 'Проверить снова'));
  return group('agent', 'Агент', ...kids);
}
// ---------------------------------------------------------------- звук
function sound() {
  const list = Object.entries(SOUNDS).filter(([, s]) => s[2]).map(([k, [n, , name]]) => { const pin = S.settings.pick[k] || 0; return el('div.tune', {}, el('button.ib', { title: 'Послушать', 'aria-label': `Послушать: ${name}`, onclick: () => play(k, { force: true }) }, icon('play', 14)), el('span', {}, name), el('div.seg', {}, ...[...Array(n + 1).keys()].map(i => el('button', { title: i ? `Всегда вариант ${i}` : 'Каждый раз разный', 'aria-checked': String(pin === i), role: 'radio', onclick: () => { setting({ pick: { [k]: i } }); if (i) play(k, { which: i, force: true }); draw(); } }, i || 'разные')))); });
  const each = el('details.more', { open: openGroups.has('each') }, el('summary', {}, 'Послушать и выбрать каждый', icon('down', 15)), el('div', {}, ...list)); each.addEventListener('toggle', e => { e.stopPropagation(); each.open ? openGroups.add('each') : openGroups.delete('each'); });
  return group('sound', 'Звук', row('Звуки', flip('sound', 'on')), row('Громкость', el('input', { type: 'range', min: 0, max: 100, value: S.settings.sound.volume, oninput: e => { S.settings.sound.volume = +e.target.value; }, onchange: e => { setting({ sound: { volume: +e.target.value } }); play('done', { force: true }); } })), each);
}

function draw() {
  if (!box) return;
  const top = box.scrollTop, v = 'view';
  box.replaceChildren(el('header', {}, el('h2', {}, 'Настройки'), el('button.ib', { title: 'Закрыть', 'aria-label': 'Закрыть', onclick: close }, icon('x', 18))),
    maps(),
    group('view', 'Вид', row('Плетёные нити', flip(v, 'braid')), row('Цвет нитей', pickOne(v, 'tint', [['auto', 'когда много'], ['always', 'всегда'], ['never', 'нет']])), row('Фон веток', flip(v, 'regions'), 'Когда веток больше одной'), row('Названия веток', flip(v, 'names')),
      row('Цепочка сверху', pickOne(v, 'chain', [['auto', 'длинная'], ['always', 'всегда'], ['never', 'нет']])), row('Карта растёт', pickOne(v, 'side', [['right', 'вправо'], ['left', 'влево']])), row('Похожие блоки', flip(v, 'related'), 'Тонкие нити к тому, что напоминает открытый блок'), row('Счётчики и время', flip(v, 'counters')), row('«Как промпт» в меню блока', flip(v, 'asPrompt'), 'Копирует задачу со всей цепочкой: вставить в чат агенту')),
    group('fun', 'Пузыри и ачивки', row('Новый блок вылетает как', pickOne('bubble', 'kind', [['soap', 'пузырь'], ['balloon', 'шар'], ['mix', 'по-разному']])), row('Большие ачивки посреди экрана', flip('award', 'center')), row('Простые ачивки в углу', flip('award', 'corner')), el('button.wide', { onclick: () => { close(); emit('awards'); } }, icon('medal', 16), 'Все ачивки')),
    sound(),
    group('rest', 'Перерывы', row('Напоминать', flip('rest', 'on'), 'Считает, только пока окно открыто и не свёрнуто'), row('Посмотреть вдаль', num('rest', 'eyes', 5, 180, 'мин')), row('Встать и пройтись', num('rest', 'move', 10, 240, 'мин')), row('Время в углу', flip('rest', 'clock')), row('Тихий звук', flip('rest', 'sound')), el('button.wide', { onclick: () => api('rest', { act: 'try' }).catch(say) }, icon('eye', 16), 'Показать напоминание'), el('p.dim', {}, 'Наведи на него мышь: оно исчезнет и больше не повторится.')),
    agent(),
    group('data', 'Данные', el('p.dim', {}, 'Карты лежат на этом компьютере, отдельно от программы.'), el('button.wide', { onclick: () => tell('folder') }, icon('folder', 16), 'Открыть папку'), el('button.wide', { onclick: () => { setting({ guide: { on: true, done: [] } }); close(); emit('guide-again'); } }, icon('refresh', 16), 'Показать подсказки снова')));
  box.scrollTop = top;
}
on('settings-open', () => { if (box) return close(); box = el('aside#settings', { 'aria-label': 'Настройки' }); draw(); document.body.append(box); api('check').catch(() => {}); });
const busy = () => box?.contains(document.activeElement) && /^(text|password|number)$/.test(document.activeElement.type);
for (const e of ['agent', 'maps', 'map']) on(e, () => { if (!busy()) draw(); });
export { tab };
