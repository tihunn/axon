// Ачивки: за что, как называется и насколько это трудно. Трудность решает, где показать: 3 — посреди экрана, 1 и 2 — в углу.
export const AWARDS = [
  // первые шаги
  { key: 'first', tier: 1, icon: 'pencil', title: 'Первая мысль', text: 'Записан первый блок', of: s => [s.blocks, 1] },
  { key: 'thread', tier: 1, icon: 'thread', title: 'Первая нить', text: 'Из блока вырос другой', of: s => [s.threads, 1] },
  { key: 'done1', tier: 1, icon: 'done', title: 'Есть', text: 'Первое «Готово»', of: s => [s.done, 1] },
  { key: 'bad1', tier: 1, icon: 'bad', title: 'Честно', text: 'Первое «Криво»', of: s => [s.bad, 1] },
  { key: 'stuck1', tier: 1, icon: 'stuck', title: 'Заминка', text: 'Первое «Застрял»', of: s => [s.stuck, 1] },
  { key: 'wrong1', tier: 1, icon: 'wrong', title: 'Разворот', text: 'Первое «Не туда»', of: s => [s.wrong, 1] },
  { key: 'link1', tier: 1, icon: 'link', title: 'Мостик', text: 'Два блока связаны вручную', of: s => [s.links, 1] },
  { key: 'pic1', tier: 1, icon: 'photo', title: 'Видно сразу', text: 'Первая картинка на карте', of: s => [s.pics, 1] },
  { key: 'paint1', tier: 1, icon: 'palette', title: 'Свой цвет', text: 'Блок покрашен', of: s => [s.painted, 1] },
  { key: 'map2', tier: 1, icon: 'map', title: 'Новая земля', text: 'Вторая карта', of: s => [s.maps, 2] },
  { key: 'rest1', tier: 1, icon: 'eye', title: 'Дальний взгляд', text: 'Первый перерыв', of: s => [s.rests, 1] },
  // втянулся
  { key: 'th25', tier: 2, icon: 'thread', title: 'Клубок', text: '25 нитей', of: s => [s.threads, 25] },
  { key: 'done10', tier: 2, icon: 'done', title: 'Десятка', text: '10 раз «Готово»', of: s => [s.done, 10] },
  { key: 'fixed1', tier: 2, icon: 'wrench', title: 'Выправил', text: '«Криво» стало «Готово»', of: s => [s.fixed, 1] },
  { key: 'freed1', tier: 2, icon: 'key', title: 'Отпустило', text: 'Из «Застрял» нашёлся выход', of: s => [s.freed, 1] },
  { key: 'wide5', tier: 2, icon: 'branch', title: 'Веер', text: 'Пять нитей из одного блока', of: s => [s.wide, 5] },
  { key: 'deep6', tier: 2, icon: 'steps', title: 'Вглубь', text: 'Цепочка из шести блоков', of: s => [s.deep, 6] },
  { key: 'days7', tier: 2, icon: 'calendar', title: 'Семь дней', text: 'Семь разных дней с картой', of: s => [s.days, 7] },
  { key: 'link10', tier: 2, icon: 'link', title: 'Перекрёсток', text: '10 связей вручную', of: s => [s.links, 10] },
  // трудные
  { key: 'th100', tier: 3, icon: 'thread', title: 'Сто нитей', text: 'Карта держится на сотне связей', of: s => [s.threads, 100] },
  { key: 'done50', tier: 3, icon: 'done', title: 'Полсотни', text: '50 раз «Готово»', of: s => [s.done, 50] },
  { key: 'fixed10', tier: 3, icon: 'wrench', title: 'Мастер', text: '10 раз «Криво» стало «Готово»', of: s => [s.fixed, 10] },
  { key: 'deep12', tier: 3, icon: 'steps', title: 'Длинная нить', text: 'Цепочка из 12 блоков', of: s => [s.deep, 12] },
  { key: 'wrong10', tier: 3, icon: 'wrong', title: 'Опыт', text: '10 разворотов, и всё ещё в пути', of: s => [s.wrong, 10] },
  { key: 'days30', tier: 3, icon: 'calendar', title: 'Тридцать дней', text: '30 разных дней с картой', of: s => [s.days, 30] },
  { key: 'th500', tier: 3, icon: 'neuron', title: 'Нервная система', text: '500 нитей', of: s => [s.threads, 500] },
  { key: 'done250', tier: 3, icon: 'star', title: 'Всё идёт', text: '250 раз «Готово»', of: s => [s.done, 250] },
];
const MAX = new Set(['deep', 'wide']);

/** Числа всех карт вместе: по длине цепочки берётся лучшая карта, остальное складывается. */
export function total(sums, { days = 0, maps = 0, rests = 0 } = {}) {
  const out = { days, maps, rests };
  for (const s of sums) for (const [k, v] of Object.entries(s)) out[k] = MAX.has(k) ? Math.max(out[k] || 0, v) : (out[k] || 0) + v;
  for (const k of ['blocks', 'threads', 'links', 'done', 'bad', 'stuck', 'wrong', 'fixed', 'freed', 'pics', 'painted', 'deep', 'wide', 'ms']) out[k] ||= 0;
  return out;
}
/** Что открылось сейчас. Полученное не отбирается. */
export function check(got, s, now = Date.now()) {
  const fresh = [];
  for (const a of AWARDS) { const [n, need] = a.of(s); if (!got[a.key] && n >= need) { got[a.key] = now; fresh.push(a); } }
  return fresh;
}
export const view = ({ key, tier, icon, title, text }) => ({ key, tier, icon, title, text });
export const board = (got, s) => AWARDS.map(a => { const [n, need] = a.of(s); return { ...view(a), at: got[a.key] || 0, n: Math.min(n, need), need }; });
