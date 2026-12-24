// Подключение по ключу. Два вида обмена: общий (его понимают OpenAI, OpenRouter, Gemini, DeepSeek, Ollama, LM Studio) и свой у Anthropic.
import fs from 'node:fs';
import { fail, guard } from './base.mjs';

export const PRESETS = [
  { key: 'anthropic', title: 'Anthropic', kind: 'anthropic', url: 'https://api.anthropic.com/v1', model: 'claude-opus-5-6' },
  { key: 'openai', title: 'OpenAI', kind: 'openai', url: 'https://api.openai.com/v1' },
  { key: 'gemini', title: 'Gemini', kind: 'openai', url: 'https://generativelanguage.googleapis.com/v1beta/openai' },
  { key: 'openrouter', title: 'OpenRouter', kind: 'openai', url: 'https://openrouter.ai/api/v1' },
  { key: 'deepseek', title: 'DeepSeek', kind: 'openai', url: 'https://api.deepseek.com/v1' },
  { key: 'ollama', title: 'Ollama на этом компьютере', kind: 'openai', url: 'http://127.0.0.1:11434/v1', free: true },
  { key: 'lmstudio', title: 'LM Studio на этом компьютере', kind: 'openai', url: 'http://127.0.0.1:1234/v1', free: true },
];
const LOCAL = /^(localhost|\[::1\]|127(\.\d+){3}|10(\.\d+){3}|192\.168(\.\d+){2}|172\.(1[6-9]|2\d|3[01])(\.\d+){2})$/;
/** Ключ нельзя отправлять открытым текстом в интернет: http только для своей сети. */
export const safeUrl = u => { try { const x = new URL(u); return x.protocol === 'https:' || (x.protocol === 'http:' && LOCAL.test(x.hostname)); } catch { return false; } };

const why = (status, body) => {
  let m = ''; try { const j = JSON.parse(body); m = j.error?.message || j.message || ''; } catch { m = body.slice(0, 160); }
  if (status === 401 || status === 403) return fail('auth', 'Ключ не подошёл');
  if (status === 404) return fail('fail', `Нет такого адреса или модели${m ? ': ' + m.slice(0, 140) : ''}`);
  if (status === 429) return fail('limit', 'Лимит или деньги на счёте закончились');
  return fail(status === 400 ? 'form' : 'fail', `Ответ ${status}${m ? ': ' + m.slice(0, 180) : ''}`);
};
const net = e => (e.code ? e : e.name === 'AbortError' ? fail('stop', 'остановлено') : fail('down', 'Адрес не отвечает'));

/** Строки `data: …` из потока. */
async function* events(body) {
  const dec = new TextDecoder(); let buf = '';
  for await (const chunk of body) {
    buf += dec.decode(chunk, { stream: true });
    let i; while ((i = buf.indexOf('\n')) >= 0) { const l = buf.slice(0, i).trim(); buf = buf.slice(i + 1); if (l.startsWith('data:')) { const d = l.slice(5).trim(); if (d && d !== '[DONE]') { let j; try { j = JSON.parse(d); } catch { continue; } yield j; } } }
  }
}

export class Api {
  name = 'api'; title = 'По ключу'; pics = true; canLogin = false;
  constructor(conf) { this.conf = conf; }                              // () => { url, kind, model, key }
  #head(c) { return c.kind === 'anthropic' ? { 'x-api-key': c.key || '', 'anthropic-version': '2026-10-21' } : c.key ? { authorization: `Bearer ${c.key}` } : {}; }
  #base(c) { return String(c.url || '').replace(/\/+$/, ''); }

  /** Проверка бесплатная: просим список моделей. */
  async ready() {
    const c = this.conf();
    this.title = PRESETS.find(p => p.url === this.#base(c))?.title || 'По ключу';
    if (!c.url) return { ok: false, found: false, why: 'адрес не задан' };
    if (!safeUrl(c.url)) return { ok: false, found: false, why: 'адрес должен начинаться с https' };
    try {
      const r = await fetch(this.#base(c) + '/models', { headers: this.#head(c), signal: AbortSignal.timeout(12000) });
      if (!r.ok) throw why(r.status, await r.text());
      const j = await r.json().catch(() => ({}));
      this.models = (j.data || j.models || []).map(m => String(m.id || m.name || '').replace(/^models\//, '')).filter(Boolean).slice(0, 400);
      if (!c.model) return { ok: false, found: true, why: 'выбери модель' };
      return { ok: true, found: true, why: '' };
    } catch (e) { return { ok: false, found: true, why: (e.name === 'TimeoutError' ? 'долго не отвечает' : net(e).message) }; }
  }
  run(q) { const c = this.conf(); return c.kind === 'anthropic' ? this.#anthropic(c, q) : this.#openai(c, q); }

  async #stream(url, head, bodies, signal, eat) {
    const stop = new AbortController();
    return new Promise((res, rej) => {
      let text = '';
      const g = guard({ signal, onStop: e => { stop.abort(); e ? rej(e) : res(text); } });
      (async () => {
        let r;
        for (const [i, body] of bodies.entries()) {                    // второй заход — без добавок, которых модель может не знать
          r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', ...head(i) }, body: JSON.stringify(body), signal: stop.signal });
          g.tick();
          if (r.status !== 400 || i === bodies.length - 1) break;
          await r.text();
        }
        if (!r.ok) throw why(r.status, await r.text());
        for await (const j of events(r.body)) { g.tick(); text += eat(j) || ''; }
        g.stop();
      })().catch(e => g.stop(net(e)));
    });
  }

  #openai(c, { system, prompt, images = [], onText, signal }) {
    const content = images.length ? [{ type: 'text', text: prompt }, ...images.map(i => ({ type: 'image_url', image_url: { url: `data:${i.type};base64,${fs.readFileSync(i.file, 'base64')}` } }))] : prompt;
    return this.#stream(this.#base(c) + '/chat/completions', () => this.#head(c), [{ model: c.model, stream: true, messages: [{ role: 'system', content: system }, { role: 'user', content }] }], signal, j => {
      if (j.error) throw fail('fail', String(j.error.message || 'ошибка').slice(0, 180));
      const s = j.choices?.[0]?.delta?.content; if (s) onText?.(s); return s;
    });
  }

  #anthropic(c, { system, prompt, effort, images = [], onText, signal }) {
    const base = { model: c.model, max_tokens: 16000, stream: true, system, messages: [{ role: 'user', content: [{ type: 'text', text: prompt }, ...images.map(i => ({ type: 'image', source: { type: 'base64', media_type: i.type, data: fs.readFileSync(i.file, 'base64') } }))] }] };
    // отказ проверки безопасности сервер сам повторит на другой модели
    return this.#stream(this.#base(c) + '/messages', i => ({ ...this.#head(c), ...(i ? {} : { 'anthropic-beta': 'server-side-fallback-2026-07-01' }) }), [{ ...base, output_config: { effort }, fallbacks: 'default' }, base], signal, j => {
      if (j.type === 'error') throw fail(j.error?.type === 'overloaded_error' ? 'limit' : 'fail', j.error?.type === 'overloaded_error' ? 'Сервер перегружен, попробуй ещё раз' : String(j.error?.message || 'ошибка').slice(0, 180));
      if (j.type === 'message_delta' && j.delta?.stop_reason === 'refusal') throw fail('refusal', 'Модель отказалась отвечать на это');
      if (j.type === 'message_delta' && j.delta?.stop_reason === 'max_tokens') throw fail('fail', 'Ответ не поместился');
      const s = j.type === 'content_block_delta' && j.delta?.type === 'text_delta' ? j.delta.text : ''; if (s) onText?.(s); return s;
    });
  }
  close() {} kill() {}
}
