import {textModels,imageModels,effortsFor,defaultImageModel} from './models.js';

export const groupFor=id=>['mara','nadia','iris','analyst'].includes(id)?'management':'design';
const validText=value=>textModels.some(([id])=>id===value);
export function normalizeGroup(value,fallback={model:'gpt-5-mini',effort:'medium'}){
  const model=validText(value?.model)?value.model:fallback.model;
  return {model,effort:effortsFor(model).includes(value?.effort)?value.effort:effortsFor(model).includes(fallback.effort)?fallback.effort:''};
}
export function migrateModelSettings(value){
  const legacy=value.models||{};
  const management=normalizeGroup(value.modelGroups?.management||legacy.mara||legacy.nadia,{model:'gpt-5-mini',effort:'high'});
  const design=normalizeGroup(value.modelGroups?.design||legacy.nell||Object.entries(legacy).find(([id])=>groupFor(id)==='design')?.[1]);
  const imageModel=value.imageModel==='gpt-image-1.5'?defaultImageModel:value.imageModel||defaultImageModel;
  const {models,imageModels:oldImages,secondImageModels,...rest}=value;
  return {...rest,modelGroups:{management,design},imageModel,
    secondImageModel:value.secondImageModel==='gpt-image-1.5'?defaultImageModel:value.secondImageModel||''};
}
export function groupSettings(preferences,id){
  const group=groupFor(id);
  return normalizeGroup(preferences.modelGroups?.[group],{model:'gpt-5-mini',effort:group==='management'?'high':'medium'});
}
export function connectedModels(rows,connections){return rows.filter(([, ,provider])=>connections[provider]);}
export function compatibleImages(preferences,connections,available=connectedModels(imageModels,connections)){
  const primary=available.find(([id])=>id===preferences.imageModel)?.[0]||available[0]?.[0]||'';
  const alternatives=available.filter(([id])=>id!==primary);
  const secondary=alternatives.find(([id])=>id===preferences.secondImageModel)?.[0]||
    alternatives.find(([, ,provider])=>provider!==available.find(([id])=>id===primary)?.[2])?.[0]||alternatives[0]?.[0]||'';
  return {imageModel:primary,secondImageModel:secondary,dual:Boolean(preferences.dual&&secondary)};
}
