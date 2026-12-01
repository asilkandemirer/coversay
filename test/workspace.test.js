import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createApp } from '../server.js';
import { choose, shortlist } from '../public/workflow.js';

test('tercihler tasarımcı ekibini, tür benchmark seçkisini değiştirir', () => {
  assert.deepEqual(choose('Gerilim',['photo']),['leonie','kit','martin']);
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
