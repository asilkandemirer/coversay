import { team, styles } from './team.js';
import { questions, fresh, nextQuestion, plain, choose, shortlist } from './workflow.js';

const $ = id => document.getElementById(id);
const key = 'kapak-workspace-v1';
function read(key, fallback) {
  try { return JSON.parse(localStorage.getItem(key)) || fallback; } catch { return fallback; }
}
let state = read(key, fresh());
let prefs = read(key + '-preferences', {language:'tr',styles:[]});
let apiKey = '';
let catalog = [];
let working = false;
let reading = false;
let results = [];
const people = Object.fromEntries(team.map(row => [row[0],row]));
const attachments = new Map();
const views = ['work','benchmark','market','settings'];
const save = () => localStorage.setItem(key, JSON.stringify(state));
const english = () => prefs.language === 'en';
const txt = (tr,en) => english() ? en : tr;
const node = (tag,text='',cls='') => {
  const el = document.createElement(tag);
  el.textContent = text;
  if (cls) el.className = cls;
  return el;
};
function button(text, action, cls='') {
  const b = node('button',text,cls);
  b.type = 'button';
  b.addEventListener('click', action);
  return b;
}
function link(text, url) {
  const el=node('a',text);
  if (/^https:\/\//.test(url || '')) {el.href=url;el.target='_blank';el.rel='noopener noreferrer';}
  return el;
}
function update() { save(); render(); }
function add(role,text) { state.messages.push({role,text}); }
function title() { return state.title || txt('Yeni kitap','New book'); }
function activate(view) {
  for (const id of views) $(id).hidden = id !== view;
  document.querySelectorAll('[data-view]').forEach(b => b.setAttribute('aria-current',String(b.dataset.view===view)));
  if (location.hash !== '#' + view) history.replaceState(null,'','#'+view);
}
for (const b of document.querySelectorAll('[data-view]')) b.onclick=()=>activate(b.dataset.view);

function prepare() {
  state.selected=choose(state.decisions.genre?.value,prefs.styles);
  if (catalog.length) state.refs=shortlist(catalog,state.decisions.genre?.value).map(item=>({
    title:item.title, source:item.source, observation:item.observation, transfer:item.transfer,
  }));
  state.stage='approval';
}
function invalidate() {
  if (state.stage==='new' || state.stage==='questions') return;
  results=[];
  prepare();
}
function ask() {
  if (!state.brief.trim() || reading) return;
  if (nextQuestion(state)) state.stage='questions';
  else prepare();
}
function answer(q,value,assumed=false) {
  state.decisions[q.key]={value,source:assumed?'assumed':'author'};
  ask();
  update();
}

function renderChat() {
  $('project').textContent=$('chat-title').textContent=title();
  const items=[];
  const message = (kind,text) => {
    const box=node('div','','message '+kind);
    if(kind==='manager') box.append(node('strong',people.mara[1]));
    box.append(node('div',text));
    return box;
  };
  for(const m of state.messages) items.push(message(m.role,m.text));
  const q=nextQuestion(state);
  if(reading) items.push(message('manager',txt('Metni açıyorum. Bu sırada yazmaya devam edebilirsin.','I’m opening the manuscript. You can keep writing.')));
  if (q && state.stage==='questions' && !reading) {
    const card=message('manager',q.ask);
    const options=node('div','','controls');
    for(const option of q.options) options.append(button(option,()=>answer(q,option)));
    options.append(button(txt('Diğer','Other'),()=>$('message').focus()));
    options.append(button(txt('Atla','Skip'),()=>answer(q,q.fallback,true)));
    options.append(button(txt('Kararları ekibe bırak','Leave decisions to the team'),()=>{
      for(const q of questions) if(!state.decisions[q.key]) state.decisions[q.key]={value:q.fallback,source:'assumed'};
      ask();update();
    }));
    card.append(options);items.push(card);
  }
  if(state.stage==='approval') {
    const d=state.decisions;
    const names=state.selected.map(id=>people[id][1]).join(', ');
    const options=node('div','','controls');
    const card=message('manager',txt(
      `Kitabın için ${d.audience.value.toLowerCase()} kitlesini ve ${d.genre.value.toLowerCase()} rafını esas alıyorum. Okurda ${d.tone.value.toLowerCase()} kalsın istiyoruz. Iris, ${names} ile üç farklı görsel yaklaşım hazırlayacak. Başlamadan önce eklemek istediğin bir şey var mı?`,
      `We’ll work with the readership “${d.audience.value}”, the shelf “${d.genre.value}”, and the feeling “${d.tone.value}”. Iris selected ${names} to explore three distinct directions. Anything else before we start?`));
    options.append(button(txt('Üretimi başlat','Start production'),generate,'primary'),button(txt('Bir şey ekle','Add a note'),()=>$('message').focus()));
    card.append(options,node('small',txt('Başlatınca brief ve metin kesiti görsel üretimi için OpenAI’ye gönderilir.','Starting sends the brief and manuscript excerpt to OpenAI for image generation.'),'muted'));items.push(card);
  }
  if(working) items.push(message('manager',txt('Onay alındı. Üç tasarımcı çalışıyor.','Approved. Three designers are working.')));
  if(results.length) {
    const grid=node('div','','results');
    for(const r of results) {
      const fig=node('figure');
      if(r.image){const img=node('img');img.src='data:image/png;base64,'+r.image;img.alt=people[r.id][1]+' · mockup';fig.append(img);
        const download=node('a',txt('PNG indir','Download PNG'));download.href=img.src;download.download=r.id+'-mockup.png';fig.append(download);}
      fig.append(node('figcaption',people[r.id][1]));
      if(r.error) fig.append(node('p',r.error));
      grid.append(fig);
    }
    items.push(grid);
  }
  $('messages').replaceChildren(...items);
  $('messages').scrollTop=$('messages').scrollHeight;
}

function renderPanel() {
  $('attachments').replaceChildren(node('h3',txt('Görsel ekler ve dosyalar','Attachments')));
  if(!state.attachments.length) $('attachments').append(node('small',txt('Henüz dosya eklenmedi.','No attachments yet.')));
  for(const file of state.attachments) {
    const block=node('div');
    block.append(node('small',file.name));
    if(file.image){
      const img=attachments.get(file.id);
      if(img){const el=node('img');el.src=img;el.alt=file.name;el.width=42;block.append(el);}
      const select=node('select');
      select.setAttribute('aria-label',file.name);
      for(const type of ['Karakter referansı','Yazar · arka kapak','Ön kapak','Diğer']) select.add(new Option(type,type));
      select.value=file.role;
      select.onchange=()=>{file.role=select.value;save();};
      block.append(select);
    }
    $('attachments').append(block);
  }
  $('decisions').replaceChildren(node('h3',txt('Hızlı kararlar','Quick decisions')));
  for(const q of questions){
    const decision=state.decisions[q.key];
    if(!decision) continue;
    const label=node('label',q.label);
    const input=node('input');input.value=decision.value;input.disabled=working;
    input.onchange=()=>{const value=input.value.trim(); if(!value){input.value=decision.value;return;}
      state.decisions[q.key]={value,source:'author'};
      if(state.stage==='approval'||state.stage==='complete') {
        add('manager',txt(`“${q.label}” kararını ${value} olarak güncelledim. Üretim planını yeniden onayına getirdim.`,'Updated the decision. Please approve the revised plan.'));
        invalidate();
      }
      update();
    };
    label.append(input,node('small',decision.source==='assumed'?txt('Ekip varsaydı','Team assumption'):txt('Yazar söyledi','Author decision')));
    $('decisions').append(label);
  }
  $('agents').replaceChildren(node('h3',txt('Ekip ve teslimler','Team and handoffs')));
  const chosen=state.selected.slice();
  const order=['mara','nadia','iris',...chosen,'analyst',...team.slice(3,10).map(x=>x[0]).filter(id=>!chosen.includes(id))];
  const ready=['approval','running','complete'].includes(state.stage);
  for(const id of order){
    const [,name,role,icon,color,bio]=people[id];
    let status=txt('Bekliyor','Waiting'), detail=bio;
    let active=false;
    if(id==='mara' && state.stage!=='new'){status=ready?txt('Stratejiye devretti','Handed off to strategy'):txt('Okuyor ve soru topluyor','Reading and gathering answers');active=!ready;}
    if(id==='nadia'&&ready){status=txt('Iris’e teslim etti','Handed off to Iris'); detail=state.refs.length?
      state.refs.map(r=>r.title+'\n'+r.observation+'\n'+r.transfer).join('\n\n'):
      txt('Bu tür için kaynak eşleşmesi bulunmadı.','No matching references for this genre.');}
    if(id==='iris'&&ready){status=working?txt('Briefleri teslim etti','Briefs handed off'):state.stage==='complete'?txt('Üretim tamamlandı','Production completed'):txt('Yazar onayı bekliyor','Waiting for author approval');active=!working&&state.stage==='approval';detail=chosen.map(x=>people[x][1]+' · '+people[x][5]).join('\n');}
    if(chosen.includes(id)){const done=results.find(item=>item.id===id);status=working?(done?(done.error?txt('Üretim hatası','Generation error'):txt('Teslim etti','Delivered')):txt('Çiziyor','Designing')):state.stage==='complete'?txt('Teslim kaydı hazır','Delivery recorded'):txt('Seçildi · Onay bekliyor','Selected · Awaiting approval');active=working&&!done;}
    const row=node('details'),sum=node('summary');
    const marker=node('span',icon); marker.style.setProperty('--agent',active?color:'#929292');
    sum.append(marker,document.createTextNode(name),node('small',status));
    row.append(sum,node('p',role+' · '+detail));
    if(id==='nadia'&&ready) for(const r of state.refs) row.append(link(r.title,r.source),node('br'));
    $('agents').append(row);
  }
}
function render() { renderChat(); renderPanel(); }

$('composer').onsubmit=e=>{
  e.preventDefault();
  const value=$('message').value.trim();
  if(!value || working) return;
  $('message').value='';
  add('user',value);
  const q=nextQuestion(state);
  if(state.stage==='questions'&&q&&!reading){answer(q,value);return;}
  state.brief=[state.brief,value].filter(Boolean).join('\n').slice(0,24000);
  if(state.stage==='new') state.title=value.split('\n')[0].slice(0,45);
  if(state.stage==='complete'||state.stage==='approval') invalidate();
  else ask();
  update();
};
$('message').addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();$('composer').requestSubmit();}});
async function addFiles(files){
  if(working||reading) return;
  reading=true;render();
  for(const file of files){
    const image=file.type.startsWith('image/');
    if(!image&&!/\.(txt|md)$/i.test(file.name)){add('manager',txt('Bu sürüm metin için TXT ve Markdown açıyor.','This version reads TXT and Markdown manuscripts.'));continue;}
    const id=crypto.randomUUID();
    try {
      if(image) attachments.set(id,URL.createObjectURL(file));
      else{
        const content=(await file.slice(0,250000).text()).trim();
        if(!content) continue;
        state.brief=[state.brief,content].filter(Boolean).join('\n').slice(0,24000);
        if(!state.title) state.title=file.name.replace(/\.[^.]+$/,'');
      }
      state.attachments.push({id,name:file.name,image,role:'Karakter referansı'});
      add('user',file.name);
    } catch {add('manager',txt('Dosya açılamadı.','Could not open this file.'));}
  }
  reading=false;
  if(state.stage==='complete'||state.stage==='approval') invalidate();
  else ask();
  update();
}
$('attach').onclick=()=>$('files').click();
$('files').onchange=()=>{void addFiles([...$('files').files]);$('files').value='';};
$('work').ondragover=e=>{if(e.dataTransfer.types.includes('Files')){e.preventDefault();$('work').classList.add('drag');}};
$('work').ondragleave=e=>{if(!$('work').contains(e.relatedTarget)) $('work').classList.remove('drag');};
$('work').ondrop=e=>{e.preventDefault();$('work').classList.remove('drag');void addFiles([...e.dataTransfer.files]);};
function clearProject(){
  for(const url of attachments.values()) URL.revokeObjectURL(url);
  attachments.clear();results=[];state=fresh();update();activate('work');
}
$('new').onclick=()=>{if(!working&&!reading&&(!state.brief||confirm(txt('Mevcut yerel çalışmanın yerine yeni bir çalışma açılsın mı?','Replace the current local project?'))))clearProject();};
$('clear').onclick=()=>{if(!working&&!reading&&confirm(txt('Bu çalışma bu tarayıcıdan silinsin mi?','Delete this local project?')))clearProject();};
async function post(path,data,authorization=''){
  const headers={'Content-Type':'application/json'};
  if(authorization) headers.Authorization='Bearer '+authorization;
  const response=await fetch(path,{method:'POST',headers,body:JSON.stringify(data)});
  const result=await response.json();
  if(!response.ok) throw new Error(result.error);
  return result;
}
async function generate(){
  if(working||reading||state.stage!=='approval')return;
  working=true;results=[];state.stage='running';
  const ids=state.selected.slice();
  update();
  try{
    const {approval}=await post('/api/workspace/approve',{
      title:title(),brief:state.brief,decisions:Object.fromEntries(Object.entries(state.decisions).map(([k,v])=>[k,v.value])),
      designers:ids,preferences:styles.filter(s=>prefs.styles.includes(s[0])).map(s=>s[1]),
    });
    await Promise.all(ids.map(async id=>{
      let result;
      try {result={id,...await post('/api/workspace/render',{approval,id},apiKey)};}
      catch(error){result={id,error:error.message};}
      results.push(result);
      results.sort((a,b)=>ids.indexOf(a.id)-ids.indexOf(b.id));
      render();
    }));
    const ok=results.filter(r=>r.image).length;
    state.stage=ok===ids.length?'complete':'approval';
    add('manager',ok===ids.length?txt('Üç mockup hazır.','Three mockups are ready.'):txt(`Bu turda ${ok}/3 mockup tamamlandı. Yeni deneme yine onayını bekler.`,`${ok}/3 mockups completed. Try again after reviewing the errors.`));
  }catch(error){state.stage='approval';add('manager',error.message);}
  finally{working=false;update();}
}
if(state.stage==='running')state.stage='approval';

function renderCatalog(){
  const term=plain($('search').value);
  const genre=$('genre').value;
  const rows=catalog.filter(r=>(!genre||r.genre===genre)&&plain([r.title,r.author,r.designer,r.genre,...r.tags].join(' ')).includes(term));
  $('count').textContent=txt(`${rows.length} / ${catalog.length} kayıt`,`${rows.length} / ${catalog.length} entries`);
  $('catalog').replaceChildren(...rows.map(r=>{
    const card=node('article');
    const show=button(txt('Kaynak kapağı göster','Show source cover'),()=>{
      const img=node('img');img.alt=r.title;
      img.referrerPolicy='no-referrer';img.src=r.image;
      img.addEventListener('error',()=>img.replaceWith(link(txt('Kaynağı aç','Open source'),r.source)),{once:true});
      show.replaceWith(img);
    });
    card.append(show,node('h3',r.title),node('p',[r.author,r.designer].filter(Boolean).join(' · ')),node('small',r.genre+' · '+r.tags.join(' · ')),node('p',r.observation),link(txt('Kaynak','Source'),r.source));
    return card;
  }));
}
$('filters').onsubmit=e=>e.preventDefault();
$('search').oninput=renderCatalog;
$('genre').onchange=renderCatalog;
function renderSettings(){
  $('language').value=prefs.language;
  const list=$('styles');
  list.replaceChildren(...styles.map(([id,label,group])=>{
    const item=node('label'),input=node('input');input.type='checkbox';input.value=id;input.dataset.group=group;
    input.checked=prefs.styles.includes(id);input.onchange=lockStyles;item.append(input,label);return item;
  }));
  lockStyles();
  $('personas').replaceChildren(...team.map(([,name,role,icon,color,bio])=>{
    const d=node('details'),s=node('summary',icon+' '+name+' · '+role);s.style.color=color;d.append(s,node('p',bio));return d;
  }));
}
function lockStyles(){
  const inputs=[...$('styles').querySelectorAll('input')];
  const checked=inputs.filter(x=>x.checked);
  for(const x of inputs)x.disabled=!x.checked&&(checked.length>=3||checked.some(y=>y.dataset.group===x.dataset.group));
}
$('preferences').onsubmit=e=>{
  e.preventDefault();
  prefs={language:$('language').value,styles:[...$('styles').querySelectorAll('input:checked')].map(x=>x.value)};
  localStorage.setItem(key+'-preferences',JSON.stringify(prefs));
  if($('api-key').value.trim())apiKey=$('api-key').value.trim();
  $('api-key').value='';
  document.documentElement.lang=prefs.language;
  $('settings-status').textContent=txt('Tercihler kaydedildi. Anahtar yalnızca bu oturumda kullanılır.','Preferences saved. The key is used for this session only.');
  if(!working&&state.stage==='approval')prepare();
  update();renderCatalog();
};
document.documentElement.lang=prefs.language;
renderSettings();render();
activate(views.includes(location.hash.slice(1))?location.hash.slice(1):'work');
fetch('/benchmark.json').then(response=>{
  if(!response.ok)throw new Error();
  return response.json();
}).then(rows=>{
  catalog=rows;
  for(const value of [...new Set(rows.map(r=>r.genre))].sort()) $('genre').add(new Option(value,value));
  if(state.stage==='approval')prepare();
  update();renderCatalog();
}).catch(()=>{$('count').textContent=txt('Benchmark yüklenemedi.','Benchmark could not be loaded.');});
