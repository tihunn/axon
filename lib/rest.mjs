// Перерывы: когда напомнить и когда промолчать. Здесь только решения, без окон и часов — так их можно проверить.
//   глаза: каждые 20 минут, отдых 20 секунд; размяться: каждые 40 минут, отдых минута, заодно и глаза;
//   срок подошёл — ждём короткую паузу в работе, но не дольше трёх минут;
//   показали — ждём отдыха; не вышло — ещё раз через пять минут, и всё, до следующего круга;
//   навёл мышь на напоминание — видел, повторять не надо;
//   карта закрыта или свёрнута — отсчёт стоит, открыл снова — пошёл дальше с того же места.
export const LOOK = 20, WALK = 60, AWAY = 300, PAUSE = 3, DEFER = 180, REPEAT = 300;

export class Rest {
  constructor(conf) { this.conf = conf; this.reset(); this.paused = false; }          // conf() → { on, eyes, move } в минутах
  reset() { const c = this.conf(); this.eyes = c.eyes * 60; this.move = c.move * 60; this.wait = null; this.due = 0; }
  /** Человек отдохнул: глазам отсчёт заново всегда, ногам — если размялся. */
  #rested(kind) { const c = this.conf(); this.eyes = c.eyes * 60; if (kind === 'move') this.move = c.move * 60; this.wait = null; this.due = 0; }

  /** dt и idle в секундах, open — карта открыта и не свёрнута. Возвращает null, { show, kind } или { rested }. */
  tick(dt, idle, open = true) {
    const c = this.conf();
    if (!c.on || this.paused || !open) return null;
    if (this.eyes > c.eyes * 60) this.eyes = c.eyes * 60;                              // в настройках поставили короче
    if (this.move > c.move * 60) this.move = c.move * 60;
    if (idle >= AWAY) { const was = this.wait; this.reset(); return was ? { rested: was.kind } : null; }
    this.eyes -= dt; this.move -= dt;
    const w = this.wait;
    if (w) {
      w.t += dt;
      if (Math.min(idle, w.t) >= (w.kind === 'move' ? WALK : LOOK)) { this.#rested(w.kind); return { rested: w.kind }; }
      if (w.t < REPEAT) return null;
      if (w.seen || w.shown >= 2) {                                                    // видел или сказали дважды: хватит до следующего круга
        this.eyes = c.eyes * 60; if (w.kind === 'move') this.move = Math.min(c.move, c.eyes) * 60;
        this.wait = null; return null;
      }
      this.due += dt;
      if (idle < PAUSE && this.due < DEFER) return null;
      this.due = 0; w.shown = 2; w.t = 0;
      return { show: true, kind: w.kind, again: true };
    }
    const kind = this.move <= 0 ? 'move' : this.eyes <= 0 ? 'eyes' : null;
    if (!kind) return null;
    this.due += dt;
    if (idle < PAUSE && this.due < DEFER) return null;
    this.due = 0; this.wait = { kind, t: 0, shown: 1, seen: false };
    return { show: true, kind };
  }
  seen() { if (this.wait) this.wait.seen = true; }
  /** Что показать в углу: до чего ближе и сколько секунд осталось. */
  view(open = true) { const c = this.conf(), move = this.move <= this.eyes; return { on: c.on, kind: move ? 'move' : 'eyes', left: Math.max(0, Math.round(Math.min(this.eyes, this.move))), paused: this.paused, asleep: !open, waiting: !!this.wait }; }
}
