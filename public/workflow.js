export const questions = [
  {key:'audience', label:'Hedef okur', ask:'Kitap öncelikle kime ulaşsın?', options:['Yetişkin edebî kurgu','Genç yetişkin','Tür okuru','Genel okur'], fallback:'Yetişkin genel okur'},
  {key:'genre', label:'Tür', ask:'Okurun kitapçıda hangi rafta bulmasını istersin?', options:['Edebî kurgu','Gerilim','Bilimkurgu','Fantastik','Romantik','Kurgu dışı'], fallback:'Edebî kurgu'},
  {key:'tone', label:'Son duygu', ask:'Son sayfadan sonra hangi duygu kalsın?', options:['Tekinsizlik','Umut','Merak','Hüzün'], fallback:'Merak'},
];

export const discovery = [
  {key:'secondaryGenre',label:'İkincil tür',ask:'Kitabın ana türünün yanında hangi tür kapakta hissedilsin?',options:['Kara komedi','Toplumsal roman','Psikolojik gerilim','Spekülatif kurgu','Aile dramı']},
  {key:'readerExpectation',label:'Okur beklentisi',ask:'Okur bu kitabı rafta gördüğünde ne vaat etsin?',options:['Sürükleyici bir sır','Edebî bir keşif','Kuru mizah','Duygusal yakınlık']},
  {key:'readalikes',label:'Komşu kitaplar',ask:'Bu kitabın yanında hangi iki kitabı görmek isterdin?',options:[]},
  {key:'protagonist',label:'Ana karakter',ask:'Ana karakterin kapak yorumunu etkileyebilecek baskın özelliği nedir? İstersen cinsiyetini de belirt.',options:[]},
  {key:'releaseSeason',label:'Yayın mevsimi',ask:'Kitabın hangi mevsimde çıkması planlanıyor?',options:['İlkbahar','Yaz','Sonbahar','Kış','Henüz belli değil']},
  {key:'palette',label:'Renk yönü',ask:'Ekibin bilmesi gereken bir renk tercihin var mı?',options:['Sıcak ve güçlü','Soğuk ve sakin','Sınırlı palet','Ekibe bırak']},
];
export const intakeFields=[...questions,...discovery];

export const fresh = () => ({stage:'new', messages:[], decisions:{}, brief:'', attachments:[], selected:[], refs:[], notices:[]});
export const nextQuestion = state => questions.find(q => !state.decisions[q.key]) || (state.deepIntake&&!state.skipDiscovery ? discovery.find(q=>!state.decisions[q.key]&&!state.skipped?.includes(q.key)) : undefined);

const matching = {
  'gerilim':['crime-thriller','korku','mystery'],
  'bilimkurgu':['sci-fi-fantasy','bilimkurgu'],
  'fantastik':['sci-fi-fantasy','bilimkurgu'],
  'edebi kurgu':['literary-fiction','edebi'],
  'kurgu disi':['non-fiction','kurgu-dışı'],
  'romantik':['romance'],
};
export const plain = value => String(value || '').toLocaleLowerCase('tr').normalize('NFD').replace(/\p{Diacritic}/gu,'').replaceAll('ı','i');
export function choose(genre, preferences) {
  if (preferences.includes('photo')) return ['leonie','kit','martin'];
  if (preferences.includes('collage')) return ['rafi','edith','june'];
  if (preferences.includes('illustrated')) return ['nell','kit','edith'];
  return plain(genre).includes('gerilim') ? ['kit','leonie','rafi'] : ['nell','martin','june'];
}

export function shortlist(catalog, genre, limit=3) {
  const value = plain(genre);
  const categories = matching[value] || (/gerilim/.test(value) ? matching.gerilim : []);
  return catalog.filter(item => categories.includes(item.genre)).slice(0,limit);
}

export function extractDecisions(text) {
  const normalized=plain(text);
  const found={};
  if (/\bgenc yetiskin/.test(normalized)) found.audience='Genç yetişkin';
  else if (/\byetiskin(?:lere|ler)?\s+(?:yonelik|okur|edebi)/.test(normalized)) found.audience='Yetişkin okur';
  for(const [pattern,label] of [
    [/psikolojik gerilim/,'Psikolojik gerilim'],[/bilim\s*kurgu/,'Bilimkurgu'],
    [/fantastik/,'Fantastik'],[/romantik/,'Romantik'],
    [/kurgu disi/,'Kurgu dışı'],[/\bgerilim\b/,'Gerilim'],[/edebi kurgu/,'Edebî kurgu'],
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
    }
  }
  return conflicts;
}
