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
  const urls={openai:'https://api.openai.com/v1/models',anthropic:anthropic+'models',google:google+'models',github:github+'user'};
  if(!urls[provider]||!key)throw new Error('Bağlantı için anahtar gerekli.');
  await providerRequest(request,provider,key,urls[provider],null,20000);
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
export async function publishEvaluation(request,key,summary){
  return providerRequest(request,'github',key,github+'repos/asilkandemirer/coversay/issues',
    {title:'CoverSay — Değerlendirme',body:summary});
}
