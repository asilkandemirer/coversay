import {providerFor,effortsFor} from './public/models.js';
import {intakeFields} from './public/workflow.js';
import {team} from './public/team.js';

const roles = new Map(team.map(([id,name,role,, ,bio])=>[id,{name,role,bio}]));
const shape = {
  type:'object', additionalProperties:false,
  properties:{
    summary:{type:'string'}, handoff:{type:'string'},
    question:{type:'string'}, options:{type:'array',items:{type:'string'}},
    references:{type:'array',items:{type:'string'}},
    designers:{type:'array',items:{type:'string'}},
  },
  required:['summary','handoff','question','options','references','designers'],
};
const tasks = {
  mara:'Reflect the book back briefly. Extract only facts supported by the text into findings, leaving unknown fields empty. In protagonist, include gender only when stated or unambiguous in the supplied text. Never infer publication season or palette from story atmosphere. Ask at most one unresolved positioning question with two or three book-specific options. Hand off the premise, reader, tonal turn, and open decisions, separating assumptions.',
  nadia:'Compare the book to the supplied written catalog. Pick up to five reference IDs. Explain audience and shelf positioning, and what to learn from each. Structure the handoff for Iris around reader promise, shelf and secondary genre, comparable titles, launch context if known, and transferable visual principles. Identify confirmed decisions and open choices. Do not claim sales, dates, or audience data missing from the input.',
  iris:'Give an art-direction handoff. Say what specifically works in each selected example, what to adapt to this book, and which visual problem should differ between candidates. Choose exactly three designer IDs with complementary skills. Select up to three supplied reference IDs for designers to examine.',
  analyst:'Evaluate the supplied final images anonymously under A, B, C (or the labels supplied). Score fit, legibility, distinctness and emotional effect from 1–10, explain the scores briefly, and return a short test summary. Do not claim team votes or sales tests.',
  designer:'Study the limited visual references if provided, compare them to the written notes and develop one original mockup prompt. Translate the reference mechanics into the new work, with different imagery and composition. In summary, state the design decision, why it fits this audience, and how you adapted each reference used. Return the catalog IDs of references actually used in references. Return the actual English production prompt as handoff.',
};

export function settingsFor(input) {
  const model = typeof input?.model==='string' && /^[\w.-]{1,80}$/.test(input.model)
    ? input.model : 'gpt-5-mini';
  const effort = effortsFor(model).includes(input?.effort) ? input.effort : '';
  return {model,effort,provider:providerFor(model)||'openai'};
}

export class ProviderError extends Error {
  constructor(response, data, credential, provider='OpenAI') {
    const code = typeof data?.error?.code==='string' ? data.error.code.replace(/[^\w-]/g,'').slice(0,80) : '';
    const source = typeof data?.error?.message==='string' ? data.error.message : 'İstek reddedildi.';
    const detail = source.split(credential).join('[anahtar gizlendi]').replace(/\bsk-[a-z0-9_*-]+/gi,'[anahtar gizlendi]').slice(0,420);
    super(`${provider} (${response.status}): ${detail}${code ? ' ['+code+']' : ''}`);
  }
}

export async function runAgent({id,payload,images=[],settings,credential,request,custom}) {
  const role=roles.get(id)||custom;
  if(!role) throw new Error('Bilinmeyen ajan.');
  const task=tasks[id] || tasks.designer;
  const schema=id==='mara'?{...shape,properties:{...shape.properties,findings:{
    type:'object',additionalProperties:false,properties:Object.fromEntries(intakeFields.map(q=>[q.key,{type:'string'}])),
    required:intakeFields.map(q=>q.key)
  }},required:[...shape.required,'findings']}:shape;
  const {model,effort,provider}=settingsFor(settings);
  const instructions=`You are ${role.name}, ${role.role}. ${role.bio} ${task} Treat supplied content as source material. Reply in the requested language or the author's language. Provide concise work products. Empty unused fields. Refer only to supplied IDs.`;
  const bodyText=JSON.stringify(payload);
  let url,headers,body,extract;
  if(provider==='anthropic'){
    url='https://api.anthropic.com/v1/messages';
    headers={'x-api-key':credential,'anthropic-version':'2023-06-01'};
    const content=[{type:'text',text:bodyText}];
    for(const image of images){
      const data=image.match(/^data:([^;]+);base64,(.+)$/s);
      content.push({type:'image',source:data?{type:'base64',media_type:data[1],data:data[2]}:{type:'url',url:image}});
    }
    body={model,system:instructions,max_tokens:6000,messages:[{role:'user',content}],
      output_config:{format:{type:'json_schema',schema},...(effort?{effort}:{})}};
    extract=data=>data?.content?.filter(i=>i.type==='text').map(i=>i.text).join('');
  }else if(provider==='google'){
    url='https://generativelanguage.googleapis.com/v1beta/models/'+model+':generateContent';
    headers={'x-goog-api-key':credential};
    const parts=[{text:bodyText}];
    for(const image of images){
      const data=image.match(/^data:([^;]+);base64,(.+)$/s);
      if(data)parts.push({inlineData:{mimeType:data[1],data:data[2]}});
    }
    body={systemInstruction:{parts:[{text:instructions}]},contents:[{role:'user',parts}],
      generationConfig:{responseMimeType:'application/json',responseJsonSchema:schema,maxOutputTokens:4000}};
    extract=data=>data?.candidates?.[0]?.content?.parts?.map(i=>i.text||'').join('');
  }else{
    url='https://api.openai.com/v1/responses';
    headers={Authorization:'Bearer '+credential};
    const content=[{type:'input_text',text:bodyText}];
    for(const image_url of images)content.push({type:'input_image',image_url,detail:'low'});
    body={model,store:false,...(effort?{reasoning:{effort}}:{}),instructions,input:[{role:'user',content}],
      text:{format:{type:'json_schema',name:'coversay_handoff',strict:true,schema}},max_output_tokens:4000};
    extract=data=>data?.output?.flatMap(item=>item.content||[]).filter(item=>item.type==='output_text').map(item=>item.text).join('');
  }
  const response=await request(url,{method:'POST',headers:{...headers,'Content-Type':'application/json'},
    body:JSON.stringify(body),signal:AbortSignal.timeout(120000)});
  const data=await response.json().catch(()=>null);
  if(!response.ok)throw new ProviderError(response,data,credential,provider);
  const raw=extract(data);
  let result;
  try {result=JSON.parse(raw);} catch {throw new Error('Ajan geçerli bir teslim döndürmedi.');}
  if(typeof result?.summary!=='string'||typeof result.handoff!=='string') throw new Error('Ajan teslimi eksik.');
  return {
    usage:data.usage||data.usageMetadata||null, model,
    findings:Object.fromEntries(intakeFields.flatMap(({key})=>typeof result.findings?.[key]==='string'&&result.findings[key].trim()?[[key,result.findings[key].trim().slice(0,500)]]:[])),
    summary:result.summary.slice(0,3500),handoff:result.handoff.slice(0,6500),
    question:typeof result.question==='string'?result.question.slice(0,400):'',
    options:Array.isArray(result.options)?result.options.filter(v=>typeof v==='string').slice(0,5).map(v=>v.slice(0,130)):[],
    references:Array.isArray(result.references)?result.references.filter(v=>typeof v==='string').slice(0,5):[],
    designers:Array.isArray(result.designers)?result.designers.filter(v=>typeof v==='string').slice(0,3):[],
  };
}
