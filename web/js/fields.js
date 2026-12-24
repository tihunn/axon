// Поле для текста: прозрачное поле ввода поверх раскрашенной копии. Поэтому условие видно другим цветом прямо во время набора.
import { api } from './state.js';
import { el, emit } from './util.js';
import { icon } from './icons.js';
import { play } from './sound.js';

/** Текст блока кусками: задача и условие разного оттенка. */
export function phrase(text, cond) {
  if (!cond) return [el('span.task', {}, text)];
  return [cond[0] > 0 && el('span.task', {}, text.slice(0, cond[0])), el('span.cond', {}, text.slice(...cond)), cond[1] < text.length && el('span.task', {}, text.slice(cond[1]))].filter(Boolean);
}

/** cond(текст) → [начало, конец] или null. input(текст), enter(событие) → true, если Enter уже обработан. */
export function field({ value = '', cond, placeholder = '', input, enter, escape, blur, focus, pics, label, cls = '' }) {
  const mirror = el('div.mirror', { 'aria-hidden': 'true' });
  const ta = el('textarea', { rows: 1, spellcheck: false, autocomplete: 'off', value, 'aria-label': label || placeholder,
    oninput: () => { paint(); input?.(ta.value); }, onfocus: () => focus?.(), onblur: () => blur?.(),
    onkeydown: e => {
      if (e.isComposing) return;
      if (e.key === 'Enter' && enter?.(e)) { e.preventDefault(); return; }
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); escape ? escape() : ta.blur(); }
    },
    onpaste: e => { const f = [...(e.clipboardData?.files || [])].filter(x => x.type.startsWith('image/')); if (f.length && pics) { e.preventDefault(); upload(f).then(pics); } } });
  const box = el('div.field' + (cls ? '.' + cls : ''), {}, mirror, ta);
  const paint = () => { const s = ta.value; mirror.replaceChildren(...(s ? phrase(s, cond?.(s)) : [el('span.ph', {}, placeholder)]), '\u200b'); };
  paint();
  return { el: box, ta, mirror, paint, get value() { return ta.value; }, set value(v) { if (v !== ta.value) { const a = ta.selectionStart, b = ta.selectionEnd; ta.value = v; if (document.activeElement === ta) ta.setSelectionRange(Math.min(a, v.length), Math.min(b, v.length)); } paint(); } };
}
/** Где на экране стоит кусок текста поля: по раскрашенной копии. */
export function rectOf(f, from, to) {
  const r = document.createRange(), walk = document.createTreeWalker(f.mirror, NodeFilter.SHOW_TEXT); let i = 0, a = null, b = null;
  for (let n; (n = walk.nextNode());) { const len = n.data.length; if (!a && from <= i + len) a = [n, from - i]; if (to <= i + len) { b = [n, to - i]; break; } i += len; }
  if (!a || !b) return f.el.getBoundingClientRect();
  r.setStart(...a); r.setEnd(...b); return r.getBoundingClientRect();
}

// ---------------------------------------------------------------- картинки
/** Большие снимки ужимаются до 2000 точек: читать легче, места меньше. */
async function shrink(file) {
  if (file.type === 'image/gif' || !/^image\//.test(file.type)) return file;
  const bmp = await createImageBitmap(file).catch(() => null); if (!bmp) return file;
  const k = Math.min(1, 2000 / Math.max(bmp.width, bmp.height)); if (k === 1 && file.size < 1.5e6 && /png|jpeg|webp/.test(file.type)) return file;
  const c = new OffscreenCanvas(Math.round(bmp.width * k), Math.round(bmp.height * k)); c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  return c.convertToBlob({ type: 'image/webp', quality: 0.9 });
}
export async function upload(files) {
  const out = [];
  for (const f of files) try { out.push((await api('pic', await shrink(f), true)).id); } catch (e) { emit('note', { text: e.message, bad: true }); }
  if (out.length) play('drop');
  return out;
}
export function choose(done) { const i = el('input', { type: 'file', accept: 'image/*', multiple: true, onchange: () => upload([...i.files]).then(done) }); i.click(); }
export function thumbs(ids, remove) {
  return ids.map(id => el('span.thumb', {}, el('button', { 'aria-label': 'Открыть картинку', onclick: e => { e.stopPropagation(); look(id); } }, el('img', { src: 'pic/' + id, alt: '', draggable: false, loading: 'lazy', decoding: 'async' })),
    remove && el('button.x', { 'aria-label': 'Убрать картинку', title: 'Убрать', onclick: e => { e.stopPropagation(); remove(id); } }, icon('x', 12))));
}
export function look(id) {
  const d = el('dialog.look', { 'aria-label': 'Картинка', onclick: () => d.close(), onclose: () => d.remove() }, el('img', { src: 'pic/' + id, alt: '' }));
  document.body.append(d); d.showModal();
}
