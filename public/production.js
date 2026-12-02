import {styles} from './team.js';
export function styleContract(input={}){
  return {locked:Boolean(input.styleLocked),note:typeof input.styleNote==='string'?input.styleNote.slice(0,2000):'',
    tags:Array.isArray(input.preferences)?input.preferences.slice(0,3):styles.filter(([id])=>input.styles?.includes(id)).map(([,label])=>label)};
}
export function validTeam(ids,available){return Array.isArray(ids)&&ids.length>=1&&ids.length<=19&&new Set(ids).size===ids.length&&ids.every(id=>available.includes(id));}
export function productionFor(state,preferences){return {...preferences,...state.production};}
export async function runLimited(items,limit,operation){
  let next=0;
  await Promise.all(Array.from({length:Math.min(items.length,limit)},async()=>{while(next<items.length){const index=next++;await operation(items[index],index);}}));
}
