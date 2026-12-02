import {plain,shortlist,stableHash} from './public/workflow.js';
import {personas,assignmentFor} from './public/personas.js';

const fields=['premise','readerPromise','emotionalArc','tensions','guardrails','openQuestions'];
export function sharedBrief(value,decisions={}){
  return Object.fromEntries(fields.map(key=>[key,typeof value?.[key]==='string'?value[key].slice(0,1200):
    key==='readerPromise'?String(decisions.readerExpectation||decisions.audience||''):
    key==='emotionalArc'?String(decisions.tone||''):'']));
}
export function shelfSelection(ids,catalog){
  return [...new Set(Array.isArray(ids)?ids:[])].slice(0,3).map(id=>catalog.find(r=>r.id===id)).filter(Boolean);
}
export function researchCatalog(catalog,{id,genre,book='',shelf=[]}={}){
  // Exclude every edition of the author’s shelf books, not just the selected IDs.
  const excluded=new Set(shelf.map(r=>plain(r.title)));
  const eligible=catalog.filter(r=>r.genre!=='series-design'&&!excluded.has(plain(r.title))&&!shelf.some(s=>s.id===r.id));
  const sameShelf=new Set(shortlist(eligible,genre,eligible.length).map(r=>r.id));
  const terms=new Set(plain(book).match(/[a-z0-9]{5,}/g)||[]);
  const profile=personas[id];
  return eligible.map(item=>{
    const words=new Set(plain([item.title,item.observation,...(item.tags||[])].join(' ')).match(/[a-z0-9]{5,}/g)||[]);
    const overlap=[...words].filter(w=>terms.has(w)).length;
    const craft=profile?.medium.some(m=>m===item.medium||item.media?.includes(m));
    return {item,score:Number(sameShelf.has(item.id))*(id==='nadia'?9:2)+Number(Boolean(craft))*12+
      Math.min(overlap,4)+Number(Boolean(item.reviewed))*2+Number(Boolean(item.screened))};
  }).sort((a,b)=>b.score-a.score||stableHash(book+'|'+id+'|'+a.item.id)-stableHash(book+'|'+id+'|'+b.item.id)).slice(0,72).map(r=>r.item);
}
export function assignmentsFor(result,ids,custom=[]){
  return ids.map(id=>{
    const found=result?.assignments?.find(a=>a.designer===id);
    const fallback=assignmentFor(id,custom.find(p=>p.id===id));
    return Object.fromEntries(Object.entries(fallback).map(([key,value])=>[key,
      key!=='designer'&&typeof found?.[key]==='string'&&found[key].trim()?found[key].slice(0,1200):value]));
  });
}
