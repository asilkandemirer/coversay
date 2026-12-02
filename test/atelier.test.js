import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { buildPrompt, createApp } from '../server.js';

const input = {brief: 'Sisli kıyı kasabasını gösteren bir harita', genre: 'edebi', direction: 'symbol'};

test('katalog baskıları, kaynakları ve görsel analizleri içerir', async () => {
  const covers = JSON.parse(await readFile(new URL('../data/covers.json', import.meta.url)));
  assert.equal(new Set(covers.map(cover => cover.id)).size, covers.length);
  assert.ok(covers.length >= 31);
  for (const cover of covers) {
    assert.ok(new URL(cover.source).protocol === 'https:');
    assert.ok(new URL(cover.image).protocol === 'https:');
    assert.ok(cover.observation && cover.transfer && cover.rights && cover.tags.length);
  }
});

test('yön, kural, içerik ve eşleşen aktarım kararları istemde yer alır', () => {
  const prompt = buildPrompt(input);
  assert.match(prompt, /dominant focal point/);
  assert.match(prompt, /original silhouette/);
  assert.match(prompt, /Sisli kıyı/);
  assert.match(prompt, /^- /m);
  assert.doesNotMatch(prompt, /https?:\/\/|Book Cover Archive/);
  assert.equal(buildPrompt({...input, direction: 'invalid'}), null);
});

test('yerel uçtan görsel API çağrısı ve sonuç aktarımı', async t => {
  const app = createApp({apiKey: 'test', request: async (url, options) => {
    assert.equal(url, 'https://api.openai.com/v1/images/generations');
    assert.equal(options.headers.Authorization, 'Bearer test');
    const payload = JSON.parse(options.body);
    assert.equal(payload.size, '1024x1536');
    assert.equal(payload.model, 'gpt-image-2.6-flare');
    assert.equal(payload.prompt, buildPrompt(input));
    return Response.json({data: [{b64_json: 'cG5n'}]});
  }});
  t.after(() => app.close());
  app.listen(0, '127.0.0.1');
  await once(app, 'listening');
  const base = 'http://127.0.0.1:' + app.address().port;
  const page = await fetch(base);
  assert.match(await page.text(), /Kapak Atölyesi/);
  const options = {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(input)};
  const result = await fetch(base + '/api/generate', options);
  assert.equal(result.status, 200);
  assert.deepEqual(await result.json(), {image: 'cG5n'});
  const wrongOrigin = await fetch(base + '/api/generate', {...options, headers: {...options.headers, Origin: 'https://example.com'}});
  assert.equal(wrongOrigin.status, 403);
});
