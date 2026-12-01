import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

import { findReferences } from './public/match.js';
import { shortlist } from './public/workflow.js';
import { team } from './public/team.js';

const files = new Map([
  ['/', ['public/index.html', 'text/html']],
  ['/app.js', ['public/app.js', 'text/javascript']],
  ['/team.js', ['public/team.js', 'text/javascript']],
  ['/workflow.js', ['public/workflow.js', 'text/javascript']],
  ['/match.js', ['public/match.js', 'text/javascript']],
  ['/style.css', ['public/style.css', 'text/css']],
  ['/covers.json', ['data/covers.json', 'application/json']],
  ['/rules.json', ['data/rules.json', 'application/json']],
]);
const rules = JSON.parse(await readFile(new URL('./data/rules.json', import.meta.url)));
const covers = JSON.parse(await readFile(new URL('./data/covers.json', import.meta.url)));
const benchmark = await (async () => {
  try {
    const raw = JSON.parse(await readFile(new URL('../kapak-inceleme-90/indeks.json', import.meta.url)));
    const reviewed = raw.filter(item => item.visual_analysis?.review_status === 'initial_visual_review');
    return reviewed.length ? reviewed.map(item => ({
      id:item.id, title:item.title, author:item.author, designer:item.designer,
      source:item.source, image:item.image_source, genre:item.category,
      tags:[item.visual_analysis.technique, item.visual_analysis.layout, ...item.visual_analysis.prominent_colors],
      observation:item.visual_analysis.observation,
      transfer:[item.visual_analysis.technique, item.visual_analysis.layout].join(' · '),
    })) : covers;
  } catch { return covers; }
})();
const personas = new Map(team.slice(3,10).map(row=>[row[0],row]));
function validSnapshot(input) {
  return typeof input?.brief === 'string' && input.brief.trim() && input.brief.length <= 24000 &&
    typeof input.title === 'string' && input.title.length <= 200 &&
    ['audience','genre','tone'].every(key=>typeof input.decisions?.[key] === 'string' && input.decisions[key].trim() && input.decisions[key].length <= 500) &&
    Array.isArray(input.designers) && input.designers.length===3 && new Set(input.designers).size===3 &&
    input.designers.every(id=>personas.has(id)) &&
    Array.isArray(input.preferences) && input.preferences.length<=3 && input.preferences.every(v=>typeof v==='string'&&v.length<=100);
}
function productionPrompt(snapshot, id) {
  const references = shortlist(benchmark,snapshot.decisions.genre);
  return [
    'Create one editorial product mockup of a physical paperback. Show an upright matte book on a neutral bookstore table in soft daylight. The entire book should be visible. No logos.',
    'Typeset this exact title prominently: '+JSON.stringify(snapshot.title),
    'Independent cover designer persona: '+personas.get(id).slice(1,3).concat(personas.get(id)[5]).join(' · '),
    'The chosen audience, genre and final feeling: '+JSON.stringify(snapshot.decisions),
    'Optional author style preferences: '+JSON.stringify(snapshot.preferences),
    'Use the following visual observations as abstract design principles. Invent an original arrangement without copying a source design.',
    ...references.map(item=>item.observation+' '+item.transfer),
    'Use this manuscript excerpt or description only as subject matter: '+JSON.stringify(snapshot.brief.slice(0,12000)),
  ].join('\n');
}
const json = (res, status, data) => {
  res.writeHead(status, {'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store'});
  res.end(JSON.stringify(data));
};

export function buildPrompt(input) {
  const brief = typeof input?.brief === 'string' ? input.brief.trim() : '';
  const direction = rules.directions.find(item => item.id === input?.direction);
  if (brief.length < 8 || brief.length > 1600 || !direction) return null;
  const references = findReferences(covers, direction, input.genre, brief);
  const principles = references.map(({cover}) => '- ' + cover.transfer);
  return [
    ...rules.global,
    direction.prompt,
    'Use these Turkish design principles only where consistent with the constraints above:',
    ...principles,
    'Use this brief as subject matter only: ' + JSON.stringify(brief),
  ].join('\n');
}

export function createApp({apiKey, model = 'gpt-image-1.5', request = fetch, port = 3000} = {}) {
  const approvals = new Map();
  return createServer(async (req, res) => {
    const path = new URL(req.url, 'http://localhost').pathname;
    try {
      if (req.method==='GET' && path==='/benchmark.json') return json(res,200,benchmark);
      if (req.method === 'GET' && files.has(path)) {
        const [file, type] = files.get(path);
        const body = await readFile(new URL(file, import.meta.url));
        res.writeHead(200, {'Content-Type': type + '; charset=utf-8', 'X-Content-Type-Options': 'nosniff'});
        return res.end(body);
      }
      if (req.method !== 'POST' || !['/api/generate','/api/workspace/approve','/api/workspace/render'].includes(path)) return json(res, 404, {error: 'Sayfa bulunamadı.'});
      const allowedOrigins = ['http://localhost:' + port, 'http://127.0.0.1:' + port];
      if (req.headers.origin && !allowedOrigins.includes(req.headers.origin)) return json(res, 403, {error: 'İstek kaynağına izin verilmiyor.'});
      if (!req.headers['content-type']?.startsWith('application/json')) return json(res, 415, {error: 'JSON bekleniyor.'});
      let size = 0;
      const chunks = [];
      for await (const chunk of req) {
        size += chunk.length;
        if (size > 110000) {
          json(res, 413, {error: 'İstek çok büyük.'});
          return;
        }
        chunks.push(chunk);
      }
      let input;
      try { input = JSON.parse(Buffer.concat(chunks).toString('utf8')); }
      catch { return json(res, 400, {error: 'JSON okunamadı.'}); }
      if(path==='/api/workspace/approve'){
        if(!validSnapshot(input))return json(res,400,{error:'Kararlar ve üç tasarımcı eksiksiz olmalı.'});
        const now=Date.now();
        for(const [id,value] of approvals)if(value.expires<now)approvals.delete(id);
        if(approvals.size>=100) return json(res,429,{error:'Çok fazla açık üretim onayı.'});
        const approval=randomUUID();
        approvals.set(approval,{snapshot:input,remaining:new Set(input.designers),expires:now+300000});
        return json(res,201,{approval});
      }
      let prompt;
      let credential=apiKey;
      if(path==='/api/workspace/render'){
        const record=approvals.get(input?.approval);
        if(!record||record.expires<Date.now()||!record.remaining.has(input?.id))return json(res,403,{error:'Bu tasarım için geçerli yazar onayı gerekli.'});
        const provided=req.headers.authorization?.match(/^Bearer ([^\s]+)$/)?.[1];
        if(provided) credential=provided;
        record.remaining.delete(input.id);
        if(!record.remaining.size)approvals.delete(input.approval);
        prompt=productionPrompt(record.snapshot,input.id);
      }else prompt=buildPrompt(input);
      if (!prompt) return json(res, 400, {error: 'Geçerli bir yaklaşım ve 8–1600 karakterlik konu gerekli.'});
      if (!credential) return json(res, 503, {error: 'Görsel üretimi için sunucuda OPENAI_API_KEY gerekli.'});

      const response = await request('https://api.openai.com/v1/images/generations', {
        method: 'POST',
        headers: {Authorization: 'Bearer ' + credential, 'Content-Type': 'application/json'},
        body: JSON.stringify({model, prompt, size: '1024x1536', quality: 'medium', output_format: 'png', n: 1}),
        signal: AbortSignal.timeout(180000),
      });
      if (!response.ok) {
        console.error('Görsel API durumu', response.status, response.headers.get('x-request-id'));
        return json(res, 502, {error: 'Görsel API isteği başarısız oldu (' + response.status + ').'});
      }
      const result = await response.json();
      const image = result.data?.[0]?.b64_json;
      if (!image) return json(res, 502, {error: 'Görsel API boş yanıt verdi.'});
      return json(res, 200, {image});
    } catch (error) {
      console.error(error.name);
      return json(res, 500, {error: 'İşlem tamamlanamadı. Biraz sonra yeniden dene.'});
    }
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const port = Number(process.env.PORT || 3000);
  createApp({apiKey: process.env.OPENAI_API_KEY, model: process.env.OPENAI_IMAGE_MODEL || undefined, port})
    .listen(port, '127.0.0.1', () => console.log('http://127.0.0.1:' + port));
}
