import {test} from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {createApp} from '../server.js';
import {createVoiceInput} from '../public/voice-input.js';

function control(){return {value:'',textContent:'',hidden:false,disabled:false,readOnly:false,attrs:{},setAttribute(k,v){this.attrs[k]=v;},replaceChildren(){},focus(){}};}
function speechFixture(Recognition){
  const button=control(),input=control(),status=control(),cancel=control(),hint=control();input.value='Kitabım';
  const voice=createVoiceInput({button,input,status,cancel,hint,language:()=> 'tr-TR',openAIConnected:()=>false,credential:()=>'',icon:()=>null,txt:tr=>tr,onChange:()=>{},environment:{SpeechRecognition:Recognition}});
  return {button,input,status,cancel,voice};
}
test('sesli giriş geçici metni gösterir, kesinleşeni korur ve otomatik mesaj göndermez',async()=>{
  let recognition;
  class Recognition{constructor(){recognition=this;}start(){this.onstart();}stop(){this.onend();}abort(){}}
  const ui=speechFixture(Recognition);await ui.button.onclick();assert.equal(ui.voice.busy,true);assert.equal(ui.input.readOnly,true);assert.equal(recognition.lang,'tr-TR');
  const partial=Object.assign([{transcript:'deniz kıyısında'}],{isFinal:false});
  recognition.onresult({results:[partial]});assert.equal(ui.input.value,'Kitabım deniz kıyısında');
  const final=Object.assign([{transcript:'deniz kıyısında geçiyor'}],{isFinal:true});
  recognition.onresult({results:[final]});await ui.button.onclick();
  assert.equal(ui.input.value,'Kitabım deniz kıyısında geçiyor');assert.equal(ui.voice.busy,false);assert.equal(ui.input.readOnly,false);
});
test('mikrofon reddi ve iptal metni korur; geç gelen olaylar iptal edilmiş kaydı değiştirmez',async()=>{
  let recognition;
  class Recognition{constructor(){recognition=this;}start(){this.onstart();}abort(){}}
  const ui=speechFixture(Recognition);await ui.button.onclick();recognition.onerror({error:'not-allowed'});
  assert.equal(ui.input.value,'Kitabım');assert.match(ui.status.textContent,/izin/);assert.equal(ui.voice.busy,false);
  await ui.button.onclick();const stale=recognition;ui.voice.cancel();
  stale.onresult({results:[Object.assign([{transcript:'geç gelen ses'}],{isFinal:true})]});
  assert.equal(ui.input.value,'Kitabım');assert.equal(ui.voice.busy,false);
});
test('konuşma API’si olmayan tarayıcı mikrofonu pasifleştirir',()=>{
  const ui=speechFixture(undefined);assert.equal(ui.button.disabled,true);assert.equal(ui.voice.busy,false);
});
test('OpenAI kayıt akışı mikrofonu kapatır ve yalnızca transkripsiyonu input’a ekler',async()=>{
  let recorder,stopped=0,completed;
  const finished=new Promise(resolve=>{completed=resolve;});
  class Recorder{
    static isTypeSupported(type){return type.startsWith('audio/webm');}
    constructor(){recorder=this;this.state='inactive';this.mimeType='audio/webm';}
    start(){this.state='recording';}
    stop(){this.state='inactive';this.ondataavailable({data:new Blob(['fixture-audio'])});this.onstop();}
  }
  const input=control();input.value='Kitabım';const button=control();
  const voice=createVoiceInput({button,input,status:control(),cancel:control(),hint:control(),language:()=> 'tr-TR',openAIConnected:()=>true,credential:()=> 'fixture',icon:()=>null,txt:tr=>tr,
    onChange:()=>{if(input.value==='Kitabım kıyıda geçiyor')completed();},
    environment:{MediaRecorder:Recorder,navigator:{mediaDevices:{getUserMedia:async()=>({getTracks:()=>[{stop(){stopped++;}}]})}}},
    request:async(url,options)=>{assert.ok(url.startsWith('/api/transcribe'));assert.equal(options.headers['X-CoverSay-Audio-Consent'],'true');assert.equal(options.body.type,'audio/webm');return Response.json({text:'kıyıda geçiyor'});}});
  await button.onclick();assert.equal(recorder.state,'recording');assert.equal(input.readOnly,true);
  await button.onclick();await finished;
  assert.equal(input.value,'Kitabım kıyıda geçiyor');assert.equal(stopped,1);assert.equal(voice.busy,false);
});
test('mikrofon izni beklerken iptal edilen kayıt geç açılırsa kaynaklar hemen kapanır',async()=>{
  let grant,stopped=0;
  const permission=new Promise(resolve=>{grant=resolve;});
  class Recorder{static isTypeSupported(){return true;}}
  const input=control();input.value='Kitabım';const button=control();
  const voice=createVoiceInput({button,input,status:control(),cancel:control(),hint:control(),language:()=> 'tr-TR',openAIConnected:()=>true,credential:()=>'',icon:()=>null,txt:tr=>tr,onChange:()=>{},
    environment:{MediaRecorder:Recorder,navigator:{mediaDevices:{getUserMedia:()=>permission}}}});
  const started=button.onclick();voice.cancel();grant({getTracks:()=>[{stop(){stopped++;}}]});await started;
  assert.equal(stopped,1);assert.equal(input.value,'Kitabım');assert.equal(voice.busy,false);
});
test('ses endpoint’i anahtarı gizler, izin ve biçim kontrolü yapar, ses dosyasını yalnızca transkripsiyona gönderir',async t=>{
  const calls=[],secret='fixture-audio-key';
  const app=createApp({apiKey:secret,request:async(url,options)=>{calls.push({url,options});return Response.json({text:'Kıyıda geçen bir roman.'});}});
  t.after(()=>app.close());app.listen(0,'127.0.0.1');await once(app,'listening');
  const base='http://127.0.0.1:'+app.address().port;
  const capabilities=JSON.stringify(await (await fetch(base+'/api/capabilities')).json());assert.ok(!capabilities.includes(secret));assert.ok(capabilities.includes('"openai":true'));
  const audio={method:'POST',headers:{'Content-Type':'audio/webm','X-CoverSay-Audio-Consent':'true'},body:'fixture-audio'};
  assert.equal((await fetch(base+'/api/transcribe',{...audio,headers:{'Content-Type':'audio/webm'}})).status,403);
  assert.equal((await fetch(base+'/api/transcribe',{...audio,headers:{...audio.headers,Origin:'https://example.com'}})).status,403);
  assert.equal((await fetch(base+'/api/transcribe',{...audio,headers:{...audio.headers,'Content-Type':'text/plain'}})).status,415);
  assert.equal((await fetch(base+'/api/transcribe',{...audio,body:''})).status,400);assert.equal(calls.length,0);
  const response=await fetch(base+'/api/transcribe',audio);assert.equal(response.status,200);assert.equal((await response.json()).text,'Kıyıda geçen bir roman.');
  assert.equal(calls[0].url,'https://api.openai.com/v1/audio/transcriptions');assert.equal(calls[0].options.body.get('model'),'gpt-transcribe');
  assert.equal(calls[0].options.body.get('file').name,'voice.webm');assert.equal(calls[0].options.body.get('file').type,'audio/webm');
});

test('ses dalgası örneklenen mikrofon seviyesine tepki verir; iptal analizörü ve mikrofonu kapatır',async()=>{
  let frame,level=128,closed=0,stopped=0,cancelled=0;
  const heights=[],waveform={hidden:true,children:[{style:{setProperty:(key,value)=>heights.push(Number(value))}}]};
  class Audio{
    createAnalyser(){return {fftSize:0,getByteTimeDomainData(data){data.fill(level);}};}
    createMediaStreamSource(){return {connect(){}};}
    close(){closed++;return Promise.resolve();}
  }
  class Recorder{static isTypeSupported(){return true;}constructor(){this.state='inactive';}start(){this.state='recording';}stop(){this.state='inactive';this.onstop();}}
  const button=control(),input=control();input.value='Korunacak metin';
  const voice=createVoiceInput({button,input,status:control(),cancel:control(),hint:control(),waveform,language:()=> 'tr-TR',openAIConnected:()=>true,credential:()=>'',icon:()=>null,txt:tr=>tr,onChange:()=>{},
    environment:{AudioContext:Audio,MediaRecorder:Recorder,requestAnimationFrame(callback){frame=callback;return 1;},cancelAnimationFrame(){cancelled++;},navigator:{mediaDevices:{getUserMedia:async()=>({getTracks:()=>[{stop(){stopped++;}}]})}}}});
  await button.onclick();assert.equal(waveform.hidden,false);frame();const quiet=heights.at(-1);level=200;frame();assert.ok(heights.at(-1)>quiet);
  voice.cancel();assert.equal(waveform.hidden,true);assert.equal(closed,1);assert.equal(stopped,1);assert.equal(cancelled,1);assert.equal(input.value,'Korunacak metin');
});
