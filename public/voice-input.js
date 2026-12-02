import {englishText} from './language.js';
export function joinDictation(base,text){return [base.trimEnd(),text.trim()].filter(Boolean).join(' ');}

export function createVoiceInput({button,input,status,cancel,hint,waveform,onState=()=>{},language,openAIConnected,credential,icon,txt,tr=(text)=>txt(text,englishText[text]||text),onChange,environment=globalThis,request=fetch}){
  const Recognition=environment.SpeechRecognition||environment.webkitSpeechRecognition;
  let phase='idle',session=0,base='',recognition,recorder,stream,controller,timer,audioContext,animation,monitorStream;
  const stopMeter=()=>{if(animation)environment.cancelAnimationFrame?.(animation);animation=null;audioContext?.close().catch(()=>{});audioContext=null;monitorStream?.getTracks().forEach(track=>track.stop());monitorStream=null;if(waveform)waveform.hidden=true;};
  function meter(captured,attempt){
    const Audio=environment.AudioContext||environment.webkitAudioContext;
    if(!Audio||!waveform)return;
    try{
      audioContext=new Audio();const analyser=audioContext.createAnalyser();analyser.fftSize=512;audioContext.createMediaStreamSource(captured).connect(analyser);
      const data=new Uint8Array(analyser.fftSize);waveform.hidden=false;
      const draw=()=>{if(attempt!==session||phase!=='listening')return;analyser.getByteTimeDomainData(data);
        const bars=[...waveform.children],size=Math.floor(data.length/bars.length);
        bars.forEach((bar,index)=>bar.style.setProperty('--level',String(Math.min(1,0.08+audioEnergy(data.subarray(index*size,(index+1)*size))*5))));
        animation=environment.requestAnimationFrame(draw);};
      animation=environment.requestAnimationFrame(draw);
    }catch{stopMeter();}
  }
  const canRecord=()=>Boolean(environment.MediaRecorder&&environment.navigator?.mediaDevices?.getUserMedia);
  const mode=()=>openAIConnected()&&canRecord()?'openai':Recognition?'browser':null;
  const setText=text=>{input.value=text;onChange();};
  const stopTracks=()=>{stopMeter();stream?.getTracks().forEach(track=>track.stop());stream=null;};
  function refresh(){
    const busy=phase!=='idle';
    button.disabled=['transcribing','stopping'].includes(phase)||(!busy&&!mode());
    const label=busy?tr('Sesli girişi durdur'):tr('Sesle yaz');
    button.setAttribute('aria-label',label);button.title=label;button.setAttribute('aria-pressed',String(busy));
    button.replaceChildren(icon(busy?'stop':'microphone'));cancel.hidden=!busy;
    input.readOnly=busy;
    onState(phase);
    hint.textContent=mode()==='openai'?tr('Sesle yaz · Durdurduğunda sesin OpenAI ile yazıya çevrilir.'):
      mode()==='browser'?tr('Sesle yaz · Tarayıcının konuşma tanıma hizmeti kullanılır.'):
      tr('Sesli giriş için desteklenen bir tarayıcı veya OpenAI bağlantısı gerekli.');
  }
  function finish(message=''){
    clearTimeout(timer);stopTracks();phase='idle';recognition=null;recorder=null;controller=null;
    status.textContent=message;refresh();
  }
  function cancelInput(){
    if(phase==='idle')return;
    session++;controller?.abort();recognition?.abort();
    if(recorder&&recorder.state!=='inactive')recorder.stop();
    setText(base);finish(tr('Sesli giriş iptal edildi.'));
  }
  function stop(){
    if(phase==='permission'){cancelInput();return;}
    if(phase!=='listening')return;
    clearTimeout(timer);phase='stopping';stopMeter();refresh();
    status.textContent=tr('Sesli giriş tamamlanıyor…');
    if(recognition)recognition.stop();
    else if(recorder?.state!=='inactive')recorder.stop();
  }
  async function record(attempt){
    phase='permission';status.textContent=tr('Mikrofon izni bekleniyor…');refresh();
    const captured=await environment.navigator.mediaDevices.getUserMedia({audio:true});
    if(attempt!==session){captured.getTracks().forEach(track=>track.stop());return;}
    stream=captured;
    const mime=['audio/webm;codecs=opus','audio/mp4','audio/ogg;codecs=opus'].find(type=>environment.MediaRecorder.isTypeSupported(type));
    recorder=new environment.MediaRecorder(stream,mime?{mimeType:mime}:undefined);
    const chunks=[];let size=0;
    recorder.ondataavailable=event=>{
      if(attempt!==session||!event.data.size)return;
      size+=event.data.size;
      if(size>10*1024*1024){cancelInput();status.textContent=tr('Kayıt çok uzun. Daha kısa bir not dene.');return;}
      chunks.push(event.data);
    };
    recorder.onerror=()=>{if(attempt===session){cancelInput();status.textContent=tr('Mikrofon kaydı tamamlanamadı.');}};
    recorder.onstop=async()=>{
      if(attempt!==session)return;
      clearTimeout(timer);stopTracks();
      const blob=new Blob(chunks,{type:recorder.mimeType||mime||'audio/webm'});
      if(!blob.size){finish(tr('Ses alınamadı. Tekrar deneyebilirsin.'));return;}
      phase='transcribing';status.textContent=tr('OpenAI sesi yazıya çeviriyor…');controller=new AbortController();refresh();
      try{
        const key=credential();
        const response=await request('/api/transcribe?language='+language().split('-')[0],{method:'POST',
          headers:{'Content-Type':blob.type,'X-CoverSay-Audio-Consent':'true',...(key?{Authorization:'Bearer '+key}:{})},
          body:blob,signal:controller.signal});
        const result=await response.json();if(!response.ok)throw new Error(result.error||'Transcription failed');
        if(attempt!==session)return;
        if(typeof result.text!=='string'||!result.text.trim())throw new Error(tr('Konuşma algılanamadı.'));
        setText(joinDictation(base,result.text));finish(tr('Metin hazır. Düzenleyip gönderebilirsin.'));input.focus();
      }catch(error){if(attempt===session)finish(error.message);}
    };
    recorder.start(1000);phase='listening';status.textContent=tr('Dinliyorum… Bitince mikrofon düğmesine tekrar bas.');refresh();
    meter(stream,attempt);timer=setTimeout(stop,90000);
  }
  function recognize(attempt){
    recognition=new Recognition();recognition.lang=language();recognition.continuous=true;recognition.interimResults=true;
    let committed='';
    recognition.onresult=event=>{
      if(attempt!==session)return;
      const final=[],interim=[];
      for(let i=0;i<event.results.length;i++)(event.results[i].isFinal?final:interim).push(event.results[i][0].transcript);
      committed=final.join(' ');setText(joinDictation(base,[committed,...interim].filter(Boolean).join(' ')));
    };
    recognition.onstart=()=>{if(attempt===session){phase='listening';status.textContent=tr('Dinliyorum… Bitince mikrofon düğmesine tekrar bas.');refresh();
      if(canRecord()&&waveform)environment.navigator.mediaDevices.getUserMedia({audio:true}).then(captured=>{if(attempt!==session||phase!=='listening'){captured.getTracks().forEach(track=>track.stop());return;}monitorStream=captured;meter(captured,attempt);}).catch(()=>{});
    }};
    recognition.onerror=event=>{
      if(attempt!==session)return;
      const errors={'not-allowed':tr('Mikrofon izni verilmedi. Tarayıcı izinlerinden açabilirsin.'),
        'audio-capture':tr('Mikrofon bulunamadı.'),'network':tr('Konuşma tanıma hizmetine ulaşılamadı. OpenAI bağlantısı ekleyerek de sesle yazabilirsin.'),
        'no-speech':tr('Konuşma algılanamadı. Tekrar deneyebilirsin.')};
      session++;setText(joinDictation(base,committed));finish(errors[event.error]||tr('Sesli giriş tamamlanamadı.'));
    };
    recognition.onend=()=>{if(attempt===session){setText(joinDictation(base,committed));finish(committed?tr('Metin hazır. Düzenleyip gönderebilirsin.'):tr('Konuşma algılanamadı.'));}};
    phase='permission';status.textContent=tr('Mikrofon açılıyor…');refresh();recognition.start();
    timer=setTimeout(stop,90000);
  }
  button.onclick=async()=>{
    if(phase!=='idle'){stop();return;}
    if(!mode())return;
    const attempt=++session;base=input.value;
    try{if(mode()==='openai')await record(attempt);else recognize(attempt);}
    catch(error){if(attempt===session)finish(error.name==='NotAllowedError'?tr('Mikrofon izni verilmedi.'):tr('Mikrofon açılamadı.'));}
  };
  cancel.onclick=cancelInput;
  environment.addEventListener?.('pagehide',cancelInput);
  refresh();return {refresh,cancel:cancelInput,get busy(){return phase!=='idle';}};
}

export function audioEnergy(samples){if(!samples.length)return 0;return Math.sqrt(samples.reduce((sum,sample)=>sum+((sample-128)/128)**2,0)/samples.length);}
