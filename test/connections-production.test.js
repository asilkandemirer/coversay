import {test} from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {createApp} from '../server.js';
import {runAgent} from '../agents.js';
import {detectKeyProvider,connectionModels} from '../public/connections.js';
import {textModels,effortsFor} from '../public/models.js';
import {validTeam,styleContract,runLimited} from '../public/production.js';
import {team} from '../public/team.js';

const decisions={audience:'Yetişkin',genre:'Edebî kurgu',tone:'Merak'};
const snapshot={title:'Kıyı',brief:'Kıyıda kaybolan bir ev',decisions,preferences:[]};
const handoff={summary:'Bağımsız fikir',handoff:'Use a single independent concept.',references:[],designers:[],assignments:[]};
const agentResponse=()=>Response.json({output:[{content:[{type:'output_text',text:JSON.stringify(handoff)}]}]});
async function serve(t,options){
  const app=createApp(options);t.after(()=>app.close());app.listen(0,'127.0.0.1');await once(app,'listening');
  const base='http://127.0.0.1:'+app.address().port;
  return {base,post:(path,data,headers={})=>fetch(base+path,{method:'POST',headers:{'Content-Type':'application/json',...headers},body:JSON.stringify(data)})};
}
test('anahtar sağlayıcıyı önerir; belirsiz anahtar için otomatik deneme yapılmaz',()=>{
  assert.equal(detectKeyProvider('sk-ant-fixture'),'anthropic');assert.equal(detectKeyProvider('xai-fixture'),'xai');
  assert.equal(detectKeyProvider('AIza-fixture'),'google');assert.equal(detectKeyProvider('sk-fixture'),'openai');
  assert.equal(detectKeyProvider('github_pat_fixture'),'github');assert.equal(detectKeyProvider('unknown'), '');
});
test('bağlantı testi yalnızca seçilen sağlayıcıya gider; başarılı anahtar yenilemede kalır ve hiçbir yanıtta görünmez',async t=>{
  const calls=[],credential='xai-fixture-private';
  const {base,post}=await serve(t,{request:async(url,options)=>{calls.push(url);if(url.endsWith('/models'))return Response.json({data:[{id:'grok-4.7'}]});return agentResponse();}});
  const wrong=await post('/api/workspace/provider-test',{provider:'openai',connect:true},{Authorization:'Bearer '+credential});
  assert.equal(wrong.status,400);assert.equal(calls.length,0);
  const checked=await post('/api/workspace/provider-test',{provider:'xai',connect:true},{'x-coversay-xai':credential});
  assert.equal(checked.status,200);assert.equal((await checked.json()).status,'verified');
  assert.deepEqual(calls,['https://api.x.ai/v1/models']);
  const caps=await (await fetch(base+'/api/capabilities')).json();assert.equal(caps.providers.xai,true);assert.ok(!JSON.stringify(caps).includes(credential));
  assert.deepEqual(connectionModels(textModels,caps.providers,caps.connections).map(r=>r[0]),['grok-4.7']);
  // A new request with no browser key uses only the server's verified session credential.
  const plan=await post('/api/workspace/agent',{id:'mara',brief:snapshot.brief,settings:{model:'grok-4.7',effort:'xhigh'}});
  assert.equal(plan.status,200);assert.equal(calls.at(-1),'https://api.x.ai/v1/responses');
  await post('/api/connections/remove',{provider:'xai'});assert.equal((await (await fetch(base+'/api/capabilities')).json()).providers.xai,false);
  assert.equal((await post('/api/workspace/agent',{id:'mara',brief:snapshot.brief,settings:{model:'grok-4.7'}})).status,503);
});
test('reddedilen yeni anahtar çalışan bağlantının yerine kaydedilmez',async t=>{
  let reject=false;
  const {base,post}=await serve(t,{request:async()=>reject?Response.json({error:{message:'Invalid key'}},{status:401}):Response.json({data:[{id:'gpt-5-mini'}]})});
  assert.equal((await post('/api/workspace/provider-test',{provider:'openai',connect:true},{Authorization:'Bearer sk-working'})).status,200);
  reject=true;assert.equal((await post('/api/workspace/provider-test',{provider:'openai',connect:true},{Authorization:'Bearer sk-rejected'})).status,502);
  const caps=await (await fetch(base+'/api/capabilities')).json();assert.equal(caps.connections.openai.status,'verified');
});
test('Grok eforu Responses API’ye, Gemini eforu düşünme bütçesine gider; görsel modeller efor almaz',async()=>{
  let xaiBody,googleBody;
  await runAgent({id:'nadia',payload:{book:'Ev'},settings:{model:'grok-4.7',effort:'xhigh'},credential:'fixture',request:async(url,options)=>{
    assert.equal(url,'https://api.x.ai/v1/responses');xaiBody=JSON.parse(options.body);return agentResponse();}});
  assert.equal(xaiBody.reasoning.effort,'xhigh');assert.equal(xaiBody.input[0].role,'system');assert.equal(xaiBody.text.format.strict,true);
  await runAgent({id:'nadia',payload:{book:'Ev'},settings:{model:'gemini-2.5-pro',effort:'high'},credential:'fixture',request:async(url,options)=>{
    googleBody=JSON.parse(options.body);return Response.json({candidates:[{content:{parts:[{text:JSON.stringify(handoff)}]}}]});}});
  assert.equal(googleBody.generationConfig.thinkingConfig.thinkingBudget,8192);
  assert.deepEqual(effortsFor('gpt-image-2.6-flare'),['']);assert.deepEqual(effortsFor('claude-haiku-4-5-20251001'),['']);
});
test('tek tasarımcı, tüm yerleşik ekip ve yalnızca özel persona ile üretim onayı çalışır',async t=>{
  const calls=[];
  const {post}=await serve(t,{apiKey:'fixture',request:async(url,options)=>{calls.push(JSON.parse(options.body).prompt);return Response.json({data:[{b64_json:'aW1n'}]});}});
  const custom={id:'custom-one',name:'Özel persona',role:'Kolajcı',bio:'Kesik kâğıtla, özgün bir fikir üzerinden çalışır.'};
  const all=team.slice(3,10).map(([id])=>id);
  for(const ids of [['nell'],all,[custom.id]]){
    const response=await post('/api/workspace/approve',{...snapshot,designers:ids,custom:[custom],styleNote:'Yüz kullanma; geniş boşluk bırak.',styleLocked:true});
    assert.equal(response.status,201);const {approval,planned}=await response.json();assert.equal(planned.length,ids.length);
    for(const id of ids)assert.equal((await post('/api/workspace/render',{approval,id})).status,200);
  }
  assert.equal(calls.length,9);assert.ok(calls.every(prompt=>prompt.includes('Yüz kullanma; geniş boşluk bırak.')));
  assert.ok(calls.every(prompt=>prompt.includes('The author locked')));
  assert.equal((await post('/api/workspace/approve',{...snapshot,designers:[]})).status,400);
  assert.equal(validTeam(['nell','nell'],all),false);
});
test('Iris yazarın seçtiği tek özel personaya görev verir; stil kilidi sonraki tasarımcıya da aktarılır',async t=>{
  const payloads=[];
  const custom={id:'custom-one',name:'Özel persona',role:'Baskı tasarımcısı',bio:'Kâğıt kıvrımlarını hikâyenin parçası yapar.'};
  const {post}=await serve(t,{apiKey:'fixture',request:async(url,options)=>{
    const body=JSON.parse(options.body);if(url.endsWith('/images/generations'))return Response.json({data:[{b64_json:'aW1n'}]});
    payloads.push(JSON.parse(body.input[0].content[0].text));return agentResponse();
  }});
  const plan=await post('/api/workspace/agent',{id:'iris',brief:snapshot.brief,decisions,custom:[custom],authorSelectedDesigners:[custom.id],styleNote:'Dokulu kâğıt',styleLocked:true});
  assert.equal(plan.status,200);const iris=await plan.json();assert.deepEqual(iris.designers,[custom.id]);assert.equal(iris.assignments[0].designer,custom.id);
  const approved=await post('/api/workspace/approve',{...snapshot,designers:[custom.id],custom:[custom],live:true,assignments:iris.assignments,styleNote:'Dokulu kâğıt',styleLocked:true});
  const {approval}=await approved.json();assert.equal((await post('/api/workspace/render',{approval,id:custom.id})).status,200);
  assert.ok(payloads.every(payload=>payload.authorStyle.locked&&payload.authorStyle.note==='Dokulu kâğıt'));
});
test('üçlü iş sınırı tüm tasarımcıları bir kez çalıştırır',async()=>{
  let current=0,max=0;const completed=[];
  await runLimited(Array.from({length:19},(_,i)=>i),3,async id=>{current++;max=Math.max(max,current);await new Promise(resolve=>setTimeout(resolve,2));completed.push(id);current--;});
  assert.equal(max,3);assert.equal(completed.length,19);assert.equal(new Set(completed).size,19);
  assert.deepEqual(styleContract({styleNote:'Soluk renkler',styleLocked:true,styles:['photo']}),{locked:true,note:'Soluk renkler',tags:['Fotoğrafik']});
});
