import {test} from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {mkdtemp,rm,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fresh,applyBookContext,nextQuestion,delegateIntake,intakeFields,choose} from '../public/workflow.js';
import {dictionary,translate} from '../public/language.js';
import {researchCatalog} from '../agent-policy.js';
import {createApp} from '../server.js';
import {createLibraryStore} from '../library.js';
import {audioEnergy} from '../public/voice-input.js';

test('bilinen tür ve çocuk okuru tekrar sorulmaz; tüm kalan sorular giriş yolundan bağımsız görünür',()=>{
  const state=fresh();state.brief='Kitap adı: Küçük Yolcu\nYazar: Ada Deniz\nBu bir çocuk hikayesi.';
  applyBookContext(state,state.brief);
  assert.equal(state.title,'Küçük Yolcu');assert.equal(state.decisions.author.value,'Ada Deniz');
  assert.equal(state.decisions.genre.value,'Çocuk edebiyatı');assert.equal(state.decisions.audience.value,'Çocuklar');
  const asked=[];while(nextQuestion(state)){const q=nextQuestion(state);asked.push(q.key);state.skipped.push(q.key);}
  assert.ok(asked.includes('releaseSeason'));assert.ok(asked.includes('readalikes'));assert.ok(!asked.includes('genre'));assert.ok(!asked.includes('audience'));
  assert.equal(new Set(asked).size,asked.length);
});
test('tüm süreci ekibe bırak yaratıcı kararları doldurur; kişisel bilgiler yanıt veya açık atlama ister',()=>{
  const state=fresh();state.brief='Bir kıyı kasabasında geçen psikolojik gerilim.';applyBookContext(state,state.brief);
  state.livePlan={mara:{proposals:{title:'Dalgaların Susturduğu',tone:'Tekinsizlik',readerExpectation:'Tedirgin edici bir keşif'}}};
  delegateIntake(state,[{id:'a',title:'Neighbor',genre:'crime-thriller'}]);
  assert.equal(state.title,'Dalgaların Susturduğu');assert.equal(state.decisions.genre.source,'text');
  assert.ok(intakeFields.filter(q=>q.creative).every(q=>state.decisions[q.key]?.value));
  assert.equal(nextQuestion(state).key,'author');state.skipped.push('author');
  assert.equal(nextQuestion(state).key,'releaseSeason');state.skipped.push('releaseSeason');assert.equal(nextQuestion(state),undefined);
  assert.equal(state.decisions.author,undefined);assert.equal(state.decisions.releaseSeason,undefined);
});
test('sabit sorular ve seçenekler iki dilde bulunur; değişkenli kopya anlam ve değerleri korur',()=>{
  for(const q of intakeFields)for(const key of [q.label,q.ask,...q.options])assert.ok(dictionary[key]?.tr&&dictionary[key]?.en,key);
  assert.equal(translate('Kapakta hangi yazar adı yer alsın?','en'),'What author name would you like on the cover?');
  assert.equal(translate('{count} kitap','en',{count:72}),'72 books');
  assert.equal(translate('Benchmark','tr'),'Kütüphane');
  assert.equal(translate('{count} kitap','en',{count:1}),'1 book');
  assert.equal(translate('{count} tasarımcı','en',{count:1}),'1 designer');
});
test('aynı türde farklı metinler tasarımcı ve katalog çeşitliliği sağlar; daha az çalışmış ekip tercih edilir',()=>{
  const teams=Array.from({length:16},(_,i)=>choose('Gerilim',[],'Book '+i).sort().join(','));assert.ok(new Set(teams).size>4);
  const usage={nell:{deliveries:100},kit:{deliveries:100},martin:{deliveries:100}};
  assert.ok(choose('Gerilim',[],'Book',usage).every(id=>!usage[id]));
  const catalog=Array.from({length:100},(_,i)=>({id:'entry-'+i,title:'Book '+i,genre:'literary-fiction',tags:[]}));
  assert.notDeepEqual(researchCatalog(catalog,{id:'june',book:'A river'}),researchCatalog(catalog,{id:'june',book:'An office'}));
});
test('gerçek ses seviyesi sessizlikte sıfırdır ve genlikle artar',()=>{
  assert.equal(audioEnergy(new Uint8Array([128,128,128])),0);
  assert.ok(audioEnergy(new Uint8Array([64,192]))>audioEnergy(new Uint8Array([120,136])));
});

test('web arama → Nadia analizi → kalıcı kütüphane; yinelenen kayıt ve keyfi URL engellenir',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'coversay-library-'));t.after(()=>rm(dir,{recursive:true,force:true}));
  const file=join(dir,'library.json'),library=createLibraryStore(file),calls=[];
  const request=async(url,options)=>{
    calls.push({url,options});
    if(url.startsWith('https://openlibrary.org/search.json'))return Response.json({docs:[{key:'/works/OL1W',title:'Known Book',author_name:['Known Author'],cover_i:123,subject:['Mystery']},{key:'https://evil.example',title:'Invalid'}]});
    if(url.startsWith('https://covers.openlibrary.org/'))return new Response(new Uint8Array([1,2,3]),{headers:{'content-type':'image/jpeg'}});
    const body=JSON.parse(options.body),payload=JSON.parse(body.input[0].content[0].text);
    assert.equal(payload.task,'index-book');assert.equal(payload.visualEvidence,true);
    assert.equal(body.input[0].content.filter(part=>part.type==='input_image').length,1);
    return Response.json({output:[{content:[{type:'output_text',text:JSON.stringify({summary:'A compact typographic hierarchy.',handoff:'Use contrast of scale, without copying the lettering.'})}]}]});
  };
  const app=createApp({library,apiKey:'secret-fixture',request});t.after(()=>app.close());app.listen(0,'127.0.0.1');await once(app,'listening');const base='http://127.0.0.1:'+app.address().port;
  const post=data=>fetch(base+'/api/library/add',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
  assert.equal((await post({id:'ol-OL1W',source:'http://127.0.0.1:1'})).status,400);assert.equal(calls.length,0);
  const search=await (await fetch(base+'/api/library/search?q=Known')).json();assert.equal(search.books.length,1);
  const result=await post({id:search.books[0].id,language:'en'});assert.equal(result.status,201);let {book}=await result.json();
  for(let attempt=0;attempt<100;attempt++){book=(await library.list()).find(row=>row.id===book.id);if(book.analysis?.status==='complete')break;await new Promise(resolve=>setTimeout(resolve,10));}
  assert.equal(book.analysis.status,'complete');
  assert.equal(book.provenance.indexer,'nadia');assert.equal(book.provenance.visual,true);assert.equal(book.reviewed,false);assert.equal(book.genre,'crime-thriller');
  assert.ok((await (await fetch(base+'/benchmark.json')).json()).some(row=>row.id===book.id));
  assert.equal((await post({id:book.id})).status,200);assert.equal(calls.filter(call=>call.url.includes('/responses')).length,1);
  assert.equal((await createLibraryStore(file).list()).length,1);const contents=await readFile(file,'utf8');assert.doesNotMatch(contents,/secret-fixture|base64|manuscript/);
});

test('tasarımcı istekleri serbest Iris görevi, meslektaş adı ve başka tasarımcı teslimi taşımaz',async t=>{
  const payloads=[];
  const app=createApp({apiKey:'fixture',request:async(url,options)=>{
    const body=JSON.parse(options.body);
    if(url.endsWith('/images/generations'))return Response.json({data:[{b64_json:'aW1n'}]});
    payloads.push({system:body.instructions,payload:JSON.parse(body.input[0].content[0].text)});
    return Response.json({output:[{content:[{type:'output_text',text:JSON.stringify({summary:'Own reading',handoff:'Own concept',references:[]})}]}]});
  }});t.after(()=>app.close());app.listen(0,'127.0.0.1');await once(app,'listening');const base='http://127.0.0.1:'+app.address().port;
  const post=(path,data)=>fetch(base+'/api/workspace/'+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
  const approved=await post('approve',{title:'Ev',brief:'Bir ev kaybolur.',decisions:{audience:'Yetişkin',genre:'Edebî kurgu',tone:'Merak'},designers:['nell','june'],preferences:[],live:true,
    assignments:[{designer:'nell',approach:'Leonie Varga SECRET_PEER',question:'SECRET_OTHER_CONCEPT',avoid:'SECRET_REFERENCE',rationale:'SECRET_DIRECTION'}],otherDesigns:{june:'SECRET_DELIVERY'}});
  const {approval}=await approved.json();assert.equal(approved.status,201);
  assert.equal((await post('render',{approval,id:'nell'})).status,200);
  assert.equal(payloads.length,1);assert.doesNotMatch(JSON.stringify(payloads),/SECRET_|Leonie Varga|June Okafor|Nadia Mercer|Iris Bell/);
  assert.match(payloads[0].system,/single commission/);assert.ok(!('designers' in payloads[0].payload));
});

test('başlık ve yazar satırları içeren mevcut kitap, metadata etiketi gerektirmeden tanınır',()=>{
  const state=fresh();state.brief='Plaza Bülbülü\nOksana Aksu\n\nHayatını müzik ile kazanmak isteyen fakat bunu nasıl yapacağını bilemeyen bir adamın beyaz yaka olarak hayatta kalma hikayesi.';
  applyBookContext(state,state.brief);assert.equal(state.decisions.title.value,'Plaza Bülbülü');assert.equal(state.decisions.author.value,'Oksana Aksu');assert.equal(nextQuestion(state).key,'audience');
});
