export const textModels=[
 ['gpt-5-mini','GPT-5 mini','openai'],['gpt-5.2','GPT-5.2','openai'],
 ['claude-sonnet-4-6','Claude Sonnet 4.6','anthropic'],['claude-haiku-4-5-20251001','Claude Haiku 4.5','anthropic'],
 ['gemini-2.5-flash','Gemini 2.5 Flash','google'],['gemini-2.5-pro','Gemini 2.5 Pro','google'],
];
export const imageModels=[
 ['gpt-image-1.5','GPT Image 1.5','openai'],['gpt-image-2.6-sunburst','GPT Image 2.6 Sunburst','openai'],
 ['gpt-image-2.6-flare','GPT Image 2.6 Flare','openai'],
 ['gemini-nano-banana-2.1','Nano Banana 2.1','google'],['gemini-3-pro-image','Nano Banana Pro','google'],
 ['gemini-2.5-flash-image','Nano Banana','google'],
];
export const providers=[['openai','OpenAI'],['google','Google AI Studio'],['anthropic','Anthropic Claude'],['github','GitHub']];
export const providerFor=(model,list=textModels)=>list.find(row=>row[0]===model)?.[2];
export function effortsFor(model){
  if(model.startsWith('gpt-'))return ['','low','medium','high'];
  if(model==='claude-sonnet-4-6')return ['','low','medium','high'];
  return [''];
}
