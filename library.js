import {readFile,mkdir,writeFile,rename} from 'node:fs/promises';
import {dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {dataDirectory} from './storage.js';
import {join} from 'node:path';
import {plain} from './public/workflow.js';

// Written public-source records only. No manuscript, API key or image bytes belong here.
export function createLibraryStore(file=join(dataDirectory(),'library-additions.json')){
  const path=file instanceof URL?fileURLToPath(file):file;
  let queue=Promise.resolve();
  const list=async()=>{try{const data=JSON.parse(await readFile(path,'utf8'));if(data.version!==1||!Array.isArray(data.books))throw new Error('Library format');return data.books;}catch(error){if(error.code==='ENOENT')return [];throw error;}};
  return {list,update(id,changes){const operation=queue.then(async()=>{const books=await list(),index=books.findIndex(book=>book.id===id);if(index<0)throw new Error('Kitap bulunamadı.');books[index]={...books[index],...changes};await mkdir(dirname(path),{recursive:true});const temp=path+'.tmp';await writeFile(temp,JSON.stringify({version:1,books},null,2)+'\n');await rename(temp,path);return books[index];});queue=operation.catch(()=>{});return operation;},add(book){
    const operation=queue.then(async()=>{
      const books=await list(),existing=books.find(row=>row.id===book.id);if(existing)return existing;
      books.push(book);await mkdir(dirname(path),{recursive:true});
      const temp=path+'.tmp';await writeFile(temp,JSON.stringify({version:1,books},null,2)+'\n');await rename(temp,path);return book;
    });queue=operation.catch(()=>{});return operation;
  }};
}
export async function searchBooks(query,request=fetch,language='tr'){
  if(typeof query!=='string'||query.trim().length<2||query.length>200)throw new Error('En az iki karakterle kitap veya yazar ara.');
  const url=new URL('https://openlibrary.org/search.json');
  url.search=new URLSearchParams({q:query.trim(),limit:'12',fields:'key,title,author_name,first_publish_year,cover_i,subject',lang:language==='en'?'en':'tr'});
  const response=await request(url.href,{headers:{Accept:'application/json','User-Agent':'CoverSay/0.5.0 (local book-cover workshop)'},signal:AbortSignal.timeout(20000)});
  if(!response.ok)throw new Error('Kitap arama hizmetine ulaşılamadı. Biraz sonra tekrar dene.');
  const data=await response.json();
  return (Array.isArray(data.docs)?data.docs:[]).filter(row=>/^(?:\/works\/)?OL\d+W$/.test(row.key||'')&&typeof row.title==='string').slice(0,12).map(row=>{
    const work=row.key.replace('/works/','');
    return {id:'ol-'+work,title:row.title.slice(0,200),author:(row.author_name||[]).slice(0,4).join(', ').slice(0,300),year:Number(row.first_publish_year)||null,
      source:'https://openlibrary.org/works/'+work,image:Number.isSafeInteger(row.cover_i)&&row.cover_i>0?'https://covers.openlibrary.org/b/id/'+row.cover_i+'-L.jpg?default=false':'',
      subjects:(row.subject||[]).filter(v=>typeof v==='string').slice(0,20).map(v=>v.slice(0,100))};
  });
}
export function indexRecord(candidate,analysis,{model,promptVersion,visual=false,language='tr'}){
  const subjects=plain(candidate.subjects.join(' '));
  const inferredGenre=/thriller|mystery|crime/.test(subjects)?'crime-thriller':/science fiction|fantasy/.test(subjects)?'sci-fi-fantasy':/children|juvenile/.test(subjects)?'children':/romance/.test(subjects)?'romance':'unclassified';
  const index=analysis.libraryIndex||{};
  const genre=['literary-fiction','crime-thriller','sci-fi-fantasy','romance','non-fiction','children','poetry','unclassified'].includes(index.genre)?index.genre:inferredGenre;
  const medium=visual&&['photo','illustration','collage','type','graphic','mixed'].includes(index.medium)?index.medium:'';
  return {...candidate,genre,collection:'Open Library',tags:[...new Set([...candidate.subjects,...(index.tags||[])])],medium,media:medium?[medium]:[],index,reviewed:false,screened:visual,needsReview:true,
    observation:analysis.summary,transfer:analysis.handoff,
    provenance:{source:candidate.source,indexedAt:new Date().toISOString(),indexer:'nadia',model,promptVersion,visual,language,reviewStatus:'machine-analysis-awaiting-editorial-review'}};
}
