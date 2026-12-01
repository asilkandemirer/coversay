export const questions = [
  {key:'audience', label:'Hedef okur', ask:'Kitap öncelikle kime ulaşsın?', options:['Yetişkin edebî kurgu','Genç yetişkin','Tür okuru','Genel okur'], fallback:'Yetişkin genel okur'},
  {key:'genre', label:'Tür', ask:'Okurun kitapçıda hangi rafta bulmasını istersin?', options:['Edebî kurgu','Gerilim','Bilimkurgu','Fantastik','Romantik','Kurgu dışı'], fallback:'Edebî kurgu'},
  {key:'tone', label:'Son duygu', ask:'Son sayfadan sonra hangi duygu kalsın?', options:['Tekinsizlik','Umut','Merak','Hüzün'], fallback:'Merak'},
];

export const fresh = () => ({stage:'new', messages:[], decisions:{}, brief:'', attachments:[], selected:[], refs:[], notices:[]});
export const nextQuestion = state => questions.find(q => !state.decisions[q.key]);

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

export function shortlist(catalog, genre) {
  const categories = matching[plain(genre)] || [];
  return catalog.filter(item => categories.includes(item.genre)).slice(0,3);
}
