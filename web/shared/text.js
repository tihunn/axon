// Правила для текста блоков. Одни и те же в окне и на сервере, без интернета и агентов.

export const norm = s => String(s ?? '').toLowerCase().replace(/ё/g, 'е')
  .replace(/[^0-9a-zа-я%+ -]+/g, ' ').replace(/\s+/g, ' ').trim();

const count = s => (String(s).match(/[\p{L}\p{N}]+/gu) || []).length;

const WHEN = /(^|[\s,;(—–])((?:так,?\s+)?чтобы|чтоб|до тех пор|пока|когда|если|until|so that|when|while|unless)(?=\s)/giu;

/** Где в задаче условие: [начало, конец] или null. Перенос строки отделяет его явно. */
export function findCond(text) {
  const s = String(text ?? '');
  const nl = s.indexOf('\n');
  if (nl > 0 && s.slice(nl).trim()) return [nl + 1, s.length];
  const stop = from => { const m = /[.!?…](?=\s)/.exec(s.slice(from)); return m ? from + m.index : s.length; };
  const found = [];
  for (const m of s.matchAll(WHEN)) {
    const at = m.index + m[1].length, before = count(s.slice(0, at));
    if (!before) {                                                     // «Когда игрок близко, бот бьёт»
      const c = s.indexOf(',', at);
      if (c > 0 && count(s.slice(at, c)) >= 2 && count(s.slice(c)) >= 2) return [at, c];
    } else if (before >= 2 && count(s.slice(at, stop(at))) >= 3) { found.push(at); break; }
  }
  const dash = / [—–] (?=\S)/.exec(s);
  if (dash && count(s.slice(0, dash.index)) >= 2 && count(s.slice(dash.index)) >= 2) found.push(dash.index + 3);
  if (!found.length) return null;
  const at = Math.min(...found);
  return [at, stop(at)];
}

/** Условие блока: заданное руками или найденное по словам. */
export function condOf(b) {
  const s = b.text || '';
  if (b.own) { if (!b.cond) return null; const i = s.indexOf(b.cond); return i < 0 ? null : [i, i + b.cond.length]; }
  if (b.cond) { const i = s.indexOf(b.cond); if (i >= 0) return [i, i + b.cond.length]; }
  return findCond(s);
}

/** Задача без условия: для дальнего вида. */
export function taskOf(b) {
  const c = condOf(b), s = b.text || '';
  return (c ? s.slice(0, c[0]) + s.slice(c[1]) : s).replace(/\s+/g, ' ').replace(/^[\s,;:—–-]+|[\s,;:—–-]+$/g, '');
}

const FILL = /^(?:(?:ну|короче|итак|вот|в общем|вообще|кажется|наверное|я думаю|думаю|ладно|эх|хм|кстати|а|и|но|да|о|ок|типо|типа|как бы|мне|нужно|надо|хочу)[\s,.:;—–-]+)+(?=\S)/iu;
const TAIL = /[\s,;:—–-]+$|\s(?:и|в|во|на|с|со|к|о|об|по|за|из|от|до|у|не|для|что|чтобы|как|а|но|или|если|когда|это|то|же|бы)$/iu;
const cap = s => s.charAt(0).toUpperCase() + s.slice(1);

/** Длинная запись → одна короткая фраза. */
export function gist(raw, max = 84) {
  const lines = String(raw ?? '').replace(/\r/g, '').replace(/[ \t]+/g, ' ').trim().split(/(?<=[.!?…])\s+|\n+/).map(s => s.trim()).filter(s => /[\p{L}\p{N}]/u.test(s));
  if (!lines.length) return '';
  let s = lines[0];
  for (let i = 1; i < lines.length && s.length < 14; i++) s += ' ' + lines[i];
  s = s.replace(/^[-*•\s]+(?:\[.\]\s*)?/, '').replace(FILL, '').trim() || s;
  if (s.length > max) {
    const head = s.slice(0, max + 1);
    let i = Math.max(...[', ', '; ', ' — ', ' - ', ': ', ' ('].map(x => head.lastIndexOf(x)));
    if (i < max * 0.42) i = head.lastIndexOf(' ');
    s = head.slice(0, i > 0 ? i : max);
    for (let p = ''; p !== s;) { p = s; s = s.replace(TAIL, ''); }
  }
  return cap(s.replace(/[.;,]+$/, ''));
}

/** Текст из пузыря: короткое остаётся фразой, длинное прячется под «Подробнее». */
export function fold(raw, max = 110) {
  const s = String(raw ?? '').replace(/\r/g, '').trim();
  return s.length <= max && s.split('\n').length <= 2 ? { text: s, more: '' } : { text: gist(s), more: s };
}

const SMALL = new Set(('и в во на с со к о об по за из от до у не для что как мой моя мои моё это то же бы а но или если когда чтобы пока так ещё уже все всё один одна одно новый новая новое новую новые новых новой самому сам нет да ли чтоб его её их ' +
  'сделать сделал делать проверить добавить нужно надо попробовать найти посмотреть начать закончить убрать поставить написать исправить поправить выбрать собрать открыть запустить хочу можно').split(' '));
/** Одно-два слова для дальнего вида. */
export function shortName(text, max = 15) {
  const words = String(text ?? '').replace(/[«»"“”().,!?:;]/g, ' ').split(/\s+/).filter(Boolean);
  const main = words.find(w => !SMALL.has(w.toLowerCase()) && /\p{L}{3,}|\d/u.test(w)) || words.find(w => /\p{L}{3,}/u.test(w)) || words[0] || '';
  let s = cap(main);
  const next = words[words.indexOf(main) + 1];
  if (next && !/^(и|в|на|с|к|о|по|за|из|от|до|у|не|для|что|как|чтобы|когда|пока|если)$/i.test(next) && (s + ' ' + next).length <= max) s += ' ' + next;
  return s.length > max ? s.slice(0, max - 1) + '…' : s;
}

// ---- похожесть ----
const LONG_END = /(остью|ость|ости|ениями|ения|ение|ению|ений|аться|иться|ться|тся|ыми|ими|ями|ами|ого|его|ому|ему|ая|яя|ое|ее|ые|ие|ый|ий|ой|ей|ых|их|ую|юю|ом|ем|ам|ям|ах|ях|ов|ев|ью|ья|ье|ия|ию|ии|а|я|о|е|и|ы|у|ю|ь)$/;
const RUN_AWAY = /([бвгджзклмнпрстфхцчшщ])[ое]([кцн])$/;             // подбородок — подбородка
export function stem(w) {
  if (w.length <= 3) return w;
  if (w.length <= 5) return w.replace(/[аяоеиыуюьй]$/, '').replace(RUN_AWAY, '$1$2');
  let cut = w.replace(LONG_END, '');
  if (cut.length < 3) cut = w.replace(/[аяоеиыуюьй]+$/, '');
  return (cut.length >= 3 ? cut : w.slice(0, 4)).replace(RUN_AWAY, '$1$2');
}
export const stems = s => new Set(norm(s).split(/[ -]/).filter(w => w.length > 2 && !SMALL.has(w)).map(stem));

/** Насколько два текста об одном: от 0 до 1. */
export function alike(a, b) {
  const A = a instanceof Set ? a : stems(a), B = b instanceof Set ? b : stems(b);
  if (!A.size || !B.size) return 0;
  let n = 0;
  for (const k of A) if (B.has(k)) n += k.length > 4 ? 1.3 : 1;
  return Math.min(1, n / Math.sqrt(A.size * B.size));
}
