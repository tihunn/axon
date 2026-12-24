// Кто где стоит. Ветки идут сверху вниз, внутри ветки дерево растёт в сторону. У каждой семьи своя полоса, поэтому блоки не налезают.
export const GAP = { x: 108, y: 14, family: 30, branch: 84 };
const ORDER = { done: 0, bad: 1, stuck: 2, wrong: 3 };
/** Порядок в столбике повторяет порядок кнопок: нити от кнопок к блокам не перекрещиваются. Следующие задачи — ниже. */
export const order = (a, b) => (ORDER[a.mark] ?? 4) - (ORDER[b.mark] ?? 4) || a.born - b.born || (a.id < b.id ? -1 : 1);

/** roots — ключи веток, kids(key) — ключи детей, size(key) — { w, h }. Возвращает место каждого: x — ближний к родителю край, y — середина. */
export function place(roots, kids, size, dir = 1) {
  const at = new Map(), band = new Map();
  const gaps = list => list.map((k, i) => (i ? (kids(k).length || kids(list[i - 1]).length ? GAP.family : GAP.y) : 0));
  const measure = k => { const list = kids(k), g = gaps(list); let sum = 0; list.forEach((c, i) => { sum += measure(c) + g[i]; }); const all = Math.max(size(k).h, sum); band.set(k, [all, sum]); return all; };
  const put = (k, x, y, root) => {
    at.set(k, { x, y, root });
    const list = kids(k), g = gaps(list); let top = y - band.get(k)[1] / 2;
    list.forEach((c, i) => { const h = band.get(c)[0]; top += g[i]; put(c, x + dir * (size(k).w + GAP.x), top + h / 2, root); top += h; });
  };
  let top = 0;
  for (const r of roots) { const h = measure(r); put(r, 0, top + h / 2, r); top += h + GAP.branch; }
  return at;
}
