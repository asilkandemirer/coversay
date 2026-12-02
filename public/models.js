export const textModels=[
 ['gpt-5-mini','GPT-5 mini','openai'],['gpt-5.2','GPT-5.2','openai'],
 ['claude-sonnet-4-6','Claude Sonnet 4.6','anthropic'],['claude-haiku-4-5-20251001','Claude Haiku 4.5','anthropic'],
 ['gemini-2.5-flash','Gemini 2.5 Flash','google'],['gemini-2.5-pro','Gemini 2.5 Pro','google'],
 ['grok-4.7','Grok 4.7','xai'],['grok-4.6','Grok 4.6','xai'],
];
export const imageModels=[
 ['gpt-image-2.6-sunburst','GPT Image 2.6 Sunburst','openai'],
 ['gpt-image-2.6-flare','GPT Image 2.6 Flare','openai'],
 ['gemini-nano-banana-2.1','Nano Banana 2.1','google'],['gemini-3-pro-image','Nano Banana Pro','google'],
 ['gemini-2.5-flash-image','Nano Banana','google'],
];
export const defaultImageModel='gpt-image-2.6-flare';
export const defaultSecondImageModel='gemini-nano-banana-2.1';
export function imagePlan(snapshot){
  const primary=snapshot.imageModel||defaultImageModel;
  const second=snapshot.secondImageModel||(providerFor(primary,imageModels)==='google'?defaultImageModel:defaultSecondImageModel);
  return snapshot.dual?[primary,second]:[primary];
}
export const providers=[['openai','OpenAI'],['google','Google AI Studio'],['anthropic','Anthropic Claude'],['xai','xAI · Grok'],['github','GitHub']];
export const providerFor=(model,list=textModels)=>list.find(row=>row[0]===model)?.[2];
export function effortsFor(model){
  if(['gpt-5-mini','gpt-5.2'].includes(model))return ['','low','medium','high'];
  if(model==='claude-sonnet-4-6')return ['','low','medium','high'];
  if(['grok-4.7','grok-4.6'].includes(model))return ['','low','medium','high','xhigh'];
  if(['gemini-2.5-flash','gemini-2.5-pro'].includes(model))return ['','low','medium','high'];
  return [''];
}
export function googleThinking(model,effort){
  if(!model.startsWith('gemini-2.5-')||!['low','medium','high'].includes(effort))return {};
  return {thinkingConfig:{thinkingBudget:{low:1024,medium:4096,high:8192}[effort]}};
}
