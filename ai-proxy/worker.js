// Сервер-посередник між відкритим сайтом FoodFrame і Claude API.
// Приймає лише три відомі завдання, сам складає запит до моделі й обмежує кількість звернень.
// Ключ API зберігається тільки в секреті ANTHROPIC_API_KEY, у коді його немає.
import { DurableObject } from 'cloudflare:workers';
import { buildPrompt, askModel } from './tasks.js';

// Один лічильник на весь сайт: точні обмеження за хвилину для адреси та за добу для всіх.
export class Limiter extends DurableObject {
  async take(ip, perMinute, perDay) {
    const now = Date.now(), day = new Date(now).toISOString().slice(0, 10), minute = Math.floor(now / 60000);
    let s = await this.ctx.storage.get('s');
    if (!s || s.day !== day) s = { day, total: 0, minute, ips: {} };
    if (s.minute !== minute) { s.minute = minute; s.ips = {}; }
    if (s.total >= perDay) return 'day';
    if ((s.ips[ip] || 0) >= perMinute) return 'minute';
    s.total++; s.ips[ip] = (s.ips[ip] || 0) + 1;
    await this.ctx.storage.put('s', s);
    return 'ok';
  }
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get('Origin') || '';
    const allowed = String(env.ALLOWED_ORIGIN || '').split(',').map(s => s.trim().replace(/\/$/, '')).filter(Boolean);
    const ok = allowed.includes(origin);
    const headers = { 'Content-Type': 'application/json', 'Vary': 'Origin', ...(ok ? { 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Methods': 'POST', 'Access-Control-Allow-Headers': 'Content-Type' } : {}) };
    const reply = (status, body) => new Response(JSON.stringify(body), { status, headers });
    if (!ok) return reply(403, { error: 'origin' });
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers });
    if (request.method !== 'POST') return reply(405, { error: 'method' });

    if (Number(request.headers.get('Content-Length') || 0) > 24000) return reply(413, { error: 'size' });
    let prompt = null;
    try {
      const raw = await request.text();
      if (raw.length > 12000) return reply(413, { error: 'size' });
      prompt = buildPrompt(JSON.parse(raw));
    } catch (e) { /* некоректний JSON */ }
    if (!prompt) return reply(400, { error: 'input' });
    if (!env.ANTHROPIC_API_KEY) return reply(500, { error: 'setup' });

    const limiter = env.LIMITER.getByName('all');
    const state = await limiter.take(request.headers.get('CF-Connecting-IP') || 'unknown', Number(env.PER_MINUTE) || 8, Number(env.PER_DAY) || 200);
    if (state !== 'ok') return reply(429, { error: 'limit-' + state });

    try {
      return reply(200, { result: await askModel(prompt, env) });
    } catch (e) {
      console.log('proxy', String(e).slice(0, 400));
      return reply(502, { error: 'model' });
    }
  }
};
