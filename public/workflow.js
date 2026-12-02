export const questions = [
  {key:'title',label:'Kitap adı',ask:'Kitabın için bir isim buldun mu? İstersen bunu da biz üstlenebiliriz.',options:[],fallback:'Eşik',creative:true},
  {key:'author',label:'Yazar adı',ask:'Kapakta hangi yazar adı yer alsın?',options:['Yazar adı görünmesin'],personal:true},
  {key:'audience',label:'Hedef okur',ask:'Bu kitabı en çok kimlerin okumasını istersin?',options:['Yetişkin okurlar','Genç yetişkinler','Çocuklar','Genel okur'],fallback:'Genel okur',creative:true},
  {key:'genre',label:'Tür',ask:'Kitabını kitapçının hangi bölümünde hayal ediyorsun?',options:['Edebî kurgu','Gerilim','Bilimkurgu','Fantastik','Romantik','Kurgu dışı','Çocuk edebiyatı'],fallback:'Edebî kurgu',creative:true},
  {key:'tone',label:'Kitabın duygusu',ask:'Okur son sayfayı kapattığında içinde nasıl bir duygu kalsın?',options:['Tekinsizlik','Umut','Merak','Hüzün'],fallback:'Merak',creative:true},
];
export const discovery = [
  {key:'secondaryGenre',label:'İkincil tür',ask:'Ana türün yanında öne çıkarmamızı istediğin başka bir yön var mı?',options:['Kara komedi','Toplumsal roman','Psikolojik gerilim','Spekülatif kurgu','Aile dramı'],fallback:'Ana tür ön planda kalsın',creative:true},
  {key:'readerExpectation',label:'Okura verilen söz',ask:'Kapak, okura nasıl bir okuma deneyimi vaat etsin?',options:['Sürükleyici bir sır','Edebî bir keşif','İnce bir mizah','Duygusal yakınlık'],fallback:'Hikâyeyi keşfetme merakı',creative:true},
  {key:'readalikes',label:'Raf komşuları',ask:'Kitabını hangi kitapların yanında görsen mutlu olurdun? Sana birkaç öneri hazırladım; en fazla üç kitap seçebilirsin.',options:[],creative:true},
  {key:'protagonist',label:'Ana karakter',ask:'Ana karakter hakkında kapak için özellikle bilmemizi istediğin bir şey var mı?',options:[],fallback:'Karakteri doğrudan resmetmeden hikâyenin duygusuna odaklan',creative:true},
  {key:'releaseSeason',label:'Yayın zamanı',ask:'Kitabın ne zaman yayımlanacak? Henüz belli değilse bu bilgiyi atlayabiliriz.',options:['İlkbahar','Yaz','Sonbahar','Kış','Henüz belli değil'],personal:true},
  {key:'palette',label:'Renk tercihi',ask:'Kullanmayı ya da kaçınmayı istediğin renkler var mı?',options:['Sıcak tonlar','Soğuk tonlar','Sınırlı palet'],fallback:'Renkleri hikâyeye göre tasarımcı belirlesin',creative:true},
];
export const intakeFields=[...questions,...discovery];
export const fresh = () => ({stage:'new', messages:[], decisions:{}, brief:'', attachments:[], selected:[], refs:[], notices:[],authorShelfIds:[],skipped:[]});
export const nextQuestion = state => intakeFields.find(q=>!state.decisions[q.key]&&!state.skipped?.includes(q.key));
export function proposedTitle(text){
  const words=plain(text);
  return /deniz|kiyi|sea|coast/.test(words)?'Kıyıda Kalan':/kayip|unut|lost|memory/.test(words)?'Geride Kalan':/gece|karanlik|night/.test(words)?'Geceye Kadar':/cocuk|child/.test(words)?'Küçük Bir Keşif':'Eşik';
}
export function delegateIntake(state,catalog=[],language='tr'){
  state.delegated=true;
  const inferred=extractDecisions(state.brief);
  for(const q of intakeFields){
    if(state.decisions[q.key]||state.skipped?.includes(q.key)||q.personal)continue;
    let value=state.livePlan?.mara?.proposals?.[q.key]||inferred[q.key]||q.fallback;
    if(q.key==='title')value=state.livePlan?.mara?.proposals?.title||proposedTitle(state.brief);
    if(language==='en'&&q.key==='title'&&!state.livePlan?.mara?.proposals?.title)value=({'Kıyıda Kalan':'Left on the Shore','Geride Kalan':'What Remains','Geceye Kadar':'Until Nightfall','Küçük Bir Keşif':'A Little Discovery','Eşik':'The Threshold'})[value];
    if(q.key==='readalikes'){
      const selected=(state.authorShelfIds||[]).map(id=>catalog.find(row=>row.id===id)).filter(Boolean);
      const rows=selected.length?selected:shortlist(catalog,state.decisions.genre?.value||inferred.genre,3,state.brief);
      state.authorShelfIds=rows.map(r=>r.id);value=rows.map(r=>r.title).join(' / ')||'Seçki yapılmadı';
    }
    state.decisions[q.key]={value,source:'assumed'};
  }
  state.title=state.decisions.title?.value||state.title;
}

const matching = {
  'gerilim':['crime-thriller','korku','mystery'],
  'bilimkurgu':['sci-fi-fantasy','bilimkurgu'],
  'fantastik':['sci-fi-fantasy','bilimkurgu'],
  'edebi kurgu':['literary-fiction','edebi'],
  'kurgu disi':['non-fiction','kurgu-dışı'],
  'romantik':['romance'],'cocuk edebiyati':['children','children-fiction','childrens','picture-book','cocuk'],
};
export const plain = value => String(value || '').toLocaleLowerCase('tr').normalize('NFD').replace(/\p{Diacritic}/gu,'').replaceAll('ı','i');
export function stableHash(value){let hash=2166136261;for(const c of String(value)){hash^=c.charCodeAt(0);hash=Math.imul(hash,16777619);}return hash>>>0;}
export function choose(genre,preferences=[],book='',usage={}) {
  const ids=['nell','kit','martin','leonie','edith','rafi','june'];
  const preferred=preferences.includes('photo')?['leonie','kit','martin']:preferences.includes('collage')?['rafi','edith','june']:preferences.includes('illustrated')?['nell','kit','edith']:[];
  return ids.map(id=>({id,score:(preferred.includes(id)?3:0)+stableHash(book+'|'+genre+'|'+id)/2**32*4-Math.log2(1+(usage[id]?.deliveries||0))}))
    .sort((a,b)=>b.score-a.score).slice(0,3).map(r=>r.id);
}

export function shortlist(catalog, genre, limit=3,book='') {
  const value = plain(genre);
  const categories = matching[value] || (/gerilim/.test(value) ? matching.gerilim : []);
  return catalog.filter(item => categories.includes(item.genre)).sort((a,b)=>stableHash(book+'|'+String(genre)+'|'+a.id)-stableHash(book+'|'+String(genre)+'|'+b.id)).slice(0,limit);
}

export function extractDecisions(text) {
  const normalized=plain(text);
  const found={};
  const title=text.match(/(?:kitab[ıi]n?\s+ad[ıi]|kitap\s+ad[ıi]|ba[şs]l[ıi]k|title)\s*[:：]\s*([^\n]{1,160})/i);
  const author=text.match(/(?:yazar(?:\s+ad[ıi])?|author)\s*[:：]\s*([^\n]{1,100})/i);
  if(title)found.title=title[1].trim();if(author)found.author=author[1].trim();
  // A conventional title / author / blank line / synopsis header is explicit metadata too.
  const lines=text.split(/\r?\n/).map(line=>line.trim());
  const first=lines[0]?.replace(/^#{1,2}\s+/,''),second=lines[1];
  const authorHeader=second&&second.split(/\s+/).length>=2&&second.split(/\s+/).length<=4&&second.split(/\s+/).every(word=>/^\p{Lu}[\p{L}’'.-]*$/u.test(word));
  if(first&&first.length<=100&&!/[.!?:]$/.test(first)&&authorHeader&&lines.slice(2).join(' ').trim().length>60){
    found.title ||= first;found.author ||= second;
  }
  if(/^#{1,2}\s+/.test(lines[0]||'')&&first.length<=160)found.title ||= first;

  const release=text.match(/(?:yay[ıi]n(?:\s+(?:zaman[ıi]|tarihi|mevsimi))?|publication date|release date)\s*[:：]\s*([^\n]{1,100})/i);
  if(release)found.releaseSeason=release[1].trim();
  if (/cocuk(?:lar|lara|larin|laricin)?(?: icin|a yonelik)? (?:bir )?(?:hikaye|oyku|kitap|masal)|children.s (?:story|book)|cocuk hikayesi|cocuk edebiyati/.test(normalized)){found.audience='Çocuklar';found.genre='Çocuk edebiyatı';}
  if (/\bgenc yetiskin|young adult/.test(normalized)) found.audience='Genç yetişkin';
  else if (/\b(?:adult|adults) (?:readers|audience|readership|psychological|literary|thriller|novel|fiction)\b|\bfor adults\b/.test(normalized))found.audience='Yetişkin okur';
  else if (/\byetiskin(?:lere|ler)?\s+(?:yonelik|okur|edebi)/.test(normalized)) found.audience='Yetişkin okur';
  for(const [pattern,label] of [
    [/psychological thriller|psikolojik gerilim/,'Psikolojik gerilim'],[/science fiction|bilim\s*kurgu/,'Bilimkurgu'],
    [/\bfantasy\b|fantastik/,'Fantastik'],[/\bromance\b|romantik/,'Romantik'],
    [/\bnonfiction\b|\bnon-fiction\b|kurgu disi/,'Kurgu dışı'],[/\bthriller\b|\bgerilim\b/,'Gerilim'],[/literary fiction|edebi kurgu/,'Edebî kurgu'],
  ]) if(pattern.test(normalized)){found.genre=label;break;}
  if (/gulumse.*sorgula|kara mizah.*tekinsiz|karanlik komedi/.test(normalized)) found.tone='Kara mizah ve tekinsizlik';
  else if (/\btekinsiz(?:lik)?\b/.test(normalized)) found.tone='Tekinsizlik';
  return found;
}

export function applyBookContext(state,text) {
  const extracted = extractDecisions(text);
  const conflicts=[];
  for(const [field,value] of Object.entries(extracted)){
    const current=state.decisions[field];
    if (field==='audience' && current?.source==='author' &&
        /genc yetiskin/.test(plain(current.value)) !== /genc yetiskin/.test(plain(value))) {
      conflicts.push({field,value,current:current.value});
    } else if(!current || current.source==='assumed' || current.source==='text'){
      state.decisions[field]={value,source:'text'};
      if(field==='title')state.title=value;
    }
  }
  return conflicts;
}
