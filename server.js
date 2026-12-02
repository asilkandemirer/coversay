import {createArchiveStore,ArchiveError,dataDirectory} from './storage.js';
import {createLibraryStore,searchBooks,indexRecord} from './library.js';
import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

import { findReferences } from './public/match.js';
import { plain, shortlist } from './public/workflow.js';
import { team } from './public/team.js';
import { runAgent, ProviderError, settingsFor } from './agents.js';
import { providerFor, textModels, imageModels,defaultImageModel,imagePlan } from './public/models.js';
import {personas as profiles,promptVersion,complementary,assignmentFor} from './public/personas.js';
import {sharedBrief,shelfSelection,researchCatalog,assignmentsFor} from './agent-policy.js';
import {detectKeyProvider} from './public/connections.js';
import {validTeam,styleContract} from './public/production.js';
import {groupSettings} from './public/model-settings.js';
import {createUpdater,UpdateError} from './updates.js';
import { generateGoogle,generateOpenAI,transcribeAudio, testProvider, publishEvaluation } from './providers.js';

const files = new Map([
  ['/', ['public/index.html', 'text/html']],
  ['/app.js', ['public/app.js', 'text/javascript']],
  ['/print.js', ['public/print.js', 'text/javascript']],

  ['/models.js', ['public/models.js', 'text/javascript']],
  ['/model-settings.js', ['public/model-settings.js', 'text/javascript']],
  ['/connections.js', ['public/connections.js', 'text/javascript']],
  ['/production.js', ['public/production.js', 'text/javascript']],
  ['/library-view.js', ['public/library-view.js', 'text/javascript']],
  ['/archive.js', ['public/archive.js', 'text/javascript']],
  ['/voice-input.js', ['public/voice-input.js', 'text/javascript']],
  ['/personas.js', ['public/personas.js', 'text/javascript']],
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
    validTeam(input.designers,[...personas.keys(),...customPeople(input).keys()]) &&
    Array.isArray(input.preferences) && input.preferences.length<=3 && input.preferences.every(v=>typeof v==='string'&&v.length<=100)&&
    (input.styleNote===undefined||typeof input.styleNote==='string'&&input.styleNote.length<=2000)&&
    (input.styleLocked===undefined||typeof input.styleLocked==='boolean');
}
function productionPrompt(snapshot, id, design) {
  return [
    'Create one editorial product mockup of a physical paperback. Show an upright matte book on a neutral bookstore table in soft daylight. The entire book should be visible. No logos.',
    'Typeset this exact title prominently: '+JSON.stringify(snapshot.title),
    snapshot.decisions.author&&snapshot.decisions.author!=='Yazar adı görünmesin'?'Typeset this exact author name: '+JSON.stringify(snapshot.decisions.author):'Do not invent or print an author name.',
    'Independent cover designer persona: '+(personas.get(id)?.[1]||customPeople(snapshot).get(id)?.name)+' '+JSON.stringify(profiles[id]||customPeople(snapshot).get(id)),
    'The author’s cover decisions, including any optional launch, reader, comparison and color details: '+JSON.stringify(snapshot.decisions),
    ...(design ? ['The selected designer’s original cover plan: '+JSON.stringify(design.handoff)] : []),
    'Author visual style contract: '+JSON.stringify(styleContract(snapshot)),
    snapshot.styleLocked?'The author locked these visual constraints. Preserve them while interpreting the story independently.':'Use these as optional preferences, preserving the designer’s independent practice.',
    'The author’s shelf neighbors are positioning context only. Never imitate their covers. This is your individual book-cover commission; use your own visual reasoning.',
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

export function createApp({apiKey, model = defaultImageModel, googleKey, anthropicKey,xaiKey, request = fetch, port = 3000, updater=createUpdater(),library=createLibraryStore(),store=createArchiveStore(':memory:')} = {}) {
  if(model==='gpt-image-1.5')model=defaultImageModel;
  let catalog=[...archive];
  const searchCandidates=new Map(),indexing=new Set();
  const approvals = new Map();
  const credentials={openai:apiKey,google:googleKey,anthropic:anthropicKey,xai:xaiKey};
  const connectionState={};
  let updateBusy=false;
  const publicRefs = new Map(archive.map(ref=>[ref.id,ref]));
  const written = ({id,title,genre,medium,reviewed,screened,needsReview,tags,observation,transfer,index,provenance})=>({id,title,genre,medium,reviewed,screened,needsReview,tags,observation,transfer,index,provenance});
  const bookQueue=[],bookQueued=new Set();let bookWorker=false;
  function enqueueBook(book,supplied={}){
    if(bookQueued.has(book.id)||book.analysis?.status==='complete')return;
    bookQueued.add(book.id);bookQueue.push({book,supplied});void workBooks();
  }
  async function workBooks(){
    if(bookWorker)return;bookWorker=true;
    try{while(bookQueue.length){
      const {book,supplied}=bookQueue.shift();
      const keys={...credentials,...Object.fromEntries(Object.entries(supplied).filter(([,value])=>value))};
      let settings=book.analysis?.settings||groupSettings(store.settings()||{},'nadia');
      if(!keys[settingsFor(settings).provider]){
        const model=textModels.find(([model])=>keys[providerFor(model)]);if(model)settings={model:model[0]};
      }
      const credential=keys[settingsFor(settings).provider];
      if(!credential){await library.update(book.id,{analysis:{...book.analysis,status:'waiting-connection'}});bookQueued.delete(book.id);continue;}
      try{
        await library.update(book.id,{analysis:{...book.analysis,status:'analyzing'}});
        let image;
        if(book.image){try{
          const response=await request(book.image,{signal:AbortSignal.timeout(20000)});
          if(response.ok&&response.headers.get('content-type')?.startsWith('image/')&&Number(response.headers.get('content-length')||0)<4000000){
            const bytes=Buffer.from(await response.arrayBuffer());if(bytes.length<4000000)image='data:'+response.headers.get('content-type').split(';')[0]+';base64,'+bytes.toString('base64');
          }
        }catch{}}
        const result=await runAgent({id:'nadia',payload:{task:'index-book',language:book.analysis?.language||'tr',book,visualEvidence:Boolean(image)},images:image?[image]:[],settings,credential,request});
        await library.update(book.id,{...indexRecord(book,result,{model:result.model,promptVersion,visual:Boolean(image),language:book.analysis?.language||'tr'}),analysis:{status:'complete'}});
      }catch(error){await library.update(book.id,{analysis:{...book.analysis,status:'error',error:error instanceof ProviderError?error.message:'Kitap incelemesi tamamlanamadı.'}});}
      finally{bookQueued.delete(book.id);}
    }}finally{bookWorker=false;}
  }
  return createServer(async (req, res) => {
    const path = new URL(req.url, 'http://localhost').pathname;
    let activeRecord;
    try {
      if(!/^(?:localhost|127\.0\.0\.1)(?::\d+)?$/.test(req.headers.host||''))return json(res,403,{error:'İstek kaynağına izin verilmiyor.'});
      catalog=[...archive,...await library.list()];for(const item of catalog)publicRefs.set(item.id,item);
      const activePort=new URL('http://'+req.headers.host).port;
      const allowedOrigins=['http://localhost','http://127.0.0.1'].map(host=>host+(activePort?':'+activePort:''));
      if(req.method==='POST'&&req.headers.origin&&!allowedOrigins.includes(req.headers.origin))return json(res,403,{error:'İstek kaynağına izin verilmiyor.'});
      if(req.method==='GET'&&path.startsWith('/api/archive/asset/')){const asset=store.asset(path.slice('/api/archive/asset/'.length));if(!asset)return json(res,404,{error:'Görsel bulunamadı.'});res.writeHead(200,{'Content-Type':asset.mime,'Cache-Control':'private, max-age=3600','X-Content-Type-Options':'nosniff'});return res.end(Buffer.from(asset.bytes));}
      if(req.method==='GET'&&path==='/api/archive/gallery')return json(res,200,{rounds:store.gallery()});
      if(req.method==='GET'&&path.startsWith('/api/archive/image/')){const image=store.image(path.slice('/api/archive/image/'.length));if(!image)return json(res,404,{error:'Görsel bulunamadı.'});res.writeHead(200,{'Content-Type':image.mime,'Cache-Control':'private, max-age=86400','X-Content-Type-Options':'nosniff'});return res.end(Buffer.from(image.bytes));}
      if(req.method==='GET'&&path==='/api/archive')return json(res,200,{projects:store.projects(),preferences:store.settings(),counts:store.info()});
      if(req.method==='GET'&&path==='/api/archive/rounds')return json(res,200,{rounds:store.rounds(new URL(req.url,'http://localhost').searchParams.get('project'))});
      if(req.method==='GET'&&path.startsWith('/api/archive/round/'))return json(res,200,{items:store.outputs(decodeURIComponent(path.slice('/api/archive/round/'.length)))});
      if(req.method==='GET'&&path==='/api/archive/export'){
        res.setHeader('Content-Disposition','attachment; filename="coversay-archive.json"');return json(res,200,store.export());
      }
      if(req.method==='GET'&&path==='/api/releases')return json(res,200,JSON.parse(await readFile(new URL('./data/releases.json',import.meta.url),'utf8')));
      if(req.method==='GET'&&path==='/api/capabilities')return json(res,200,{providers:Object.fromEntries(['openai','google','anthropic','xai','github'].map(id=>[id,Boolean(credentials[id])])),connections:connectionState});
      if(req.method==='POST'&&path==='/api/transcribe'){
        if(req.headers['x-coversay-audio-consent']!=='true')return json(res,403,{error:'Sesli giriş için açık kayıt onayı gerekli.'});
        const credential=req.headers.authorization?.match(/^Bearer ([^\s]+)$/)?.[1]||credentials.openai;
        if(!credential)return json(res,503,{error:'Sesli giriş için OpenAI bağlantısı gerekli.'});
        const mime=req.headers['content-type']?.split(';')[0];
        if(!['audio/webm','audio/mp4','audio/ogg','audio/wav','audio/mpeg'].includes(mime))return json(res,415,{error:'Ses biçimi desteklenmiyor.'});
        const chunks=[];let size=0;
        for await(const chunk of req){size+=chunk.length;if(size>10*1024*1024)return json(res,413,{error:'Ses kaydı en fazla 10 MB olabilir.'});chunks.push(chunk);}
        if(!size)return json(res,400,{error:'Ses kaydı boş.'});
        return json(res,200,await transcribeAudio(request,credential,Buffer.concat(chunks),mime));
      }
      if(req.method==='GET'&&path==='/api/library/search'){
        const params=new URL(req.url,'http://localhost').searchParams;
        const books=await searchBooks(params.get('q'),request,params.get('language'));
        for(const book of books)searchCandidates.set(book.id,book);
        while(searchCandidates.size>120)searchCandidates.delete(searchCandidates.keys().next().value);
        return json(res,200,{books:books.map(book=>({...book,added:publicRefs.has(book.id)})),source:'Open Library'});
      }
      if(req.method==='GET'&&path==='/api/version')return json(res,200,{...await updater.local(),promptVersion});
      if (req.method==='GET' && path==='/benchmark.json') return json(res,200,catalog.map(({localFile,...item})=>(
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
      if (req.method !== 'POST' || !['/api/archive/asset','/api/archive/project','/api/archive/round','/api/archive/preferences','/api/archive/delete','/api/library/add','/api/generate','/api/workspace/approve','/api/workspace/render','/api/workspace/retry','/api/workspace/agent','/api/workspace/review','/api/workspace/provider-test','/api/connections/remove','/api/workspace/export','/api/updates/check','/api/updates/apply'].includes(path)) return json(res, 404, {error: 'Sayfa bulunamadı.'});
      if (!req.headers['content-type']?.startsWith('application/json')) return json(res, 415, {error: 'JSON bekleniyor.'});
      let size = 0;
      const chunks = [];
      for await (const chunk of req) {
        size += chunk.length;
        if (size > (path.startsWith('/api/archive/')?70*1024*1024:110000)) {
          json(res, 413, {error: 'İstek çok büyük.'});
          return;
        }
        chunks.push(chunk);
      }
      let input;
      try { input = JSON.parse(Buffer.concat(chunks).toString('utf8')); }
      catch { return json(res, 400, {error: 'JSON okunamadı.'}); }
      if(path==='/api/archive/asset')return json(res,201,store.saveAsset(input));
      if(path==='/api/archive/project')return json(res,200,{project:store.saveProject(input.project)});
      if(path==='/api/archive/round')return json(res,200,store.saveRound(input));
      if(path==='/api/archive/preferences'){store.saveSettings(input.preferences||{});return json(res,200,{saved:true});}
      if(path==='/api/archive/delete'){if(input.confirmed!==true||typeof input.id!=='string')return json(res,400,{error:'Silme onayı gerekli.'});store.removeProject(input.id);return json(res,200,{deleted:true});}
      if(path.startsWith('/api/updates/')){
        if(input?.githubAllowed!==true)return json(res,403,{error:'GitHub bağlantısı kilitli.'});
        if([...approvals.values()].some(r=>r.expires>Date.now()&&(r.pending||r.remaining.size)))return json(res,409,{error:'Açık üretim tamamlanınca güncellemeyi yeniden dene.'});
        if(updateBusy)return json(res,409,{error:'Bir güncelleme işlemi sürüyor.'});
        updateBusy=true;
        try{return json(res,200,path.endsWith('/check')?await updater.check():await updater.apply(input.token));}
        finally{updateBusy=false;}
      }
      const provided=req.headers.authorization?.match(/^Bearer ([^\s]+)$/)?.[1];
      const keys={openai:provided||credentials.openai,google:req.headers['x-coversay-google']||credentials.google,
        anthropic:req.headers['x-coversay-anthropic']||credentials.anthropic,xai:req.headers['x-coversay-xai']||credentials.xai,github:req.headers['x-coversay-github']||credentials.github};
      if(path==='/api/connections/remove'){
        if(!['openai','google','anthropic','xai','github'].includes(input?.provider))return json(res,400,{error:'Sağlayıcı geçersiz.'});
        delete credentials[input.provider];delete connectionState[input.provider];return json(res,200,{ok:true});
      }
      if(path==='/api/workspace/provider-test'){
        const provider=input?.provider;
        if(!['openai','google','anthropic','xai','github'].includes(provider)||!keys[provider]||(provider==='github'&&input.githubAllowed!==true))
          return json(res,400,{error:'Bağlantı kapalı veya anahtar eksik.'});
        const detected=detectKeyProvider(keys[provider]);
        if(input.connect&&detected&&detected!==provider)return json(res,400,{error:'Anahtar biçimi seçilen sağlayıcıyla eşleşmiyor. Sağlayıcıyı kontrol et.'});
        try{
          const result=await testProvider(request,provider,keys[provider]);
          if(input.connect)credentials[provider]=keys[provider];
          connectionState[provider]={status:'verified',checkedAt:new Date().toISOString(),models:result.models};
          if(provider!=='github')for(const book of await library.list())if(book.analysis&&book.analysis.status!=='complete')enqueueBook(book);
          return json(res,200,{ok:true,...connectionState[provider]});
        }catch(error){
          if(!input.connect||keys[provider]===credentials[provider])connectionState[provider]={status:'error',checkedAt:new Date().toISOString(),error:error instanceof ProviderError?error.message:'Bağlantı testi tamamlanamadı.'};
          return json(res,502,{error:error instanceof ProviderError?error.message:'Model listesi alınamadı. Sağlayıcıyı ve ağ bağlantısını kontrol et.'});
        }
      }
      if(path==='/api/workspace/export'){
        if(input?.githubAllowed!==true||!keys.github)return json(res,403,{error:'GitHub bağlantısı kapalı.'});
        if(typeof input.summary!=='string'||!input.summary.trim()||input.summary.length>25000)return json(res,400,{error:'Geçerli değerlendirme gerekli.'});
        const issue=await publishEvaluation(request,keys.github,input.summary);
        return json(res,201,{url:issue?.html_url});
      }
      if(path==='/api/library/add'){
        const candidate=searchCandidates.get(input?.id);
        if(!candidate)return json(res,400,{error:'Önce kitabı web aramasından seç.'});
        const existing=(await library.list()).find(book=>book.id===candidate.id);
        if(existing)return json(res,200,{book:existing,existing:true});
        const metadata=indexRecord(candidate,{summary:'',handoff:''},{model:null,promptVersion,visual:false,language:input.language});
        const book=await library.add({...metadata,analysis:{status:'queued',settings:input.settings,language:input.language||'tr'}});
        publicRefs.set(book.id,book);enqueueBook(book,keys);return json(res,201,{book});
      }
      let credential=keys.openai;
      if(path==='/api/workspace/agent'){
        const id=input?.id;
        if(!['mara','nadia','iris'].includes(id)||typeof input?.brief!=='string'||input.brief.length>24000)
          return json(res,400,{error:'Geçerli bir ajan ve kitap metni gerekli.'});
        credential=keys[settingsFor(input.settings).provider];
        if(!credential)return json(res,503,{error:'Bu ajanın seçtiği sağlayıcının API anahtarı gerekli.'});
        if(input.authorSelectedDesigners!==undefined&&!validTeam(input.authorSelectedDesigners,[...personas.keys(),...customPeople(input).keys()]))return json(res,400,{error:'En az bir geçerli tasarımcı seç.'});
        const shelf=shelfSelection(input.authorShelfIds,catalog);
        const refs=id==='mara'?[]:researchCatalog(catalog,{id,genre:input.decisions?.genre,book:input.brief,shelf});
        const previous=id==='nadia'?{mara:sharedBrief(input.previous?.mara?.brief,input.decisions)}:
          id==='iris'?{strategy:sharedBrief(input.previous?.nadia?.brief,input.decisions)}:{};
        const payload={language:input.language,designerUsage:input.designerUsage,authorSelectedDesigners:input.authorSelectedDesigners,authorStyle:styleContract(input),book:input.brief.slice(0,14000),decisions:input.decisions,context:previous,
          authorAnswer:typeof input.authorAnswer==='string'?input.authorAnswer.slice(0,2000):'',
          authorShelf:shelf.map(({id,title,author})=>({id,title,author,purpose:'Shelf compatibility only; forbidden as a visual reference'})),
          catalog:refs.map(written),designers:id==='iris'?[...personas.values()].map(row=>({id:row[0],name:row[1],role:row[2],bio:row[5],practice:profiles[row[0]]})).concat([...customPeople(input).values()]):[]};
        const result=await runAgent({id,payload,settings:input.settings,credential,request});
        result.references=result.references.filter(ref=>refs.some(item=>item.id===ref));
        result.research=result.research.filter(r=>result.references.includes(r.id));
        if(id==='iris'){
          const people=[...customPeople(input).values()];
          const picked=input.authorSelectedDesigners||result.designers.filter(id=>personas.has(id)||customPeople(input).has(id));
          if(!input.authorSelectedDesigners&&!complementary(picked,people))return json(res,422,{error:'Iris üç farklı çalışma yöntemi seçmeli. Planı yeniden hazırlayabilirsin.'});
          result.designers=picked;result.assignments=assignmentsFor(result,picked,people);
        }
        return json(res,200,result);
      }
      if(path==='/api/workspace/review'){
        const record=approvals.get(input?.approval);
        if(!record?.snapshot.live || record.expires<Date.now() || record.pending || record.remaining.size || record.reviewed)
          return json(res,403,{error:'Analist için tamamlanmış üretim onayı gerekiyor.'});
        const eligible=record.snapshot.designers.flatMap(id=>record.images.get(id)||[]);
        credential=keys[settingsFor(groupSettings(record.snapshot,'analyst')).provider];
        if(!eligible.length||!credential)return json(res,400,{error:'Değerlendirilebilir çıktı yok.'});
        record.reviewed=true;
        record.pending++;activeRecord=record;
        try {
          const result=await runAgent({id:'analyst',payload:{book:record.snapshot.title,decisions:record.snapshot.decisions,
            language:record.snapshot.language,candidates:eligible.map((_,i)=>'A'+String(i+1).padStart(2,'0'))},images:eligible.map(v=>'data:'+v.mime+';base64,'+v.image),
            settings:groupSettings(record.snapshot,'analyst'),credential,request});
          return json(res,200,result);
        } catch(error){record.reviewed=false;throw error;}
      }
      if(path==='/api/workspace/approve'){
        if(updateBusy)return json(res,409,{error:'Güncelleme işleminin tamamlanmasını bekle.'});
        if(!validSnapshot(input))return json(res,400,{error:'Kararlar ve en az bir tasarımcı eksiksiz olmalı.'});
        if(input.authorShelfIds!==undefined&&(!Array.isArray(input.authorShelfIds)||input.authorShelfIds.length>3||new Set(input.authorShelfIds).size!==input.authorShelfIds.length||input.authorShelfIds.some(id=>!publicRefs.has(id))))
          return json(res,400,{error:'Yazar seçkisi en fazla üç katalog kitabı içermeli.'});
        for(const id of input.designers){
          const plan=imagePlan({...input,imageModel:input.imageModel||model},id);
          if(new Set(plan).size!==plan.length||plan.some(m=>!providerFor(m,imageModels)))return json(res,400,{error:'Birbirinden farklı, desteklenen görsel modeller seç.'});
          const missing=plan.map(m=>providerFor(m,imageModels)).filter(p=>!keys[p]);
          if(missing.length)return json(res,503,{error:[...new Set(missing)].join(', ')+' görsel API anahtarı eksik. Ayarlar → Bağlantılar bölümünü kontrol et.'});
          if(input.live&&!keys[settingsFor(groupSettings(input,id)).provider])return json(res,503,{error:'Tasarımcının metin modeli için API anahtarı eksik.'});
        }
        const now=Date.now();
        for(const [id,value] of approvals)if(value.expires<now)approvals.delete(id);
        if(approvals.size>=100) return json(res,429,{error:'Çok fazla açık üretim onayı.'});
        const approval=randomUUID();
        approvals.set(approval,{snapshot:input,remaining:new Set(input.designers),images:new Map(),failures:new Map(),pending:0,expires:now+1800000});
        return json(res,201,{approval,planned:input.designers.map(id=>({id,models:imagePlan({...input,imageModel:input.imageModel||model},id)}))});
      }
      if(path==='/api/workspace/retry'){
        const record=approvals.get(input?.approval);
        const failureKey=input?.id+':'+input?.model;
        const failed=record?.failures.get(failureKey);
        if(!record||record.expires<Date.now()||!failed||input.confirmed!==true||record.pending)
          return json(res,403,{error:'Yeniden denemek için geçerli, tamamlanmış tur ve yeni onay gerekli.'});
        const provider=providerFor(input.model,imageModels);
        if(!keys[provider])return json(res,503,{error:provider+' API anahtarı gerekli.'});
        record.failures.delete(failureKey);record.pending++;activeRecord=record;record.reviewed=false;
        try{
          const result=provider==='google'?await generateGoogle(request,keys.google,input.model,failed.prompt):await generateOpenAI(request,keys.openai,input.model,failed.prompt);
          const variant={...result,model:input.model};
          store.saveOutput({roundId:record.snapshot.roundId||input.approval,projectId:record.snapshot.projectId,title:record.snapshot.title,item:{id:input.id,...variant,design:failed.design}});
          record.images.set(input.id,[...(record.images.get(input.id)||[]),variant]);
          return json(res,200,{...variant,design:failed.design});
        }catch(error){record.failures.set(failureKey,failed);throw error;}
      }
      let prompt;
      let design;
      let record;
      let selectedImage=model;
      if(path==='/api/workspace/render'){
        record=approvals.get(input?.approval);
        if(!record||record.expires<Date.now()||!record.remaining.has(input?.id))return json(res,403,{error:'Bu tasarım için geçerli yazar onayı gerekli.'});
        selectedImage=record.snapshot.imageModel||model;
        if(!providerFor(selectedImage,imageModels)&&selectedImage!==model)return json(res,400,{error:'Görsel model seçimi geçersiz.'});
        record.remaining.delete(input.id);
        record.pending++;activeRecord=record;
        if(record.snapshot.live){
          {
            const settings=groupSettings(record.snapshot,input.id);
            const designerProvider=settingsFor(settings).provider;
            if(!keys[designerProvider])return json(res,503,{error:'Tasarımcının metin modeli için API anahtarı gerekli.'});
            const shelf=shelfSelection(record.snapshot.authorShelfIds,catalog);
            const ownCatalog=researchCatalog(catalog,{id:input.id,genre:record.snapshot.decisions.genre,book:record.snapshot.brief,shelf});
            const assignment=assignmentFor(input.id,customPeople(record.snapshot).get(input.id));
            const payload={phase:'research',authorStyle:styleContract(record.snapshot),language:record.snapshot.language,title:record.snapshot.title,book:record.snapshot.brief.slice(0,14000),
              decisions:record.snapshot.decisions,assignment,
              authorShelf:shelf.map(({id,title,author})=>({id,title,author,purpose:'Shelf compatibility only; forbidden as a visual reference'})),
              catalog:ownCatalog.map(written)};
            const run=(payload,images=[])=>runAgent({id:input.id,custom:customPeople(record.snapshot).get(input.id),payload,images,settings,credential:keys[designerProvider],request});
            const research=await run(payload);
            const refs=[...new Set(research.references)].map(id=>ownCatalog.find(r=>r.id===id)).filter(Boolean).slice(0,3);
            if(refs.length){
              const visualInputs=await Promise.all(refs.map(async ref=>{
                let image=null;
                if(designerProvider!=='google')image=ref.image?.startsWith('https://')?ref.image:null;
                else if(ref.localFile){try{image='data:image/jpeg;base64,'+(await readFile(new URL('../kapak-inceleme-90/'+ref.localFile,import.meta.url))).toString('base64');}catch{ /* Written evidence remains available. */ }}
                return {id:ref.id,image};
              }));
              const images=visualInputs.map(ref=>ref.image).filter(Boolean);
              design=await run({...payload,phase:'compose',catalog:refs.map(written),ownResearch:{summary:research.summary,handoff:research.handoff,research:research.research},
                visualInputs:visualInputs.map(({id,image})=>({id,available:Boolean(image)})),
                evidence:images.length?'Only the supplied images were available.':'No images available; use written evidence only and state this limitation.'},images);
              design.references=design.references.filter(id=>refs.some(ref=>ref.id===id));
              design.research=design.research.filter(r=>design.references.includes(r.id));
              design.researchStage={summary:research.summary,research:research.research,model:research.model,usage:research.usage};
            }else design={...research,references:[],research:[]};
            design.assignment=assignment;
          }
        }
        prompt=productionPrompt(record.snapshot,input.id,design);
      }else prompt=buildPrompt(input);
      if (!prompt) return json(res, 400, {error: 'Geçerli bir yaklaşım ve 8–1600 karakterlik konu gerekli.'});
      const saveImage=variant=>{
        if(record)store.saveOutput({roundId:record.snapshot.roundId||input.approval,projectId:record.snapshot.projectId,title:record.snapshot.title,item:{id:input.id,...variant,...(design?{design}:{})}});
        if(record?.snapshot.live){
          const list=record.images.get(input.id)||[];
          record.images.set(input.id,[...list,variant]);
        }
        return variant;
      };
      const openaiImage=imageModel=>generateOpenAI(request,keys.openai,imageModel,prompt);
      if(record){
        const models=imagePlan({...record.snapshot,imageModel:record.snapshot.imageModel||model},input.id);
        const variants=await Promise.all(models.map(async imageModel=>{
          const provider=providerFor(imageModel,imageModels)||'openai';
          if(!keys[provider]){record.failures.set(input.id+':'+imageModel,{prompt,design});return {model:imageModel,retryable:true,error:provider+' API anahtarı eksik.'};}
          try{
            const result=provider==='google'?await generateGoogle(request,keys.google,imageModel,prompt):await openaiImage(imageModel);
            return saveImage({...result,model:imageModel});
          }catch(error){record.failures.set(input.id+':'+imageModel,{prompt,design});return {model:imageModel,retryable:true,error:error instanceof ProviderError?error.message:error.name==='TimeoutError'?'Sağlayıcı zaman aşımına uğradı.':error.message||'Görsel üretilemedi.'};}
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
      if(error instanceof ArchiveError)return json(res,400,{error:error.message});
      if(error instanceof UpdateError)return json(res,409,{error:error.message});
      if(error instanceof ProviderError)return json(res,502,{error:error.message});
      console.error(error.name);
      return json(res, 500, {error: 'İşlem tamamlanamadı. Biraz sonra yeniden dene.'});
    } finally {if(activeRecord)activeRecord.pending--;}
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const port = Number(process.env.PORT || 3000);
  const app=createApp({store:createArchiveStore(),apiKey: process.env.OPENAI_API_KEY,googleKey:process.env.GOOGLE_API_KEY,anthropicKey:process.env.ANTHROPIC_API_KEY,xaiKey:process.env.XAI_API_KEY, model: process.env.OPENAI_IMAGE_MODEL || undefined, port});
  app.listen(port,'127.0.0.1',()=>{console.log('http://127.0.0.1:'+app.address().port);});
  process.on('SIGTERM',()=>{app.close(()=>process.exit(0));setTimeout(()=>process.exit(0),360000).unref();});
}
