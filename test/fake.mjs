// Ненастоящий агент для проверок: отвечает сразу, предсказуемо и без сети.
const wait = ms => new Promise(r => setTimeout(r, ms));
const speed = Number(process.env.AXON_FAKE_MS ?? 5);
let n = 0;
export default class Fake {
  constructor() { this.name = 'fake'; this.title = 'Проверочный'; this.pics = true; this.calls = []; this.limits = null; }
  async ready() { return process.env.AXON_FAKE_OFF === '1' ? { ok: false, found: true, why: 'выключен для проверки' } : { ok: true, found: true, why: '' }; }
  async run({ prompt, images = [], onText, signal }) {
    this.calls.push({ prompt, images });
    const k = ++n, ask = /<просьба>\n([\s\S]*?)\n<\/просьба>/.exec(prompt)?.[1] || '';
    if (/УПАДИ/.test(prompt)) throw Object.assign(new Error('Лимит подписки на сейчас закончился'), { code: 'limit' });
    const lines = /Сложи запись/.test(prompt)
      ? [{ t: 'Поставить доски длиннее, чтобы не было щелей', c: 'чтобы не было щелей' }, ...(/и ещё/.test(prompt) ? [{ t: 'Покрасить стенки, чтобы не сохли', c: 'чтобы не сохли' }] : [])]
      : [{ t: `${ask ? ask.slice(0, 20) + ': ' : ''}Быстрый шаг ${k}, пока не стемнело`, c: 'пока не стемнело' }, { t: `Главный шаг ${k} — видно на снимке`, c: 'видно на снимке' }, { t: `Странный шаг ${k} за 5 минут`, c: 'за 5 минут' }];
    for (const l of ['```json', ...lines.map(x => JSON.stringify(x)), '```']) {
      if (signal?.aborted) throw Object.assign(new Error('стоп'), { code: 'stop' });
      if (speed) await wait(speed);
      onText(l.slice(0, 9)); onText(l.slice(9) + '\n');
    }
  }
}
