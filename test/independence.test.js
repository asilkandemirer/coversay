import {test} from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {createApp} from '../server.js';
import {researchCatalog} from '../agent-policy.js';
import {instructionsFor} from '../agents.js';
import {imagePlan} from '../public/models.js';
async function server(t,options){
  const app=createApp(options);t.after(()=>app.close());app.listen(0,'127.0.0.1');await once(app,'listening');
  const base='http://127.0.0.1:'+app.address().port;
  return {base,post:(path,data)=>fetch(base+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)})};
}
const snapshot={title:'Ev',brief:'Bir ev kaybolur',decisions:{audience:'Yetişkin',genre:'Edebî kurgu',tone:'Hüzün'},designers:['nell','kit','june'],preferences:[]};
test('persona araştırması tekniğe göre ayrışır ve yazarın diğer baskısını da dışlar',()=>{
  const catalog=[{id:'a',title:'Neighbor',genre:'literary-fiction',tags:[]},{id:'a2',title:'Neighbor',genre:'literary-fiction',tags:[]},
    {id:'p',title:'A photograph',medium:'photo',tags:[]},{id:'t',title:'A letter',medium:'type',tags:[]}];
  const options={shelf:[catalog[0]],genre:'Edebî kurgu'};
  assert.deepEqual(researchCatalog(catalog,{...options,id:'leonie'}).map(r=>r.id),['p','t']);
  assert.deepEqual(researchCatalog(catalog,{...options,id:'june'}).map(r=>r.id),['t','p']);
  assert.match(instructionsFor('june',{name:'June',role:'Designer',bio:''}),/letterforms/);
});
test('Iris yalnızca semantik stratejiyi alır ve her tasarımcıya farklı görev üretir',async t=>{
  let payload;
  const {post}=await server(t,{apiKey:'fixture',request:async(url,options)=>{
    payload=JSON.parse(JSON.parse(options.body).input[0].content[0].text);
    return Response.json({output:[{content:[{type:'output_text',text:JSON.stringify({summary:'Üç yöntem',handoff:'Yön',designers:['nell','leonie','june'],references:[],assignments:[]})}]}]});
  }});
  const response=await post('/api/workspace/agent',{id:'iris',brief:snapshot.brief,decisions:snapshot.decisions,
    previous:{nadia:{brief:{premise:'Ev kaybolur',emotionalArc:'Kayıp ve merak'},references:['SECRET_REF'],handoff:'Do not forward SECRET_BOOK'}}});
  assert.equal(response.status,200);const result=await response.json();
  assert.doesNotMatch(JSON.stringify(payload),/SECRET_REF|SECRET_BOOK/);
  assert.equal(payload.context.strategy.premise,'Ev kaybolur');
  assert.equal(new Set(result.assignments.map(a=>a.approach)).size,3);
  assert.deepEqual(result.assignments.map(a=>a.designer),['nell','leonie','june']);
});
test('çift modelde kısmi hata başarılı görseli korur; yeniden deneme yalnızca hatalı modeli çağırır',async t=>{
  const calls=[];let fail=true;
  const {post}=await server(t,{apiKey:'fixture',googleKey:'fixture',request:async(url,options)=>{
    calls.push({url,body:JSON.parse(options.body)});
    if(url.includes('googleapis')){
      if(fail)return Response.json({error:{code:'RESOURCE_EXHAUSTED',message:'Quota exhausted'}},{status:429});
      return Response.json({candidates:[{content:{parts:[{inlineData:{data:'Z29vZ2xl',mimeType:'image/jpeg'}}]}}]});
    }
    return Response.json({data:[{b64_json:'b3BlbmFp'}]});
  }});
  const approved=await post('/api/workspace/approve',{...snapshot,dual:true});const {approval}=await approved.json();
  assert.equal(approved.status,201);
  const first=await (await post('/api/workspace/render',{approval,id:'nell'})).json();
  assert.equal(first.variants.length,2);assert.equal(first.variants[0].image,'b3BlbmFp');
  assert.match(first.variants[1].error,/Quota exhausted/);assert.equal(first.variants[1].retryable,true);
  assert.equal((await post('/api/workspace/retry',{approval,id:'nell',model:first.variants[0].model,confirmed:true})).status,403);
  assert.equal((await post('/api/workspace/retry',{approval,id:'nell',model:first.variants[1].model})).status,403);
  fail=false;
  const retried=await post('/api/workspace/retry',{approval,id:'nell',model:first.variants[1].model,confirmed:true});
  assert.equal(retried.status,200);assert.equal((await retried.json()).image,'Z29vZ2xl');
  assert.equal(calls.length,3);assert.equal(calls.filter(c=>c.url.includes('openai')).length,1);
  assert.equal((await post('/api/workspace/retry',{approval,id:'nell',model:first.variants[1].model,confirmed:true})).status,403);
});
test('aynı sağlayıcının iki farklı modeli desteklenir; yinelenen model ve eksik anahtar onaydan önce durur',async t=>{
  const models=[];
  const {post}=await server(t,{apiKey:'fixture',request:async(url,options)=>{models.push(JSON.parse(options.body).model);return Response.json({data:[{b64_json:'aW1n'}]});}});
  assert.deepEqual(imagePlan({dual:true,imageModel:'gpt-image-2.6-flare',secondImageModel:'gpt-image-2.6-sunburst'},'nell'),['gpt-image-2.6-flare','gpt-image-2.6-sunburst']);
  assert.equal((await post('/api/workspace/approve',{...snapshot,dual:true})).status,503);
  assert.equal((await post('/api/workspace/approve',{...snapshot,dual:true,secondImageModel:'gpt-image-2.6-flare'})).status,400);
  assert.deepEqual(models,[]);
  const response=await post('/api/workspace/approve',{...snapshot,dual:true,secondImageModel:'gpt-image-2.6-sunburst'});
  const {approval}=await response.json();assert.equal(response.status,201);
  await post('/api/workspace/render',{approval,id:'nell'});
  assert.deepEqual(models,['gpt-image-2.6-flare','gpt-image-2.6-sunburst']);
});
test('sürüm okuma GitHub sorgulamaz; güncelleme sorgusu ve uygulama açık GitHub izni ister',async t=>{
  const calls=[];
  const {base,post}=await server(t,{updater:{local:async()=>({version:'0.3.0'}),check:async()=>{calls.push('check');return {available:false};},apply:async token=>{calls.push(token);return {updated:true};}}});
  assert.equal((await (await fetch(base+'/api/version')).json()).version,'0.3.0');assert.deepEqual(calls,[]);
  assert.equal((await post('/api/updates/check',{})).status,403);assert.deepEqual(calls,[]);
  assert.equal((await post('/api/updates/check',{githubAllowed:true})).status,200);
  assert.equal((await post('/api/updates/apply',{token:'x'})).status,403);
  assert.deepEqual(calls,['check']);
});
