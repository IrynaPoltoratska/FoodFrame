// Локальний запуск FoodFrame з ШІ на ВАШОМУ ключі Claude API. Залежностей немає, потрібен Node.js 20+.
//   1) скопіюйте .env.example у .env і вставте ключ;  2) node server.js;  3) відкрийте http://localhost:3000
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const env = { ...process.env };
try {
  for (const line of fs.readFileSync(path.join(__dirname, '.env'), 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z_]+)\s*=\s*(.*?)\s*$/);
    if (m && !env[m[1]]) env[m[1]] = m[2].replace(/^(["'])(.*)\1$/, '$2');
  }
} catch (e) { /* файлу .env немає */ }

const PORT = Number(env.PORT) || 3000;
const HOSTS = [`localhost:${PORT}`, `127.0.0.1:${PORT}`];
// Лише ці файли сайту віддаються назовні (жодних довільних шляхів, .env недоступний).
const FILES = { '/sw.js': 'text/javascript; charset=utf-8', '/manifest.webmanifest': 'application/manifest+json; charset=utf-8' };
for (const n of ['icon-192', 'icon-512', 'icon-maskable-512', 'apple-touch-icon']) FILES[`/icons/${n}.png`] = 'image/png';

(async () => {
  const { buildPrompt, askModel } = await import('./ai-proxy/tasks.js');
  const SAFE = { 'x-content-type-options': 'nosniff', 'x-frame-options': 'DENY', 'referrer-policy': 'no-referrer', 'cache-control': 'no-store' };
  const send = (res, status, type, body) => { res.writeHead(status, { 'content-type': type + '; charset=utf-8', ...SAFE }); res.end(body); };
  const json = (res, status, body) => send(res, status, 'application/json', JSON.stringify(body));

  const server = http.createServer((req, res) => {
    const host = req.headers.host;
    // Лише звернення з цього комп’ютера до цієї самої сторінки
    if (!HOSTS.includes(host)) return json(res, 403, { error: 'host' });
    const url = req.url.split('?')[0];

    if (req.method === 'GET' && (url === '/' || url === '/index.html')) {
      let html = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');
      if (env.ANTHROPIC_API_KEY) html = html.replace(/<meta name="ff-ai" content="[^"]*">/, `<meta name="ff-ai" content="http://${host}/api">`);
      return send(res, 200, 'text/html', html);
    }
    if (req.method === 'GET' && Object.hasOwn(FILES, url)) {
      res.writeHead(200, { 'content-type': FILES[url], ...SAFE });
      return res.end(fs.readFileSync(path.join(__dirname, url.slice(1))));
    }
    if (req.method !== 'POST' || url !== '/api') return json(res, 404, { error: 'not-found' });
    if (req.headers.origin !== `http://${host}`) return json(res, 403, { error: 'origin' });
    if (!env.ANTHROPIC_API_KEY) return json(res, 500, { error: 'setup' });

    let raw = '';
    req.setEncoding('utf8');
    req.on('data', (c) => { raw += c; if (raw.length > 12000) { json(res, 413, { error: 'size' }); req.destroy(); } });
    req.on('end', async () => {
      let prompt = null;
      try { prompt = buildPrompt(JSON.parse(raw)); } catch (e) { /* некоректний JSON */ }
      if (!prompt) return json(res, 400, { error: 'input' });
      try { json(res, 200, { result: await askModel(prompt, env) }); }
      catch (e) { console.error('Помилка моделі:', String(e.message || e).slice(0, 400)); json(res, 502, { error: 'model' }); }
    });
  });

  server.on('error', (e) => { console.error(e.code === 'EADDRINUSE' ? `Порт ${PORT} зайнятий. Додайте PORT=3001 у файл .env.` : e.message); process.exit(1); });
  server.listen(PORT, '127.0.0.1', () => {
    console.log(`FoodFrame: http://localhost:${PORT}`);
    console.log(env.ANTHROPIC_API_KEY ? 'ШІ увімкнено (ключ прочитано).' : 'Ключ не знайдено: сайт працює без ШІ. Дивіться README.');
  });
})();
