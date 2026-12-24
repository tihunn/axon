// Карта как дерево: дети, цепочка, закрыта ли задача. Одни и те же правила в окне и на сервере.
const early = (a, b) => a.born - b.born || (a.id < b.id ? -1 : 1);

export function treeOf(blocks) {
  const by = new Map(), kids = new Map(), memo = new Map();
  for (const b of blocks) if (!b.gone) by.set(b.id, b);
  for (const b of by.values()) {
    const p = by.has(b.parent) ? b.parent : null;
    if (!kids.has(p)) kids.set(p, []);
    kids.get(p).push(b);
  }
  for (const l of kids.values()) l.sort(early);
  const childrenOf = id => kids.get(id) || [];
  const chain = id => { const out = [], seen = new Set(); for (let b = by.get(id); b && !seen.has(b.id); b = by.get(b.parent)) { out.unshift(b); seen.add(b.id); } return out; };
  const below = id => { const out = [], go = x => { for (const k of childrenOf(x)) { out.push(k); go(k.id); } }; go(id); return out; };
  /** Закрыта: есть «Готово» и нет недоделанного «Криво», «Застрял» или нового захода. */
  const closed = id => {
    if (memo.has(id)) return memo.get(id);
    memo.set(id, false);                                               // защита от кольца
    const b = by.get(id), ks = childrenOf(id).filter(k => !k.cut);
    const open = ks.filter(k => k.mark && k.mark !== 'done'), next = ks.filter(k => !k.mark);
    let yes = b.mark === 'done' || ks.some(k => k.mark === 'done') || open.length > 0;
    if (!yes && b.mark && next.length) yes = next.every(k => closed(k.id));   // исправляли отдельными задачами
    yes = !!b.cut || (yes && open.every(k => closed(k.id)));
    memo.set(id, yes);
    return yes;
  };
  return { by, roots: childrenOf(null), childrenOf, chain, below, closed, get: id => by.get(id), size: by.size };
}
