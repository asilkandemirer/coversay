import {test} from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {migrateModelSettings,groupSettings,connectedModels,compatibleImages} from '../public/model-settings.js';
import {textModels,imagePlan} from '../public/models.js';
import {createApp} from '../server.js';

test('eski ajan ayarları iki gruba taşınır; özel tasarımcılar da ortak ayarı kullanır',()=>{
  const prefs=migrateModelSettings({models:{mara:{model:'claude-sonnet-4-6',effort:'high'},nell:{model:'gpt-5.2',effort:'low'},kit:{model:'gemini-2.5-pro'}},
    imageModel:'gpt-image-1.5',imageModels:{kit:'gemini-3-pro-image'},secondImageModels:{nell:'gpt-image-2.6-sunburst'}});
  assert.ok(!('models' in prefs));assert.ok(!('imageModels' in prefs));assert.ok(!('secondImageModels' in prefs));
  assert.deepEqual(groupSettings(prefs,'mara'),groupSettings(prefs,'iris'));
  assert.deepEqual(groupSettings(prefs,'analyst'),{model:'claude-sonnet-4-6',effort:'high'});
  assert.deepEqual(groupSettings(prefs,'kit'),{model:'gpt-5.2',effort:'low'});
  assert.deepEqual(groupSettings(prefs,'custom-example'),groupSettings(prefs,'nell'));
  assert.equal(prefs.imageModel,'gpt-image-2.6-flare');
});
test('model seçenekleri yalnızca bağlı API’lardan gelir; görsel çifti genel ve farklıdır',()=>{
  assert.deepEqual(connectedModels(textModels,{}),[]);
  assert.ok(connectedModels(textModels,{anthropic:true}).every(row=>row[2]==='anthropic'));
  const pair=compatibleImages({imageModel:'gemini-3-pro-image',dual:true},{openai:true});
  assert.match(pair.imageModel,/gpt-image/);assert.match(pair.secondImageModel,/gpt-image/);
  assert.notEqual(pair.imageModel,pair.secondImageModel);assert.equal(pair.dual,true);
  assert.equal(compatibleImages({dual:true},{}).dual,false);
  const mixed=compatibleImages({imageModel:'gpt-image-2.6-flare',dual:true},{openai:true,google:true});
  assert.match(mixed.secondImageModel,/gemini/);
  assert.deepEqual(imagePlan({...mixed,imageModels:{nell:'wrong'}}),imagePlan({...mixed,imageModels:{kit:'also-wrong'}}));
});
test('sunucu ortak tasarım grubunu ve genel görsel çiftini tüm tasarımcılara uygular',async t=>{
  const calls=[];
  const app=createApp({apiKey:'fixture',anthropicKey:'fixture',request:async(url,options)=>{
    const body=JSON.parse(options.body);calls.push({url,body});
    if(url.includes('anthropic'))return Response.json({content:[{type:'text',text:JSON.stringify({summary:'Plan',handoff:'Independent prompt',references:[]})}]});
    return Response.json({data:[{b64_json:'aW1n'}]});
  }});
  t.after(()=>app.close());app.listen(0,'127.0.0.1');await once(app,'listening');
  const base='http://127.0.0.1:'+app.address().port;
  const post=(path,data)=>fetch(base+'/api/workspace/'+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
  const response=await post('approve',{title:'Ev',brief:'Kaybolan bir ev',decisions:{audience:'Yetişkin',genre:'Edebî kurgu',tone:'Hüzün'},preferences:[],designers:['nell','kit','june'],live:true,
    modelGroups:{management:{model:'gpt-5.2',effort:'high'},design:{model:'claude-sonnet-4-6',effort:'low'}},
    models:{nell:{model:'wrong-model'}},imageModel:'gpt-image-2.6-flare',secondImageModel:'gpt-image-2.6-sunburst',imageModels:{kit:'gemini-3-pro-image'},dual:true});
  assert.equal(response.status,201);const {approval,planned}=await response.json();
  for(const {id,models} of planned){assert.deepEqual(models,['gpt-image-2.6-flare','gpt-image-2.6-sunburst']);assert.equal((await post('render',{approval,id})).status,200);}
  assert.equal(calls.filter(c=>c.url.includes('anthropic')).length,3);
  for(const {body} of calls.filter(c=>c.url.includes('anthropic'))){assert.equal(body.model,'claude-sonnet-4-6');assert.equal(body.output_config.effort,'low');}
  assert.equal(calls.filter(c=>c.url.includes('/images/generations')).length,6);
});
