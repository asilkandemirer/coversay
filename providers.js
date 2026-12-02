import {ProviderError} from './agents.js';
const google='https://generativelanguage.googleapis.com/v1beta/';
const anthropic='https://api.anthropic.com/v1/';
const github='https://api.github.com/';
export function headersFor(provider,key){
  if(provider==='google')return {'x-goog-api-key':key};
  if(provider==='anthropic')return {'x-api-key':key,'anthropic-version':'2023-06-01'};
  return {Authorization:'Bearer '+key};
}
export async function providerRequest(request,provider,key,url,body,timeout=120000){
  const response=await request(url,{
    method:body?'POST':'GET',headers:{...headersFor(provider,key),...(body?{'Content-Type':'application/json'}:{})},
    ...(body?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(timeout),
  });
  const data=await response.json().catch(()=>null);
  if(!response.ok)throw new ProviderError(response,data,key,provider);
  return data;
}
export async function testProvider(request,provider,key){
  const urls={openai:'https://api.openai.com/v1/models',anthropic:anthropic+'models',google:google+'models',xai:'https://api.x.ai/v1/models',github:github+'user'};
  if(!urls[provider]||!key)throw new Error('Bağlantı için anahtar gerekli.');
  const data=await providerRequest(request,provider,key,urls[provider],null,20000);
  const rows=provider==='google'?data?.models:data?.data;
  if(provider!=='github'&&!Array.isArray(rows))throw new Error('Sağlayıcı geçerli bir model listesi döndürmedi.');
  return {models:Array.isArray(rows)?rows.map(row=>typeof (row.id||row.name)==='string'?(row.id||row.name).replace(/^models\//,''):'').filter(Boolean):null};
}
export async function generateGoogle(request,key,model,prompt){
  const data=await providerRequest(request,'google',key,google+'models/'+model+':generateContent',{
    contents:[{parts:[{text:prompt}]}],
    generationConfig:{responseModalities:['IMAGE'],imageConfig:{aspectRatio:'2:3'}},
  },180000);
  const part=data?.candidates?.flatMap(c=>c.content?.parts||[]).find(p=>p.inlineData?.data||p.inline_data?.data);
  const image=part?.inlineData||part?.inline_data;
  if(!image)throw new Error('Google görsel döndürmedi.');
  return {image:image.data,mime:image.mimeType||image.mime_type||'image/png',usage:data.usageMetadata||null};
}
export async function generateOpenAI(request,key,model,prompt){
  const data=await providerRequest(request,'openai',key,'https://api.openai.com/v1/images/generations',
    {model,prompt,size:'1024x1536',quality:'medium',output_format:'png',n:1},180000);
  if(!data?.data?.[0]?.b64_json)throw new Error('OpenAI görsel döndürmedi.');
  return {image:data.data[0].b64_json,mime:'image/png',usage:data.usage||null};
}
export async function transcribeAudio(request,key,bytes,mime){
  const extensions={'audio/webm':'webm','audio/mp4':'mp4','audio/ogg':'ogg','audio/wav':'wav','audio/mpeg':'mp3'};
  const form=new FormData();form.append('model','gpt-transcribe');
  form.append('file',new Blob([bytes],{type:mime}),'voice.'+extensions[mime]);
  const response=await request('https://api.openai.com/v1/audio/transcriptions',{
    method:'POST',headers:{Authorization:'Bearer '+key},body:form,signal:AbortSignal.timeout(90000),
  });
  const data=await response.json().catch(()=>null);
  if(!response.ok)throw new ProviderError(response,data,key,'OpenAI');
  if(typeof data?.text!=='string')throw new Error('Konuşma metni alınamadı.');
  return {text:data.text.slice(0,24000)};
}
export async function publishEvaluation(request,key,summary){
  return providerRequest(request,'github',key,github+'repos/asilkandemirer/coversay/issues',
    {title:'CoverSay — Değerlendirme',body:summary});
}
