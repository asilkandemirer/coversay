import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

import { findReferences } from './public/match.js';
import { plain, shortlist } from './public/workflow.js';
import { team } from './public/team.js';
import { runAgent, ProviderError, settingsFor } from './agents.js';
import { providerFor, imageModels } from './public/models.js';
import { generateGoogle, testProvider, publishEvaluation } from './providers.js';

const files = new Map([
  ['/', ['public/index.html', 'text/html']],
  ['/app.js', ['public/app.js', 'text/javascript']],
  ['/print.js', ['public/print.js', 'text/javascript']],

  ['/models.js', ['public/models.js', 'text/javascript']],
  ['/language.js', ['public/language.js', 'text/javascript']],

  ['/icons.js', ['public/icons.js', 'text/javascript']],
  ['/team.js', ['public/team.js', 'text/javascript']],
  ['/workflow.js', ['public/workflow.js', 'text/javascript']],
  ['/match.js', ['public/match.js', 'text/javascript']],
  ['/style.css', ['public/style.css', 'text/css']],
  ['/covers.json', ['data/covers.json', 'application/json']],
  ['/rules.json', ['data/rules.json', 'application/json']],
]);
const rules = JSON.parse(await readFile(new URL('./data/rules.json', import.meta.url)));
const covers = JSON.parse(await readFile(new URL('./data/covers.json', import.meta.url)));
async function loadArchive(file){
  try{
    const local=new URL('../kapak-inceleme-90/'+file,import.meta.url);
    const bundled=new URL('./data/benchmark/'+file,import.meta.url);
    const bytes=await readFile(local).catch(error=>{
      if(error.code!=='ENOENT')throw error;
      return readFile(bundled);
    });
    const raw=JSON.parse(bytes);
    return raw.map(item=>{
      const visual=item.visual_analysis;
      const reviewed=visual?.review_status==='initial_visual_review'||visual?.editorial_spotcheck===true;
      const photographic=visual?.review_status==='source_and_visual_screening';
      const screened=photographic||visual?.review_status==='machine_visual_screening';
      const medium=visual?.medium||Object.entries({photo:'fotoğraf',collage:'kolaj',illustration:'illüstrasyon',type:'tipografi',graphic:'desen'})
        .find(([,name])=>String(visual?.technique||'').includes(name))?.[0];
      return {
        id:item.id,title:item.title,author:item.author,designer:item.designer,
        source:item.source,image:item.image_source,genre:item.category,year:item.award_year??item.publication_year,collection:item.collection,photographer:item.photographer,imprint:item.imprint,photographic,reviewed,medium,media:visual?.medium_candidates||[],screened,needsReview:Boolean(visual?.needs_review),
        tags:reviewed||screened?[visual.technique,visual.layout,...(visual.tags||[]),...(visual.prominent_colors||[])].filter(Boolean):[],
        observation:reviewed||photographic?visual.observation:screened?'Otomatik görsel ön sınıflandırma: '+visual.technique+'. Baskın renkler: '+visual.prominent_colors.join(', ')+'.':'',
        transfer:reviewed||photographic?[visual.technique,visual.layout].filter(Boolean).join(' · '):'',
        localFile:typeof item.file==='string'&&/^(?:(?:kapaklar\/\d{3}|seriler\/S\d{3})-[a-z0-9-]+|fotograf-kapaklar\/P\d+)\.jpg$/.test(item.file)?item.file:null,
      };
    });
  }catch{return [];}
}
const [singles,series,photos]=await Promise.all([loadArchive('indeks.json'),loadArchive('seri-indeksi.json'),loadArchive('fotograf-indeksi.json')]);
const archive=[...(singles.length?singles:covers),...series,...photos];
const reviewed=archive.filter(item=>item.reviewed);
const screened=archive.filter(item=>item.screened&&!item.needsReview);
const benchmark=reviewed.length?[...reviewed,...screened]:covers;
const personas = new Map(team.slice(3,10).map(row=>[row[0],row]));
function customPeople(input) {
  const list=Array.isArray(input?.custom)?input.custom.slice(0,12):[];
  return new Map(list.filter(v=>/^custom-[a-z0-9-]{1,64}$/.test(v?.id||'')&&
    typeof v.name==='string'&&v.name.length<=60&&typeof v.bio==='string'&&v.bio.length<=900)
    .map(v=>[v.id,{id:v.id,name:v.name,bio:v.bio,role:typeof v.role==='string'&&v.role.length<=60?v.role:'Tasarımcı'}]));
}
function validSnapshot(input) {
  return typeof input?.brief === 'string' && input.brief.trim() && input.brief.length <= 24000 &&
    typeof input.title === 'string' && input.title.length <= 200 &&
    ['audience','genre','tone'].every(key=>typeof input.decisions?.[key] === 'string' && input.decisions[key].trim() && input.decisions[key].length <= 500) &&
    Array.isArray(input.designers) && input.designers.length===3 && new Set(input.designers).size===3 &&
    input.designers.every(id=>personas.has(id)||customPeople(input).has(id)) &&
    Array.isArray(input.preferences) && input.preferences.length<=3 && input.preferences.every(v=>typeof v==='string'&&v.length<=100);
}
function productionPrompt(snapshot, id, design) {
  const references = shortlist(benchmark,snapshot.decisions.genre);
  const persona=personas.has(id)?personas.get(id).slice(1,3).concat(personas.get(id)[5]).join(' · '):customPeople(snapshot).get(id)?.name;
  return [
    'Create one editorial product mockup of a physical paperback. Show an upright matte book on a neutral bookstore table in soft daylight. The entire book should be visible. No logos.',
    'Typeset this exact title prominently: '+JSON.stringify(snapshot.title),
    'Independent cover designer persona: '+persona,
    'The author and team’s cover brief decisions, including any optional launch, reader, comparison and color details: '+JSON.stringify(snapshot.decisions),
    ...(design ? ['The selected designer’s original cover plan: '+JSON.stringify(design.handoff)] : []),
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

export function createApp({apiKey, model = 'gpt-image-1.5', googleKey, anthropicKey, request = fetch, port = 3000} = {}) {
  const approvals = new Map();
  const publicRefs = new Map(archive.map(ref=>[ref.id,ref]));
  const written = ({id,title,genre,medium,screened,tags,observation,transfer})=>({id,title,genre,medium,screened,tags,observation,transfer});
  return createServer(async (req, res) => {
    const path = new URL(req.url, 'http://localhost').pathname;
    try {
      if (req.method==='GET' && path==='/benchmark.json') return json(res,200,archive.map(({localFile,...item})=>(
        localFile ? {...item,image:'/benchmark-cover/'+item.id} : item
      )));
      if(req.method==='GET'&&path.startsWith('/benchmark-cover/')){
        const ref=publicRefs.get(path.split('/').at(-1));
        if(!ref?.localFile)return json(res,404,{error:'Kapak bulunamadı.'});
        try{
          const image=await readFile(new URL('../kapak-inceleme-90/'+ref.localFile,import.meta.url));
          res.writeHead(200,{'Content-Type':'image/jpeg','Cache-Control':'private, max-age=86400','X-Content-Type-Options':'nosniff'});
          return res.end(image);
        }catch{res.writeHead(302,{Location:ref.image});return res.end();}
      }
      if (req.method === 'GET' && files.has(path)) {
        const [file, type] = files.get(path);
        const body = await readFile(new URL(file, import.meta.url));
        res.writeHead(200, {'Content-Type': type + '; charset=utf-8', 'X-Content-Type-Options': 'nosniff'});
        return res.end(body);
      }
      if (req.method !== 'POST' || !['/api/generate','/api/workspace/approve','/api/workspace/render','/api/workspace/agent','/api/workspace/review','/api/workspace/provider-test','/api/workspace/export'].includes(path)) return json(res, 404, {error: 'Sayfa bulunamadı.'});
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
      const provided=req.headers.authorization?.match(/^Bearer ([^\s]+)$/)?.[1];
      const keys={openai:provided||apiKey,google:req.headers['x-coversay-google']||googleKey,
        anthropic:req.headers['x-coversay-anthropic']||anthropicKey,github:req.headers['x-coversay-github']};
      if(path==='/api/workspace/provider-test'){
        const provider=input?.provider;
        if(!['openai','google','anthropic','github'].includes(provider)||!keys[provider]||(provider==='github'&&input.githubAllowed!==true))
          return json(res,400,{error:'Bağlantı kapalı veya anahtar eksik.'});
        await testProvider(request,provider,keys[provider]);
        return json(res,200,{ok:true});
      }
      if(path==='/api/workspace/export'){
        if(input?.githubAllowed!==true||!keys.github)return json(res,403,{error:'GitHub bağlantısı kapalı.'});
        if(typeof input.summary!=='string'||!input.summary.trim()||input.summary.length>25000)return json(res,400,{error:'Geçerli değerlendirme gerekli.'});
        const issue=await publishEvaluation(request,keys.github,input.summary);
        return json(res,201,{url:issue?.html_url});
      }
      let credential=keys.openai;
      if(path==='/api/workspace/agent'){
        const id=input?.id;
        if(!['mara','nadia','iris'].includes(id)||typeof input?.brief!=='string'||input.brief.length>24000)
          return json(res,400,{error:'Geçerli bir ajan ve kitap metni gerekli.'});
        credential=keys[settingsFor(input.settings).provider];
        if(!credential)return json(res,503,{error:'Bu ajanın seçtiği sağlayıcının API anahtarı gerekli.'});
        const singleBench=benchmark.filter(item=>item.genre!=='series-design');
        const preferred=shortlist(singleBench,input.decisions?.genre,36);
        const used=Object.values(input.previous||{}).join(' ').toLocaleLowerCase('tr');
        const mediaTerms={photo:/fotoğraf|photograph/,collage:/kolaj|collage/,illustration:/illüstrasyon|illustrat/,type:/tipograf|typograph/,graphic:/grafik|geometr|pattern/};
        const mediaMatches=id==='iris'?singleBench.filter(item=>mediaTerms[item.medium]?.test(used)).slice(0,24):[];
        const sameShelf=new Set(shortlist(photos,input.decisions?.genre,photos.length).map(item=>item.id));
        const terms=new Set(plain([input.brief.slice(0,14000),used].join(' ')).match(/[a-z0-9]{5,}/g)||[]);
        const photoReferences=photos.map(item=>{
          const catalogTerms=new Set(plain([item.title,...item.tags].join(' ')).match(/[a-z0-9]{5,}/g)||[]);
          const overlap=[...catalogTerms].filter(term=>terms.has(term)).length;
          return {item,rank:Math.min(overlap,5)*2+Number(sameShelf.has(item.id))*4+Number(item.reviewed)};
        }).sort((a,b)=>b.rank-a.rank).slice(0,18).map(row=>row.item);
        const rest=singleBench.filter(item=>item.screened&&!item.needsReview).slice(0,30);
        const references=(id==='mara'?[]:[...new Map([...preferred,...photoReferences,...mediaMatches,...rest,...singleBench].map(item=>[item.id,item])).values()].slice(0,96)).map(written);
        const payload={language:input.language,book:input.brief.slice(0,14000),decisions:input.decisions,previous:input.previous,
          catalog:references,designers:id==='iris'?[...personas.values()].map(row=>({id:row[0],name:row[1],role:row[2],bio:row[5]})).concat([...customPeople(input).values()]):[]};
        const result=await runAgent({id,payload,settings:input.settings,credential,request});
        result.references=result.references.filter(ref=>references.some(item=>item.id===ref));
        return json(res,200,result);
      }
      if(path==='/api/workspace/review'){
        const record=approvals.get(input?.approval);
        if(!record?.snapshot.live || record.expires<Date.now() || record.pending || record.remaining.size || record.reviewed)
          return json(res,403,{error:'Analist için tamamlanmış üretim onayı gerekiyor.'});
        const eligible=record.snapshot.designers.flatMap(id=>record.images.get(id)||[]);
        credential=keys[settingsFor(record.snapshot.models?.analyst).provider];
        if(!eligible.length||!credential)return json(res,400,{error:'Değerlendirilebilir çıktı yok.'});
        record.reviewed=true;
        try {
          const result=await runAgent({id:'analyst',payload:{book:record.snapshot.title,decisions:record.snapshot.decisions,
            language:record.snapshot.language,candidates:eligible.map((_,i)=>String.fromCharCode(65+i))},images:eligible.map(v=>'data:'+v.mime+';base64,'+v.image),
            settings:record.snapshot.models?.analyst,credential,request});
          return json(res,200,result);
        } finally { approvals.delete(input.approval); }
      }
      if(path==='/api/workspace/approve'){
        if(!validSnapshot(input))return json(res,400,{error:'Kararlar ve üç tasarımcı eksiksiz olmalı.'});
        const now=Date.now();
        for(const [id,value] of approvals)if(value.expires<now)approvals.delete(id);
        if(approvals.size>=100) return json(res,429,{error:'Çok fazla açık üretim onayı.'});
        const approval=randomUUID();
        approvals.set(approval,{snapshot:input,remaining:new Set(input.designers),images:new Map(),pending:0,expires:now+600000});
        return json(res,201,{approval});
      }
      let prompt;
      let design;
      let record;
      let selectedImage=model;
      if(path==='/api/workspace/render'){
        record=approvals.get(input?.approval);
        if(!record||record.expires<Date.now()||!record.remaining.has(input?.id))return json(res,403,{error:'Bu tasarım için geçerli yazar onayı gerekli.'});
        selectedImage=record.snapshot.imageModels?.[input.id]||record.snapshot.imageModel||model;
        if(!providerFor(selectedImage,imageModels)&&selectedImage!==model)return json(res,400,{error:'Görsel model seçimi geçersiz.'});
        record.remaining.delete(input.id);
        if(!record.remaining.size&&!record.snapshot.live)approvals.delete(input.approval);
        if(record.snapshot.live){
          record.pending++;
          const refs=(Array.isArray(record.snapshot.referenceIds)?record.snapshot.referenceIds:[])
            .map(ref=>publicRefs.get(ref)).filter(Boolean).slice(0,3);
          try {
            const settings=record.snapshot.models?.[input.id];
            const designerProvider=settingsFor(settings).provider;
            if(!keys[designerProvider])return json(res,503,{error:'Tasarımcının metin modeli için API anahtarı gerekli.'});
            const images=(await Promise.all(refs.map(async ref=>{
              if(designerProvider!=='google')return ref.image?.startsWith('https://')?ref.image:null;
              if(!ref.localFile)return null;
              try{return 'data:image/jpeg;base64,'+(await readFile(new URL('../kapak-inceleme-90/'+ref.localFile,import.meta.url))).toString('base64');}
              catch{return null;}
            }))).filter(Boolean);
            design=await runAgent({id:input.id,custom:customPeople(record.snapshot).get(input.id),payload:{language:record.snapshot.language,title:record.snapshot.title,book:record.snapshot.brief.slice(0,8000),
              decisions:record.snapshot.decisions,direction:record.snapshot.direction,catalog:refs.map(written)},
              images,settings,credential:keys[designerProvider],request});
            design.references=design.references.filter(id=>refs.some(ref=>ref.id===id));
          } finally { record.pending--; }
        }
        prompt=productionPrompt(record.snapshot,input.id,design);
      }else prompt=buildPrompt(input);
      if (!prompt) return json(res, 400, {error: 'Geçerli bir yaklaşım ve 8–1600 karakterlik konu gerekli.'});
      const saveImage=variant=>{
        if(record?.snapshot.live){
          const list=record.images.get(input.id)||[];
          record.images.set(input.id,[...list,variant]);
        }
        return variant;
      };
      const primaryProvider=providerFor(selectedImage,imageModels)||'openai';
      const openaiImage=async(imageModel)=>{
        const response=await request('https://api.openai.com/v1/images/generations',{
          method:'POST',headers:{Authorization:'Bearer '+keys.openai,'Content-Type':'application/json'},
          body:JSON.stringify({model:imageModel,prompt,size:'1024x1536',quality:'medium',output_format:'png',n:1}),
          signal:AbortSignal.timeout(180000),
        });
        const data=await response.json().catch(()=>null);
        if(!response.ok)throw new ProviderError(response,data,keys.openai);
        if(!data?.data?.[0]?.b64_json)throw new Error('OpenAI görsel döndürmedi.');
        return {image:data.data[0].b64_json,mime:'image/png',usage:data.usage||null};
      };
      if(record&&(primaryProvider==='google'||record.snapshot.dual)){
        const models=[selectedImage];
        if(record.snapshot.dual)models.push(primaryProvider==='google'?'gpt-image-2.6-flare':'gemini-nano-banana-2.1');
        const variants=await Promise.all(models.map(async imageModel=>{
          const provider=providerFor(imageModel,imageModels)||'openai';
          if(!keys[provider])return {model:imageModel,error:provider+' API anahtarı eksik.'};
          try{
            const result=provider==='google'?await generateGoogle(request,keys.google,imageModel,prompt):await openaiImage(imageModel);
            return saveImage({...result,model:imageModel});
          }catch(error){return {model:imageModel,error:error instanceof ProviderError?error.message:'Görsel üretilemedi.'};}
        }));
        const primary=variants.find(v=>v.image);
        return json(res,200,{...primary,variants,...(design?{design}:{})});
      }
      if (!credential) return json(res, 503, {error: 'Görsel üretimi için sunucuda OPENAI_API_KEY gerekli.'});

      const response = await request('https://api.openai.com/v1/images/generations', {
        method: 'POST',
        headers: {Authorization: 'Bearer ' + credential, 'Content-Type': 'application/json'},
        body: JSON.stringify({model:selectedImage, prompt, size: '1024x1536', quality: 'medium', output_format: 'png', n: 1}),
        signal: AbortSignal.timeout(180000),
      });
      if (!response.ok) {
        const body = await response.json().catch(()=>null);
        const upstream = body?.error;
        const code = typeof upstream?.code === 'string' && /^[a-z0-9_]{1,80}$/i.test(upstream.code) ? upstream.code : null;
        const param = typeof upstream?.param === 'string' && /^[a-z0-9_.]{1,80}$/i.test(upstream.param) ? upstream.param : null;
        const requestId = response.headers.get('x-request-id');
        const detail = typeof upstream?.message === 'string'
          ? upstream.message.split(credential).join('[anahtar gizlendi]').replace(/\bsk-[a-z0-9_*-]+/gi,'[anahtar gizlendi]').replace(/\s+/g,' ').slice(0,500)
          : '';
        console.error('Görsel API durumu', response.status, code, param, requestId);
        const suffix = [code,param && 'alan: '+param,requestId].filter(Boolean).join(' · ');
        return json(res, 502, {error: 'OpenAI görsel API ('+response.status+'): '+(detail || 'İstek reddedildi.')+(suffix?' ['+suffix+']':''), upstreamStatus:response.status,code,param,requestId});

      }
      const result = await response.json();
      const image = result.data?.[0]?.b64_json;
      if (!image) return json(res, 502, {error: 'Görsel API boş yanıt verdi.'});
      if(record)saveImage({image,mime:'image/png',model:selectedImage,usage:result.usage||null});
      return json(res, 200, {image, ...(record?{mime:'image/png',model:selectedImage,usage:result.usage||null}:{}), ...(design?{design}:{})});
    } catch (error) {
      if(error instanceof ProviderError)return json(res,502,{error:error.message});
      console.error(error.name);
      return json(res, 500, {error: 'İşlem tamamlanamadı. Biraz sonra yeniden dene.'});
    }
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const port = Number(process.env.PORT || 3000);
  createApp({apiKey: process.env.OPENAI_API_KEY,googleKey:process.env.GOOGLE_API_KEY,anthropicKey:process.env.ANTHROPIC_API_KEY, model: process.env.OPENAI_IMAGE_MODEL || undefined, port})
    .listen(port, '127.0.0.1', () => console.log('http://127.0.0.1:' + port));
}
