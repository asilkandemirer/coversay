import {plain} from './workflow.js';
export const genreLabels={
 'literary-fiction':'Edebî kurgu','crime-thriller':'Suç ve gerilim','sci-fi-fantasy':'Bilimkurgu ve fantastik','non-fiction':'Kurgu dışı','classics-reissue':'Klasikler','children-0-5':'Çocuk · 0–5 yaş','children-6-12':'Çocuk · 6–12 yaş','children':'Çocuk edebiyatı','young-adult':'Genç yetişkin','romance':'Romantik','poetry':'Şiir','series-design':'Seriler','fiction':'Genel kurgu','other':'Diğer'
};
export function genreOf(book){
 const value=plain(book.genre).replaceAll('_','-');
 if(value.includes('child')&&/0-5/.test(value))return 'children-0-5';
 if(value.includes('child')&&/6-12/.test(value))return 'children-6-12';
 if(value.includes('child'))return 'children';if(value.includes('women'))return 'literary-fiction';
 if(value==='mass-market')return 'fiction';return Object.hasOwn(genreLabels,value)?value:'other';
}
export function libraryGroups(catalog){
 return {
  genre:[...new Set(catalog.map(genreOf))].map(id=>[id,genreLabels[id]]),
  media:[['photo','Fotoğraf'],['collage','Kolaj'],['illustration','İllüstrasyon'],['type','Tipografi'],['graphic','Grafik']],
  year:[...new Set(catalog.map(book=>Number(book.year)).filter(year=>year>0))].sort((a,b)=>b-a).map(year=>[String(year),String(year)]),
  collection:[...new Set(catalog.map(book=>book.collection).filter(Boolean))].sort().map(value=>[value,value]),
 };
}
export function filterLibrary(catalog,query='',filters={}){
 const term=plain(query);
 return catalog.filter(book=>{
  if(filters.genre?.size&&!filters.genre.has(genreOf(book)))return false;
  if(filters.media?.size&&![book.medium,...(book.media||[])].some(value=>filters.media.has(value)))return false;
  if(filters.year?.size&&!filters.year.has(String(book.year)))return false;
  if(filters.collection?.size&&!filters.collection.has(book.collection))return false;
  return plain([book.title,book.author,book.designer,book.photographer,book.imprint,book.genre,...(book.tags||[])].join(' ')).includes(term);
 });
}
