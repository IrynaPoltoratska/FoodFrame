// Тести серверної частини: перевірка вхідних даних ШІ та захист локального сервера. Запуск: npm test
// Справжній API не викликається: замість нього працює локальна заглушка.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { buildPrompt, askModel } from '../ai-proxy/tasks.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const KEY = 'test-key-not-real';
let mock, mockUrl, app, base, lastCall;

const listen = (server) => new Promise((ok) => server.listen(0, '127.0.0.1', () => ok(server.address().port)));
const freePort = async () => { const s = http.createServer(); const p = await listen(s); await new Promise((ok) => s.close(ok)); return p; };
// fetch не дозволяє підмінити Host, тому використовується node:http.
const request = (url, { method = 'GET', headers = {}, body } = {}) => new Promise((ok, fail) => {
  const req = http.request(base + url, { method, headers }, (res) => {
    let data = ''; res.setEncoding('utf8'); res.on('data', (c) => data += c);
    res.on('end', () => ok({ status: res.statusCode, headers: res.headers, body: data }));
  });
  req.on('error', fail); req.end(body);
});
const post = (body, headers = {}) => request('/api', { method: 'POST', headers: { origin: base, 'content-type': 'application/json', ...headers }, body });
const chat = JSON.stringify({ task: 'chat', data: { text: 'борщ до 300 грн' } });

before(async () => {
  mock = http.createServer((req, res) => {
    let raw = ''; req.on('data', (c) => raw += c);
    req.on('end', () => {
      lastCall = { headers: req.headers, body: JSON.parse(raw) };
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ content: [{ type: 'text', text: 'Ось: {"dish":"Супи","max":300}' }] }));
    });
  });
  mockUrl = `http://127.0.0.1:${await listen(mock)}/`;
  const port = await freePort();
  base = `http://127.0.0.1:${port}`;
  app = spawn(process.execPath, ['server.js'], { cwd: root, env: { ...process.env, PORT: String(port), ANTHROPIC_API_KEY: KEY, API_URL: mockUrl } });
  await new Promise((ok, fail) => { app.stdout.once('data', ok); app.once('exit', (code) => fail(new Error('server exit ' + code))); });
});
after(() => { app?.kill(); mock?.close(); });

test('приймаються лише відомі завдання', () => {
  for (const body of [null, {}, { task: 'delete', data: {} }, { task: 'constructor', data: {} }, { task: 'chat' }, { task: 'chat', data: { text: '   ' } }])
    assert.equal(buildPrompt(body), null);
});
test('довгий текст обрізається', () => {
  const prompt = buildPrompt({ task: 'chat', data: { text: 'а'.repeat(5000) } });
  assert.ok(prompt.includes('а'.repeat(300)) && !prompt.includes('а'.repeat(301)));
});
test('райони у запиті відповідають вибраному місту', () => {
  const prompt = buildPrompt({ task: 'chat', data: { text: 'піца', city: 'Львів' } });
  assert.ok(prompt.includes('Сихів') && !prompt.includes('Оболонь'));
});
test('кандидати з некоректним id відкидаються', () => {
  const list = [{ id: 'd1', name: 'А' }, { id: 'd2', name: 'Б' }, { id: '<script>', name: 'зайвий' }];
  const prompt = buildPrompt({ task: 'similar', data: { list, tags: [] } });
  assert.ok(prompt.includes('"d2"') && !prompt.includes('зайвий'));
});
test('таймкоди без субтитрів не запитуються', () => {
  assert.equal(buildPrompt({ task: 'moments', data: { subs: [], dur: 20 } }), null);
});
test('відповідь моделі розбирається в JSON', async () => {
  assert.deepEqual(await askModel('тест', { API_URL: mockUrl, ANTHROPIC_API_KEY: KEY }), { dish: 'Супи', max: 300 });
});
test('сторінка віддається з увімкненим ШІ та без ключа', async () => {
  const res = await request('/');
  assert.equal(res.status, 200);
  assert.ok(res.body.includes(`content="${base}/api"`) && !res.body.includes(KEY));
});
test('файли PWA доступні', async () => {
  for (const url of ['/sw.js', '/manifest.webmanifest', '/icons/icon-192.png']) assert.equal((await request(url)).status, 200, url);
  const manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.webmanifest'), 'utf8'));
  for (const icon of manifest.icons) assert.ok(fs.existsSync(path.join(root, icon.src)), icon.src);
});
test('секрети та сторонні файли недоступні', async () => {
  for (const url of ['/.env', '/server.js', '/ai-proxy/tasks.js', '/icons/../.env', '/%2e%2e/.env'])
    assert.equal((await request(url)).status, 404, url);
});
test('чужі Host і Origin відхиляються', async () => {
  assert.equal((await request('/', { headers: { host: 'evil.example' } })).status, 403);
  assert.equal((await post(chat, { origin: 'https://evil.example' })).status, 403);
});
test('некоректні та завеликі запити відхиляються', async () => {
  assert.equal((await post('не json')).status, 400);
  assert.equal((await post('x'.repeat(20000)).catch(() => ({ status: 413 }))).status, 413);
});
test('запит доходить до моделі з ключем лише з сервера', async () => {
  const res = await post(chat);
  assert.equal(res.status, 200);
  assert.deepEqual(JSON.parse(res.body), { result: { dish: 'Супи', max: 300 } });
  assert.equal(lastCall.headers['x-api-key'], KEY);
  assert.ok(!res.body.includes(KEY));
});
