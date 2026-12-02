import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createApp } from '../server.js';
import { choose, shortlist } from '../public/workflow.js';

test('tercihler tasarımcı ekibini, tür benchmark seçkisini değiştirir', () => {
  assert.equal(choose('Gerilim',['photo']).length,3);
  assert.ok(choose('Gerilim',['photo']).includes('leonie'));
  assert.deepEqual(shortlist([{genre:'edebi'},{genre:'crime-thriller'}],'Gerilim'),[{genre:'crime-thriller'}]);
});

test('üretim her tasarımcı için yalnızca bir kez kullanılabilen onay ister', async t => {
  const calls=[];
  const app=createApp({apiKey:'test',request:async (url,opts)=>{
    calls.push(JSON.parse(opts.body).prompt);
    return Response.json({data:[{b64_json:'cG5n'}]});
  }});
  t.after(()=>app.close());
  app.listen(0,'127.0.0.1');
  await once(app,'listening');
  const base='http://127.0.0.1:'+app.address().port;
  const post=(path,data)=>fetch(base+'/api/workspace/'+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
  const blocked=await post('render',{id:'nell'});
  assert.equal(blocked.status,403);
  assert.equal(calls.length,0);
  const response=await post('approve',{title:'Kayıp ev',brief:'Bir ev kaybolur',decisions:{audience:'Yetişkin',genre:'Edebî kurgu',tone:'Merak'},designers:['nell','martin','june'],preferences:[]});
  assert.equal(response.status,201);
  const {approval}=await response.json();
  assert.equal((await post('render',{approval,id:'kit'})).status,403);
  assert.equal((await post('render',{approval,id:'nell'})).status,200);
  assert.equal((await post('render',{approval,id:'nell'})).status,403);
  assert.equal((await post('render',{approval,id:'martin'})).status,200);
  assert.equal((await post('render',{approval,id:'june'})).status,200);
  assert.equal(calls.length,3);
  assert.match(calls[0],/Nell Ayodele/);
  assert.match(calls[0],/Kayıp ev/);
  assert.match(calls[1],/Martin Vale/);
});

test('psikolojik gerilim metinden alınır ve yaş grubu çelişkisi açık kalır', async () => {
  const {applyBookContext}=await import('../public/workflow.js');
  const state={decisions:{audience:{value:'Genç yetişkin',source:'author'},genre:{value:'Edebî kurgu',source:'assumed'}}};
  const conflicts=applyBookContext(state,'Kitap yetişkinlere yönelik edebî bir psikolojik gerilim. Okur önce gülümsesin, sonra neye güldüğünü sorgulasın.');
  assert.equal(state.decisions.genre.value,'Psikolojik gerilim');
  assert.equal(state.decisions.tone.value,'Kara mizah ve tekinsizlik');
  assert.equal(conflicts[0].current,'Genç yetişkin');
  assert.deepEqual(shortlist([{genre:'crime-thriller'}],'Psikolojik gerilim'),[{genre:'crime-thriller'}]);
});

test('API hatası gerçek kodu taşır ve anahtarı gizler',async t=>{
  const credential='sk-test-not-a-real-key';
  const app=createApp({apiKey:credential,request:async()=>Response.json(
    {error:{code:'billing_hard_limit_reached',message:'Billing hard limit reached. '+credential}},
    {status:400,headers:{'x-request-id':'req_fixture'}})});
  t.after(()=>app.close());
  app.listen(0,'127.0.0.1');await once(app,'listening');
  const response=await fetch('http://127.0.0.1:'+app.address().port+'/api/generate',{
    method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({brief:'Sisli kıyı kasabası',direction:'symbol',genre:'edebi'}),
  });
  const result=await response.json();
  assert.equal(result.upstreamStatus,400);
  assert.equal(result.code,'billing_hard_limit_reached');
  assert.match(result.error,/Billing hard limit reached/);
  assert.ok(!result.error.includes(credential));
});

test('canlı akışta herkes kendi referansını seçer; yazar seçkisi araştırmadan dışlanır',async t=>{
  const calls=[];
  const app=createApp({apiKey:'test',request:async(url,options)=>{
    const body=JSON.parse(options.body);
    calls.push({url,body});
    if(url.endsWith('/images/generations'))return Response.json({data:[{b64_json:'cG5n'}]});
    const payload=JSON.parse(body.input[0].content[0].text);
    const handoff={summary:'Kısa özet',handoff:'Yeni karar',question:'',options:[],references:payload.catalog?.[0]?[payload.catalog[0].id]:[],designers:[],research:[]};
    return Response.json({output:[{content:[{type:'output_text',text:JSON.stringify(handoff)}]}]});
  }});
  t.after(()=>app.close());
  app.listen(0,'127.0.0.1');await once(app,'listening');
  const base='http://127.0.0.1:'+app.address().port;
  const post=(path,data)=>fetch(base+'/api/workspace/'+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
  const ref=(await (await fetch(base+'/benchmark.json')).json())[0];
  const decisions={audience:'Yetişkin',genre:'Edebî kurgu',tone:'Hüzün'};
  const strategy=await post('agent',{id:'nadia',brief:'Bir ev kaybolur',decisions,authorShelfIds:[ref.id],previous:{mara:{brief:{premise:'Kayıp ev'}}},settings:{model:'gpt-5-mini',effort:'medium'}});
  assert.equal(strategy.status,200);
  assert.deepEqual(calls[0].body.reasoning,{effort:'medium'});
  assert.equal(calls[0].body.input[0].content.length,1);
  const payload=JSON.parse(calls[0].body.input[0].content[0].text);
  assert.ok(payload.catalog.every(r=>r.id!==ref.id&&r.title!==ref.title));
  assert.ok(!JSON.stringify(payload).includes(ref.image));
  assert.equal(payload.authorShelf[0].id,ref.id);
  const response=await post('approve',{title:'Ev',brief:'Bir ev kaybolur',decisions,designers:['nell','kit','june'],preferences:[],live:true,authorShelfIds:[ref.id],referenceIds:[ref.id],direction:'DO NOT PASS IRIS REFERENCES'});
  const {approval}=await response.json();
  assert.equal((await post('review',{approval})).status,403);
  for(const id of ['nell','kit','june'])assert.equal((await post('render',{approval,id})).status,200);
  const researchCalls=calls.filter(c=>c.body.input&&JSON.parse(c.body.input[0].content[0].text).phase==='research');
  assert.equal(researchCalls.length,3);
  for(const call of researchCalls){
    const payload=JSON.parse(call.body.input[0].content[0].text);
    assert.equal(call.body.input[0].content.length,1);
    assert.ok(payload.catalog.every(r=>r.id!==ref.id&&r.title!==ref.title));
    assert.ok(!JSON.stringify(payload).includes('DO NOT PASS'));
    assert.ok(!('direction' in payload));
  }
  const composeCalls=calls.filter(c=>c.body.input&&JSON.parse(c.body.input[0].content[0].text).phase==='compose');
  assert.equal(composeCalls.length,3);
  for(const call of composeCalls){
    const payload=JSON.parse(call.body.input[0].content[0].text);
    assert.equal(payload.catalog.length,1);
    assert.equal(call.body.input[0].content.filter(c=>c.type==='input_image').length,1);
    assert.notEqual(payload.catalog[0].id,ref.id);
  }
  assert.equal((await post('review',{approval})).status,200);
  assert.equal(calls.at(-1).body.input[0].content.filter(x=>x.type==='input_image').length,3);
  assert.equal((await post('review',{approval})).status,403);
});

test('Claude planı ve genel Nano Banana ile GPT Image yönlendirmesi',async t=>{
  const calls=[];
  const app=createApp({apiKey:'fixture-openai',googleKey:'fixture-google',anthropicKey:'fixture-claude',request:async(url,options)=>{
    calls.push({url,options});
    if(url.includes('anthropic'))return Response.json({content:[{type:'text',text:JSON.stringify({summary:'Plan',handoff:'Brief'})}]});
    if(url.includes('googleapis'))return Response.json({candidates:[{content:{parts:[{inlineData:{data:'aW1n',mimeType:'image/jpeg'}}]}}]});
    return Response.json({data:[{b64_json:'cG5n'}]});
  }});
  t.after(()=>app.close());
  app.listen(0,'127.0.0.1');await once(app,'listening');
  const base='http://127.0.0.1:'+app.address().port;
  const post=(path,data)=>fetch(base+'/api/workspace/'+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
  const plan=await post('agent',{id:'mara',brief:'Bir ev kaybolur',settings:{model:'claude-sonnet-4-6',effort:'low'}});
  assert.equal(plan.status,200);
  assert.equal(JSON.parse(calls[0].options.body).output_config.effort,'low');
  assert.equal(calls[0].options.headers['x-api-key'],'fixture-claude');
  const decisions={audience:'Yetişkin',genre:'Edebî kurgu',tone:'Hüzün'};
  const approved=await post('approve',{title:'Ev',brief:'Bir ev kaybolur',decisions,designers:['nell','kit','june'],preferences:[],dual:true,imageModel:'gemini-nano-banana-2.1'});
  const {approval}=await approved.json();
  const result=await (await post('render',{approval,id:'nell'})).json();
  assert.deepEqual(result.variants.map(v=>v.model),['gemini-nano-banana-2.1','gpt-image-2.6-flare']);
  assert.equal(result.variants[0].mime,'image/jpeg');
  assert.equal(calls.find(c=>c.url.includes('googleapis')).options.headers['x-goog-api-key'],'fixture-google');
  const locked=await post('export',{githubAllowed:false,summary:'Değerlendirme'});
  assert.equal(locked.status,403);
  assert.ok(calls.every(c=>!c.url.includes('github')));
});
