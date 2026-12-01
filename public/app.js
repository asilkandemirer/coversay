import { printCover } from './print.js';
import { textModels, imageModels, providers, effortsFor } from './models.js';
import { englishText } from './language.js';
import { icon } from './icons.js';
import { team, styles } from './team.js';
import { questions, intakeFields, fresh, nextQuestion, plain, choose, shortlist, applyBookContext, extractDecisions } from './workflow.js';

const $ = id => document.getElementById(id);
const key = 'kapak-workspace-v1';
function read(key, fallback) {
  try { return JSON.parse(localStorage.getItem(key)) || fallback; } catch { return fallback; }
}
let state = read(key, fresh());
let prefs = read(key + '-preferences', {language:'tr',styles:[]});
let keys={},draftKeys={},draftStyles=[],verified={};
let stats=read(key+'-stats',{});
let lastRound=read(key+'-last-round',null);
let ratingQueue=read(key+'-rating-queue',[]);
let statScope='all';
const comparison=new Set();
const designerColors=[['#f29954','Turuncu','Orange'],['#82b982','Yeşil','Green'],['#b1a3f5','Lavanta','Lavender'],['#e287a8','Pembe','Pink'],['#69c6b6','Turkuaz','Teal'],['#88a4ec','Mavi','Blue'],['#c49a79','Toprak','Clay']];
const custom=()=>prefs.custom||[];
const roster=()=>[...team,...custom().map(x=>[x.id,x.name,x.role||'Tasarımcı','',x.color||'#f29954',x.bio])];
const designers=()=>roster().filter(row=>!['mara','nadia','iris','analyst'].includes(row[0]));
let catalog = [];
const benchmarkFilters=new Set();
let working = false;
let reading = false;
let readingPhase='';
const strategyTask=()=>txt('Görev: Kitabı hedef okura ve doğru rafa konumlandır. Arşivden karşılaştırma örnekleri seç; her birinden Iris’in uyarlayabileceği bir tasarım ilkesi çıkar.','Task: Position the book for its intended reader and shelf. Select relevant archive references and extract principles Iris can adapt.');
let results = [];
let resultIndex=0;
const ratingDrafts=new WeakMap();
let runningAgent='';
let revision=0;
let paused=false;
let resumeWorkflow;
let pauseBarrier;
let workflowNotice='';
const pendingDesigners=new Set();
const waitForWorkflow=async attempt=>{
  if(attempt===revision&&paused)await pauseBarrier;
  return attempt===revision;
};
function setPaused(value){
  paused=value;
  if(paused)pauseBarrier=new Promise(resolve=>{resumeWorkflow=resolve;});
  if(!paused){resumeWorkflow?.();resumeWorkflow=null;}
  renderPanel();
}
let toastTimer;
let projects=read(key+'-projects',[]);
const defaultEfforts={mara:'medium',nadia:'high',iris:'high',analyst:'high'};
const modelSettings=id=>prefs.models?.[id]||{model:textModels[0][0],effort:defaultEfforts[id]||'medium'};
const agentIcons={mara:'heel',nadia:'telescope',iris:'palette',analyst:'chart'};
const people = Object.fromEntries(roster().map(row => [row[0],row]));
const attachments = new Map();
const views = ['work','benchmark','market','team','settings'];
const save = () => localStorage.setItem(key, JSON.stringify(state));
const english = () => prefs.language === 'en';
const txt = (tr,en) => english() ? en : tr;
const tr=value=>english()?(englishText[value]||value):value;
const node = (tag,text='',cls='') => {
  const el = document.createElement(tag);
  el.textContent = text;
  if (cls) el.className = cls;
  return el;
};
let resultsDatabase;
function resultStore(mode,operation){
  resultsDatabase ||= new Promise((resolve,reject)=>{
    const request=indexedDB.open('coversay-mockups',1);
    request.onupgradeneeded=()=>request.result.createObjectStore('rounds');
    request.onsuccess=()=>resolve(request.result);
    request.onerror=()=>reject(request.error);
  });
  return resultsDatabase.then(db=>new Promise((resolve,reject)=>{
    const transaction=db.transaction('rounds',mode);
    const request=operation(transaction.objectStore('rounds'));
    transaction.oncomplete=()=>resolve(request.result);
    transaction.onabort=()=>reject(transaction.error);
  }));
}
function persistResults(round,items){
  return resultStore('readwrite',store=>store.put(items,round)).catch(()=>{
    toast(txt('Mockup kaydedilemedi. Görselleri indirerek saklayabilirsin.','Could not save mockups locally. Download them to keep a copy.'));
  });
}
async function restoreResults(project){
  if(!project.roundId)return;
  try{
    const stored=await resultStore('readonly',store=>store.get(project.roundId));
    if(state===project&&!working&&stored?.length&&!results.length){results=stored;render();}
  }catch{ /* The project remains accessible when local image storage is unavailable. */ }
}
async function downloadComparison(items){
  const images=await Promise.all(items.map(item=>new Promise((resolve,reject)=>{
    const img=new Image();img.onload=()=>resolve(img);img.onerror=reject;
    img.src='data:'+(item.mime||'image/png')+';base64,'+item.image;
  })));
  const cell=390,height=570,gap=18;
  const canvas=document.createElement('canvas');
  canvas.width=items.length*(cell+gap)+gap;canvas.height=height+76;
  const ctx=canvas.getContext('2d');
  ctx.fillStyle='#191b1d';ctx.fillRect(0,0,canvas.width,canvas.height);
  ctx.fillStyle='#eee';ctx.font='18px system-ui';ctx.fillText(title(),gap,29);
  images.forEach((img,index)=>{
    const scale=Math.min(cell/img.width,(height-44)/img.height);
    const w=img.width*scale,h=img.height*scale,x=gap+index*(cell+gap);
    ctx.drawImage(img,x+(cell-w)/2,44,w,h);
    ctx.fillText(people[items[index].id][1],x,canvas.height-36);
  });
  canvas.toBlob(blob=>{
    if(!blob)return;
    const url=URL.createObjectURL(blob);
    download(url,'coversay-mockups.png');setTimeout(()=>URL.revokeObjectURL(url),1500);
  },'image/png');
}
function button(text, action, cls='') {
  const b = node('button',text,cls);
  b.type = 'button';
  b.addEventListener('click', action);
  return b;
}
function modalHeader(dialog,heading){
  const header=node('header','','modal-header');
  const close=button('×',()=>dialog.close(),'modal-close');
  close.setAttribute('aria-label',txt('Kapat','Close'));
  header.append(heading,close);
  return header;
}
function modalConfirm(title,message,acceptLabel,declineLabel=txt('Vazgeç','Cancel')){
  const dialog=node('dialog'),frame=node('div','','modal-frame'),heading=node('h2',title);
  dialog.setAttribute('aria-label',title);
  const body=node('div',message,'modal-body'),footer=node('footer','','modal-footer');
  const decline=button(declineLabel,()=>dialog.close('no')),accept=button(acceptLabel,()=>dialog.close('yes'),'primary');
  decline.autofocus=true;footer.append(decline,accept);
  frame.append(modalHeader(dialog,heading),body,footer);dialog.append(frame);document.body.append(dialog);
  return new Promise(resolve=>{
    dialog.addEventListener('close',()=>{
      const result=dialog.returnValue;dialog.remove();resolve(result);
    },{once:true});
    dialog.showModal();
  });
}
function iconButton(name,label,action){
  const b=button('',action,'icon-button');b.title=label;b.setAttribute('aria-label',label);b.append(icon(name));return b;
}
function toast(message){
  $('toast').textContent=message; clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').textContent='',1800);
}
function download(href,filename){
  const a=node('a');a.href=href;a.download=filename;a.click();
}
function actions(item,{image,text,filename='coversay.txt'}={}){
  const row=node('div','','action-strip');
  const toggle=v=>{item.rating=item.rating===v?'':v;save();like.setAttribute('aria-pressed',String(item.rating==='like'));dislike.setAttribute('aria-pressed',String(item.rating==='dislike'));};
  const like=iconButton('like','Beğen',()=>toggle('like')),dislike=iconButton('dislike','Beğenmedim',()=>toggle('dislike'));
  like.setAttribute('aria-pressed',String(item.rating==='like'));dislike.setAttribute('aria-pressed',String(item.rating==='dislike'));
  row.append(like,dislike,iconButton('download','İndir',()=>{
    if(image){download(image,filename);return;}
    const href=URL.createObjectURL(new Blob([text],{type:'text/plain'}));download(href,filename);setTimeout(()=>URL.revokeObjectURL(href),500);
  }),iconButton('share','Paylaş',async()=>{
    try {
      if(image){
        const blob=await (await fetch(image)).blob();
        const file=new File([blob],filename,{type:blob.type});
        if(navigator.canShare?.({files:[file]})){await navigator.share({files:[file]});return;}
        if(navigator.clipboard?.write&&typeof ClipboardItem!=='undefined'){await navigator.clipboard.write([new ClipboardItem({[blob.type]:blob})]);}
        else {download(image,filename);toast('Paylaşmak için görsel indirildi.');return;}
      }else if(navigator.share){await navigator.share({text});return;}
      else await navigator.clipboard.writeText(text);
      toast('Panoya kopyalandı.');
    }catch(error){if(error.name!=='AbortError')toast('Paylaşım açılamadı. İndir düğmesini kullanabilirsin.');}
  }));
  return row;
}
for(const id of ['work','benchmark','market','team','settings']) document.querySelector('.rail [data-view="'+id+'"]').replaceChildren(icon(id));
$('attach').replaceChildren(icon('plus')); $('composer').querySelector('[type=submit]').replaceChildren(icon('send'));
$('new').replaceChildren(icon('plus'),document.createTextNode('Yeni çalışma'));
$('message').addEventListener('input',()=>{const box=$('message');box.style.height='auto';box.style.height=Math.min(176,box.scrollHeight)+'px';});
for(const area of document.querySelectorAll('.messages,.details,.page')){
  let timer;area.addEventListener('scroll',()=>{area.classList.add('is-scrolling');clearTimeout(timer);timer=setTimeout(()=>area.classList.remove('is-scrolling'),550);},{passive:true});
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

function reconcile() {
  state.conflicts=applyBookContext(state,state.brief)
    .filter(({field,value,current})=>state.resolvedConflicts?.[field] !== JSON.stringify([value,current]));
}
function prepare() {
  if(!state.livePlan?.iris)state.selected=choose(state.decisions.genre?.value,prefs.styles);
  if (catalog.length&&!state.livePlan?.nadia) state.refs=shortlist(catalog.filter(item=>item.reviewed!==false),state.decisions.genre?.value).map(item=>({
    id:item.id, title:item.title, source:item.source, observation:item.observation, transfer:item.transfer,
  }));
  state.stage=state.conflicts?.length?'conflict':prefs.live&&!state.livePlan?.iris?'planning':'approval';
}
function refreshBrief(){
  revision++;
  setPaused(false);
  state.livePlan=null;delete state.strategyTask;state.liveChecked=false;state.remoteQuestion=null;state.remoteAnswer=null;
  delete state.planningStats;
}
const decisionValues=()=>Object.fromEntries(Object.entries(state.decisions).map(([name,value])=>[name,value.value]));
const intakeSuggestions=q=>{
  if(q.key!=='readalikes')return q.options;
  const genre=state.decisions.genre?.value;
  const matches=shortlist(catalog.filter(item=>item.reviewed!==false),genre);
  return matches.length<2?[]:matches.slice(1).map(r=>matches[0].title+' / '+r.title);
};
function invalidate() {
  if (state.stage==='new' || state.stage==='questions') return;
  results=[];delete state.roundId;
  prepare();
}
function ask() {
  if (!state.brief.trim() || reading) return;
  if (nextQuestion(state)) state.stage='questions';
  else prepare();
}
function answer(q,value,assumed=false) {
  state.decisions[q.key]={value,source:assumed?'assumed':'author'};
  reconcile();
  ask();
  update();
  void advanceLive();
}

function answerOptions(values,selected,onPick,label){
  const list=node('div','','answer-options');
  list.setAttribute('role','group');list.setAttribute('aria-label',label);
  for(const value of values){
    const choice=button('',()=>{
      for(const control of list.children)control.setAttribute('aria-pressed',String(control===choice));
      onPick(value);
    },'answer-option');
    choice.setAttribute('aria-pressed',String(selected===value));
    const mark=node('span','','answer-mark');mark.setAttribute('aria-hidden','true');
    choice.append(mark,node('span',tr(value)));list.append(choice);
  }
  return list;
}
function chatQuestion(text,values,onAnswer,onSkip,onDelegate){
  const card=node('section','','question-message answer-card');
  card.append(node('h3',text));
  let selected='';
  const next=button(txt('Devam','Continue'),()=>onAnswer(selected),'primary');
  next.disabled=true;
  if(values.length)card.append(answerOptions(values,'',value=>{selected=value;next.disabled=false;},text));
  const reply=button(txt('Sohbette yanıtla','Reply in chat'),()=>$('message').focus(),'answer-reply');
  card.append(reply);
  const actions=node('div','','answer-footer');
  if(onDelegate)actions.append(button(txt('Ekibe bırak','Leave to the team'),onDelegate,'answer-reply'));
  actions.append(button(txt('Atla','Skip'),onSkip,'answer-reply'));
  if(values.length)actions.append(next);
  card.append(actions);
  return card;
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
  for(const m of state.messages){const box=message(m.role,m.text);box.append(actions(m,{text:m.text}));items.push(box);}
  const q=nextQuestion(state);
  if(reading||runningAgent==='mara'&&!paused){
    const progress=message('manager',readingPhase||txt('Metni yorumluyor, brief için bilgileri çıkarıyorum. Bu sırada not ekleyebilirsin.','I’m interpreting the manuscript and extracting details for the brief. You can keep adding notes.'));
    progress.classList.add('reading-message');progress.setAttribute('role','status');items.push(progress);
  }
  if(q&&state.stage==='questions'&&!reading&&runningAgent!=='mara'&&!state.remoteQuestion){
    items.push(chatQuestion(tr(q.ask),intakeSuggestions(q),value=>{
      add('manager',tr(q.ask));add('user',tr(value));answer(q,value);
    },()=>{
      add('manager',tr(q.ask));add('user',txt('Atla','Skip'));
      if(q.fallback)answer(q,q.fallback,true);
      else{(state.skipped||=[]).push(q.key);ask();update();void advanceLive();}
    },()=>{
      state.skipDiscovery=true;
      for(const question of questions)if(!state.decisions[question.key])state.decisions[question.key]={value:question.fallback,source:'assumed'};
      state.skipLiveQuestions=true;ask();update();void advanceLive();
    }));
  }
  if(state.remoteQuestion){
    const remote=state.remoteQuestion;
    items.push(chatQuestion(remote.question,remote.options,answerRemote,()=>answerRemote('')));
  }
  if(state.stage==='planning'&&!state.remoteQuestion&&!reading&&runningAgent!=='mara'){
    const card=message('manager',runningAgent?txt('Ekip brief üzerinde çalışıyor.','The team is working on the brief.'):txt('Canlı planı hazırlamak için ajanları çalıştır.','Run the agents to prepare the plan.'));
    if(runningAgent)card.classList.add('working-message');
    else card.append(button(txt('Planı hazırla','Prepare plan'),advanceLive));
    items.push(card);
  }
  if(state.stage==='conflict'){
    const conflict=state.conflicts[0];
    const card=message('manager',`İlk briefte ${conflict.value.toLowerCase()} ifadesini okudum. Son kararında ${conflict.current.toLowerCase()} seçilmiş. Kapakta hangisini esas alalım?`);
    const options=node('div','','controls');
    for(const value of [conflict.value,conflict.current]) options.append(button(value,()=>{
      state.resolvedConflicts ||= {};
      state.resolvedConflicts[conflict.field]=JSON.stringify([conflict.value,value]);
      state.decisions[conflict.field]={value,source:'author'};
      add('user',value);reconcile();ask();update();void advanceLive();
    }));
    card.append(options);items.push(card);
  }
  if(state.stage==='approval') {
    const d=state.decisions;
    const names=state.selected.map(id=>people[id][1]).join(', ');
    const options=node('div','','controls');
    const card=message('manager',txt(
      `Kitabın için ${d.audience.value.toLowerCase()} kitlesini ve ${d.genre.value.toLowerCase()} rafını esas alıyorum. Okurda ${d.tone.value.toLowerCase()} kalsın istiyoruz. Iris, ${names} ile üç farklı görsel yaklaşım hazırlayacak. Başlamadan önce eklemek istediğin bir şey var mı?`,
      `We’ll work with the readership “${tr(d.audience.value)}”, the shelf “${tr(d.genre.value)}”, and the feeling “${tr(d.tone.value)}”. Iris selected ${names} to explore three distinct directions. Anything else before we start?`));
    if(state.livePlan?.iris?.summary)card.append(node('p',state.livePlan.iris.summary));
    options.append(button(txt('Üretimi başlat','Start production'),generate,'primary'),button(txt('Bir şey ekle','Add a note'),()=>$('message').focus()));
    card.append(options,node('small',txt('Başlatınca brief seçilen görsel sağlayıcıya gönderilir.','Starting sends the brief to the selected image provider.'),'muted'));items.push(card);
  }
  if(state.productionNotes?.length){
    const note=message('manager',txt('Notları aldım. Yeni brief’e ekleyebilirsin.','I saved your notes. You can add them to the next brief.'));
    if(!working)note.append(button(txt('Notları yeni brief’e ekle','Apply notes to the next brief'),()=>{
      state.brief=[state.brief,...state.productionNotes].join('\n').slice(0,24000);
      delete state.productionNotes;refreshBrief();reconcile();invalidate();ask();update();void advanceLive();
    }));
    items.push(note);
  }
  if(working){
    const progress=message('manager',paused?txt('Üretim duraklatıldı.','Production paused.'):txt('Onay alındı. Ekip çalışıyor.','Approved. The team is working.'));
    if(!paused)progress.classList.add('working-message');
    items.push(progress);
  }
  const successful=results.filter(result=>result.image);
  if(successful.length){
    const gallery=node('div','','result-gallery');
    const current=successful[Math.min(resultIndex,successful.length-1)];
    const figure=node('figure'),img=node('img');
    img.src='data:'+(current.mime||'image/png')+';base64,'+current.image;img.alt=people[current.id][1]+' · mockup';
    const caption=node('figcaption');
    caption.append(node('span',people[current.id][1]+(current.model&&successful.length>3?' · '+current.model:'')),actions(current,{image:img.src,filename:current.id+'-mockup.'+(current.mime==='image/jpeg'?'jpg':'png')}));
    figure.append(img,caption);
    const thumbnails=node('div','','thumbnails');
    successful.forEach((result,i)=>{
      const control=button('',()=>{
        const top=$('messages').scrollTop;resultIndex=i;renderChat();$('messages').scrollTop=top;
        $('messages').querySelectorAll('.thumbnails button')[i]?.focus({preventScroll:true});
      });
      control.title=people[result.id][1]+(result.model&&successful.length>3?' · '+result.model:'');control.setAttribute('aria-label',control.title);
      control.setAttribute('aria-pressed',String(result===current));
      const img=node('img');img.alt='';img.src='data:'+(result.mime||'image/png')+';base64,'+result.image;control.append(img);thumbnails.append(control);
    });
    gallery.append(figure,thumbnails);items.push(gallery);
    if(!working){
      if(new Set(successful.map(item=>item.id)).size>1){
        const oneEach=[...new Map([...successful].reverse().map(item=>[item.id,item])).values()].reverse();
        items.push(button(txt('Mockup’ları yan yana indir','Download side-by-side mockups'),()=>{
          void downloadComparison(oneEach).catch(()=>toast(txt('Karşılaştırma görseli hazırlanamadı.','Could not prepare the comparison image.')));
        }));
      }
      items.push(feedbackCard(current));
    }
  }
  for(const r of results.filter(result=>result.error))items.push(node('p',people[r.id][1]+' · '+r.error,'muted'));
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
  for(const q of intakeFields){
    const decision=state.decisions[q.key];
    if(!decision)continue;
    const source=decision.source==='assumed'?['team',txt('Ekip varsayımı','Team assumption')]:
      decision.source==='text'?['benchmark',txt('Kitap metninden','From the manuscript')]:['person',txt('Yazar kararı','Author decision')];
    const row=button('',()=>editDecision(q,decision),'decision-row');
    const marker=node('span','','decision-source');marker.title=source[1];marker.append(icon(source[0]));
    row.setAttribute('aria-label',[tr(q.label),tr(decision.value),source[1],txt('Düzenle','Edit')].join(' · '));
    row.append(node('span',tr(q.label),'decision-label'),node('span',tr(decision.value),'decision-value'),marker);
    $('decisions').append(row);
  }
  $('decisions').append(button(txt('Baskı ayrıntıları','Print details'),()=>editDecision('print'),'print-details-link'));
  const opened=new Set([...$('agents').querySelectorAll('details[open][data-agent]')].map(row=>row.dataset.agent));
  const openRefs=new Set([...$('agents').querySelectorAll('details[open][data-reference]')].map(row=>row.dataset.reference));
  const heading=node('div','','agent-heading');
  heading.append(node('h3',txt('Ekip ve teslimler','Team and handoffs')));
  if(working||runningAgent||paused){
    const toggle=iconButton(paused?'play':'pause',paused?txt('Akışı sürdür','Resume workflow'):txt('Akışı duraklat','Pause workflow'),()=>{setPaused(!paused);renderChat();});
    toggle.classList.add(paused?'workflow-play':'workflow-pause');heading.append(toggle);
  }
  $('agents').replaceChildren(heading);
  const note=paused?txt('Duraklatıldı. Gönderilmiş istekler sağlayıcıda tamamlanabilir.','Paused. Requests already submitted may finish at the provider.'):workflowNotice;
  if(note){const status=node('p',note,'workflow-notice');status.setAttribute('role','status');$('agents').append(status);}
  if(state.brief){
    const checklist=node('details','','intake-checklist');
    checklist.open=reading||runningAgent==='mara'||opened.has('intake');checklist.dataset.agent='intake';
    checklist.append(node('summary',txt('Brief kontrol listesi','Brief checklist')));
    for(const q of intakeFields){
      const value=state.decisions[q.key];
      const done=value&&value.source!=='assumed';
      const item=node('p',(done?'✓ ':'· ')+tr(q.label)+(value?' · '+tr(value.value):state.skipped?.includes(q.key)?txt(' · Atlandı',' · Skipped'):''),done?'intake-done':'');
      checklist.append(item);
    }
    $('agents').append(checklist);
  }
  const chosen=state.selected.slice();
  const order=['mara','nadia','iris',...chosen,...designers().map(x=>x[0]).filter(id=>!chosen.includes(id)),'analyst'];
  const ready=['approval','running','complete'].includes(state.stage);
  for(const id of order){
    const [,name,role,,color]=people[id];
    const result=results.find(item=>item.id===id);
    const delivery=state.livePlan?.[id]||result?.design||(id==='analyst'?state.analysis:null);
    const designer=designers().some(x=>x[0]===id);
    const skipped=designer&&!chosen.includes(id);
    const active=!paused&&(runningAgent===id||pendingDesigners.has(id)||id==='mara'&&(reading||state.stage==='questions'));
    const handed=Boolean(delivery||result||ready&&['mara','nadia'].includes(id)||ready&&id==='iris'&&state.stage!=='approval');
    const actions={mara:txt('Metni inceliyor','Reading the manuscript'),nadia:txt('Kaynakları inceliyor','Reviewing references'),iris:txt('Brief hazırlıyor','Preparing the brief'),analyst:txt('Kapakları değerlendiriyor','Evaluating covers')};
    let status=skipped?'—':active?(actions[id]||txt('Kapak üretiyor','Creating a cover')):
      result?.error?txt('Üretim hatası','Generation error'):handed?txt('Teslim etti','Delivered'):
      chosen.includes(id)&&ready?txt('Onay bekliyor','Awaiting approval'):'';
    if(paused&&(runningAgent===id||pendingDesigners.has(id)))status=txt('Duraklatıldı','Paused');
    const row=node('details'),sum=node('summary');row.dataset.agent=id;row.open=opened.has(id);
    row.className=active?'active':skipped?'unassigned':handed?'delivered':'';
    const marker=node('span','','agent-icon');marker.style.setProperty('--agent',color);marker.append(icon(agentIcons[id]||'brush'));
    sum.append(marker,node('span',name,'agent-name'),node('span',status,'agent-status'));
    row.append(sum,node('p',tr(role),'agent-role'));
    const settings=modelSettings(id);
    const model=textModels.find(entry=>entry[0]===settings?.model)||textModels[0];
    const effort=settings?.effort;
    const effortLabel={low:txt('Düşük','Low'),medium:txt('Orta','Medium'),high:txt('Yüksek','High')}[effort]||txt('Varsayılan','Default');
    row.append(node('p',model[1]+' · '+effortLabel,'agent-role'));
    const received=id==='nadia'?state.livePlan?.mara:id==='iris'?state.livePlan?.nadia:designer?state.livePlan?.iris:null;
    if((received?.handoff||id==='nadia'&&state.strategyTask)&&(delivery||active||handed||chosen.includes(id))){
      const incoming=node('details','','agent-handoff');
      incoming.append(node('summary',txt('Aldığı brief','Incoming brief')),node('p',id==='nadia'&&state.strategyTask?state.strategyTask:received.handoff));
      row.append(incoming);
    }
    if(delivery?.summary)row.append(node('p',delivery.summary,'agent-delivery'));
    if(delivery?.handoff){const handoff=node('details','','agent-handoff');handoff.append(node('summary',txt('Teslim notu','Handoff')),node('p',delivery.handoff));row.append(handoff);}
    if(result?.error)row.append(node('p',result.error));
    const refs=designer?delivery?.references:id==='nadia'||id==='iris'?(delivery?delivery.references:ready?state.refs:[]):[];
    for(const entry of refs||[]){
      const ref=catalog.find(item=>item.id===(entry.id||entry)||item.title===entry.title);
      if(!ref)continue;
      const preview=node('details','','agent-reference-preview');
      preview.dataset.reference=id+':'+ref.id;
      preview.open=openRefs.has(preview.dataset.reference);
      const label=node('summary',ref.title);
      const img=node('img');img.src=ref.image;img.alt=ref.title;img.loading='lazy';img.referrerPolicy='no-referrer';
      preview.append(label,img);
      if(ref.observation)preview.append(node('p',ref.observation));
      row.append(preview);
    }
    $('agents').append(row);
  }
}
function editDecision(initial){
  const questions=intakeFields;
  const dialog=$('decision-dialog');
  const draft=Object.fromEntries(questions.map(q=>[q.key,state.decisions[q.key]?.value||'']));
  const original={...draft};
  const print={width:135,height:210,spine:15,bleed:3,...state.printCover};
  let printChanged=false, loadingAssets=0;
  const target=initial==='print'?'print':initial.key;
  const heading=node('h2',txt('Proje kararları','Project decisions'));heading.id='decision-title';
  const header=modalHeader(dialog,heading);
  const form=node('form','','modal-frame'),content=node('div','','modal-body decision-content');
  const footer=node('footer','','modal-footer decision-footer');
  const warning=node('p','','decision-warning');warning.setAttribute('role','status');
  const saveButton=node('button',txt('Değişiklikleri kaydet','Save changes'),'primary');
  const changed=()=>questions.some(q=>draft[q.key]!==original[q.key]);
  const affects=()=>!['new','questions'].includes(state.stage);
  function refresh(){
    saveButton.disabled=loadingAssets>0||(!changed()&&!printChanged);
    warning.textContent=changed()&&affects()?txt('Kaydedince mevcut akış durur ve yeni plan yeniden onayına sunulur.','Saving stops the current workflow and sends the new plan back for approval.'):'';
  }
  function field(label,input){
    const wrap=node('label',label);wrap.append(input);return wrap;
  }
  const printSection=node('section','','decision-print');
  printSection.dataset.question='print';
  for(const q of questions){
    const card=node('section','','answer-card decision-question');
    card.dataset.question=q.key;
    card.append(node('h3',tr(q.ask)));
    const choices=[...new Set([original[q.key],...intakeSuggestions(q)].filter(Boolean))];
    const other=txt('Kendi yanıtımı yaz','Write my answer');
    const input=node('input');
    input.maxLength=500;
    const customField=field(txt('Kendi yanıtın','Your answer'),input);
    customField.hidden=choices.length>0;
    if(!choices.length){
      input.value=draft[q.key];card.append(customField);
    }else{
      card.append(answerOptions([...choices,other],draft[q.key],value=>{
        customField.hidden=value!==other;
        draft[q.key]=customField.hidden?value:input.value.trim();
        if(!customField.hidden)input.focus();
        refresh();
      },tr(q.ask)),customField);
    }
    input.oninput=()=>{draft[q.key]=input.value.trim();refresh();};
    content.append(card);
  }
  function drawPrint(){
    printSection.replaceChildren();
    printSection.append(node('h3',txt('Baskı ayrıntıları','Print details')),node('p',txt('İsteğe bağlı. Arka kapak, sırt ve ön kapak için ölçülü bir baskı provası hazırla.','Optional. Prepare a dimensioned proof for the back, spine and front covers.'),'muted'));
    for(const [id,label] of [['copy',txt('Arka kapak yazısı','Back cover copy')],['quotes',txt('Diğer yazarlardan alıntılar ve isimleri','Endorsements and author names')]]){
      const input=node('textarea');input.rows=3;input.maxLength=1400;input.value=print[id]||'';
      input.oninput=()=>{print[id]=input.value;printChanged=true;refresh();};
      printSection.append(field(label,input));
    }
    for(const [id,label] of [['back',txt('Arka kapak görseli','Back cover image')],['logo',txt('Yayınevi logosu','Publisher logo')],['front',txt('Düz ön kapak dosyası','Flat front cover artwork')]]){
      const input=node('input');input.type='file';input.accept='image/png,image/jpeg,image/webp';
      const name=node('small',print[id]?.name||'','muted');name.setAttribute('role','status');
      const remove=button(txt('Kaldır','Remove'),()=>{delete print[id];printChanged=true;drawPrint();});
      remove.hidden=!print[id];
      input.onchange=async()=>{
        const file=input.files[0];if(!file)return;
        if(!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size>750000){
          name.textContent=txt('PNG, JPEG veya WebP seç. En fazla 750 KB.','Choose PNG, JPEG or WebP up to 750 KB.');return;
        }
        loadingAssets++;refresh();
        try{
          const data=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=reject;reader.readAsDataURL(file);});
          print[id]={name:file.name,data};printChanged=true;
          name.textContent=file.name;remove.hidden=false;
        }catch{ name.textContent=txt('Dosya okunamadı.','Could not read the file.'); }
        finally{loadingAssets--;refresh();}
      };
      printSection.append(field(label,input),name,remove);
    }
    const sizes=node('div','','print-sizes');
    for(const [id,label,min,max] of [['width',txt('En (mm)','Width (mm)'),40,500],['height',txt('Boy (mm)','Height (mm)'),40,500],['spine',txt('Sırt (mm)','Spine (mm)'),0,100],['bleed',txt('Taşma (mm)','Bleed (mm)'),0,20]]){
      const input=node('input');input.type='number';input.min=min;input.max=max;input.step='.1';input.required=true;input.value=print[id];
      input.oninput=()=>{print[id]=input.valueAsNumber;printChanged=true;refresh();};
      sizes.append(field(label,input));
    }
    const proof=button(txt('Baskı provasını indir','Download print proof'),()=>{
      if(!validPrint()||loadingAssets)return;
      const href=URL.createObjectURL(new Blob([printCover(title(),print,english())],{type:'text/html'}));
      download(href,'coversay-baski-provasi.html');setTimeout(()=>URL.revokeObjectURL(href),1000);
    });
    printSection.append(sizes,proof);
    refresh();
  }
  function validPrint(){
    const bounds={width:[40,500],height:[40,500],spine:[0,100],bleed:[0,20]};
    if(Object.entries(bounds).every(([id,[min,max]])=>Number.isFinite(print[id])&&print[id]>=min&&print[id]<=max))return true;
    warning.textContent=txt('Baskı ölçülerini kontrol et.','Check the print dimensions.');return false;
  }
  footer.append(warning,saveButton);
  content.append(printSection);
  form.append(header,content,footer);dialog.replaceChildren(form);
  form.onsubmit=e=>{
    e.preventDefault();
    if(loadingAssets||!validPrint())return;
    if(questions.some(q=>original[q.key]&&!draft[q.key])){
      warning.textContent=txt('Düzenlediğin soruya bir yanıt gir.','Enter an answer for the question you edited.');return;
    }
    const replan=changed(),previousPrint=state.printCover;
    if(printChanged){
      state.printCover=print;
      try{save();}catch{
        state.printCover=previousPrint;
        warning.textContent=txt('Tarayıcı depolaması dolu. Daha küçük görseller kullan veya baskı provasını indir.','Browser storage is full. Use smaller images or download the print proof.');return;
      }
    }
    if(replan){
      revision++;
      setPaused(false);
      if(affects())workflowNotice=txt('Akış durduruldu · Kararlar yeniden değerlendiriliyor','Workflow stopped · Reviewing decisions again');
      state.livePlan=null;delete state.strategyTask;delete state.planningStats;state.analysis=null;state.feedback=null;state.remoteQuestion=null;state.remoteAnswer=null;state.liveChecked=false;
      results=[];resultIndex=0;delete state.roundId;
      for(const q of questions)if(draft[q.key]!==original[q.key]&&draft[q.key])state.decisions[q.key]={value:draft[q.key],source:'author'};
      reconcile();ask();
      if(state.stage==='approval')workflowNotice=txt('Kararlar güncellendi · Yeni onay bekleniyor','Decisions updated · Waiting for approval');
    }
    dialog.close();update();if(replan)void advanceLive();
  };
  drawPrint();dialog.showModal();
  [...content.children].find(section=>section.dataset.question===target)?.scrollIntoView({block:'start'});
}
function render() { renderChat(); renderPanel(); renderProjects(); renderTeam(); }
function renderProjects(){
  const list=$('project-history');
  if(!list)return;
  list.replaceChildren(...projects.map((entry,i)=>button(entry.title||'Yeni kitap',()=>{
    if(working||reading||runningAgent)return;
    const [picked]=projects.splice(i,1);
    stashCurrent();state=picked;results=[];resultIndex=0;update();activate('work');void restoreResults(picked);
  })));
}
function stashCurrent(){
  if(state.brief||state.messages.length)projects.unshift(state);
  projects=projects.slice(0,20);
  localStorage.setItem(key+'-projects',JSON.stringify(projects));
}

$('composer').onsubmit=e=>{
  e.preventDefault();
  const value=$('message').value.trim();
  if(!value)return;
  $('message').value='';$('message').style.height='auto';
  if(working){
    add('user',value);
    (state.productionNotes||=[]).push(value);
    update();return;
  }
  if(state.remoteQuestion){answerRemote(value);return;}
  add('user',value);
  const q=nextQuestion(state);
  const explicit=extractDecisions(value);
  if(state.stage==='questions'&&q&&!runningAgent&&!reading&&!Object.keys(explicit).length){answer(q,value);return;}
  state.brief=[state.brief,value].filter(Boolean).join('\n').slice(0,24000);
  if(state.stage==='new')state.deepIntake=true;
  refreshBrief();
  if(state.stage==='new') state.title=value.split('\n')[0].slice(0,45);
  for(const [field,choice] of Object.entries(explicit))if(state.stage!=='new')state.decisions[field]={value:choice,source:'author'};
  reconcile();
  if(['complete','approval','conflict'].includes(state.stage)) invalidate();
  else ask();
  update();void advanceLive();
};
$('message').addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();$('composer').requestSubmit();}});
async function addFiles(files){
  if(working||reading||runningAgent) return;
  reading=true;readingPhase=txt('Dosyayı açıyor ve metni okuyor…','Opening the file and reading the manuscript…');render();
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
        state.deepIntake=true;refreshBrief();
        if(!state.title) state.title=file.name.replace(/\.[^.]+$/,'');
      }
      state.attachments.push({id,name:file.name,image,role:'Karakter referansı'});
      add('user',file.name);
    } catch {add('manager',txt('Dosya açılamadı.','Could not open this file.'));}
  }
  readingPhase=txt('Metindeki işaretleri brief ile eşleştiriyor…','Matching manuscript cues to the brief…');render();
  await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
  reading=false;readingPhase='';
  reconcile();
  if(state.stage==='complete'||state.stage==='approval') invalidate();
  else ask();
  update();void advanceLive();
}
$('attach').onclick=()=>$('files').click();
$('files').onchange=()=>{void addFiles([...$('files').files]);$('files').value='';};
$('work').ondragover=e=>{if(e.dataTransfer.types.includes('Files')){e.preventDefault();$('work').classList.add('drag');}};
$('work').ondragleave=e=>{if(!$('work').contains(e.relatedTarget)) $('work').classList.remove('drag');};
$('work').ondrop=e=>{e.preventDefault();$('work').classList.remove('drag');void addFiles([...e.dataTransfer.files]);};
function clearProject(){
  for(const url of attachments.values()) URL.revokeObjectURL(url);
  attachments.clear();results=[];workflowNotice='';state=fresh();update();activate('work');
}
$('new').onclick=()=>{if(!working&&!reading&&!runningAgent){stashCurrent();clearProject();}};
$('clear').onclick=async()=>{
  if(working||reading||runningAgent)return;
  const choice=await modalConfirm(txt('Yerel çalışmayı sil','Delete local project'),
    txt('Bu çalışma bu tarayıcıdan silinsin mi?','Delete this local project from this browser?'),txt('Sil','Delete'));
  if(choice==='yes'){
    if(state.roundId)await resultStore('readwrite',store=>store.delete(state.roundId)).catch(()=>{});
    clearProject();
  }
};
async function post(path,data,credentials=keys){
  const headers={'Content-Type':'application/json'};
  if(credentials.openai)headers.Authorization='Bearer '+credentials.openai;
  for(const provider of ['google','anthropic','github'])if(credentials[provider]&&(provider!=='github'||data.githubAllowed))
    headers['x-coversay-'+provider]=credentials[provider];
  const response=await fetch(path,{method:'POST',headers,body:JSON.stringify(data)});
  const result=await response.json();
  if(!response.ok) throw new Error(result.error);
  return result;
}
function answerRemote(value){
  if(!state.remoteQuestion)return;
  const question=state.remoteQuestion.question;
  state.remoteQuestion=null;
  if(value)add('user',value);
  state.remoteAnswer=value?question+' → '+value:question+' → Atlandı';
  update();void advanceLive();
}
async function advanceLive(){
  const early=state.stage==='questions'&&state.deepIntake&&!state.liveChecked;
  if(!prefs.live||runningAgent||working||reading||(!early&&state.stage!=='planning')||state.remoteQuestion)return;
  const attempt=revision;
  const models=Object.fromEntries(roster().map(([id])=>[id,modelSettings(id)]));
  const completed=state.livePlan||{};
  try {
    for(const id of early?['mara']:['mara','nadia','iris']){
      if(completed[id] && !(id==='mara'&&state.remoteAnswer&&!state.liveChecked))continue;
      if(!await waitForWorkflow(attempt))return;
      runningAgent=id;render();
      const previous=Object.fromEntries(Object.entries(completed).filter(([role])=>role!==id).map(([role,value])=>[role,value.handoff]));
      if(state.remoteAnswer)previous.authorAnswer=state.remoteAnswer;
      if(id==='nadia'){
        const answers=intakeFields.flatMap(q=>{
          const item=state.decisions[q.key];
          return item?[tr(q.label)+' · '+item.value+' ('+item.source+')']:[];
        });
        const task=[strategyTask(),completed.mara?.handoff,...answers].filter(Boolean).join('\n');
        state.strategyTask=task;previous.mara=task;
      }
      const delivery=await post('/api/workspace/agent',{
        id,brief:state.brief,decisions:decisionValues(),
        previous,settings:models[id],language:prefs.language,custom:custom(),
      });
      if(!await waitForWorkflow(attempt))return;
      completed[id]=delivery;state.livePlan=completed;recordStat(id,delivery);
      if(id==='mara'){
        for(const [field,value] of Object.entries(delivery.findings||{})){
          if(!state.decisions[field])state.decisions[field]={value,source:'text'};
        }
        if(delivery.summary&&!state.remoteAnswer)add('manager',delivery.summary);
        if(delivery.question&&!state.remoteAnswer&&!state.skipLiveQuestions){
          state.remoteQuestion={question:delivery.question,options:delivery.options};return;
        }
        state.liveChecked=true;
        if(early){ask();return;}
      }
      if(id==='nadia'&&delivery.references.length)state.refs=delivery.references.map(value=>catalog.find(item=>item.id===value)).filter(Boolean);
      if(id==='iris'){
        const picked=[...new Set(delivery.designers)].filter(value=>people[value]&&designers().some(x=>x[0]===value));
        if(picked.length===3)state.selected=picked;
      }
      update();
    }
    state.stage='approval';workflowNotice='';
  }catch(error){
    if(attempt!==revision)return;
    add('manager',error.message);
    state.livePlan=null;
  }finally{runningAgent='';update();if(attempt!==revision||(early&&state.liveChecked&&state.stage==='planning'))void advanceLive();}
}
async function generate(){
  if(working||reading||paused||state.stage!=='approval')return;
  const attempt=revision;workflowNotice='';
  let dual=Boolean(prefs.dual);
  if(!dual&&keys.openai&&keys.google){
    const choice=await modalConfirm(txt('Görsel sağlayıcıları','Image providers'),
      txt('Bu turda her iki sağlayıcıyla da görsel üretelim mi?','Generate with both providers this round?'),
      txt('İkisini de kullan','Use both'),txt('Ajan ayarlarını kullan','Use agent settings'));
    if(!choice||attempt!==revision)return;
    dual=choice==='yes';
  }
  state.roundId=crypto.randomUUID();
  lastRound={id:state.roundId,stats:state.planningStats||{}};
  delete state.planningStats;
  localStorage.setItem(key+'-last-round',JSON.stringify(lastRound));
  working=true;results=[];resultIndex=0;state.analysis=null;state.feedback=null;state.stage='running';
  const ids=state.selected.slice();
  update();
  try{
    const {approval}=await post('/api/workspace/approve',{
      title:title(),brief:state.brief,live:Boolean(prefs.live&&state.livePlan?.iris),models:Object.fromEntries(roster().map(([id])=>[id,modelSettings(id)])),imageModel:prefs.imageModel||'',imageModels:prefs.imageModels||{},dual,language:prefs.language,custom:custom(),direction:state.livePlan?.iris?.handoff||'',referenceIds:[...new Set([...(state.pinned||[]),...(state.livePlan?.iris?.references||[]),...(state.livePlan?.nadia?.references||[])])].slice(0,3),decisions:decisionValues(),
      designers:ids,preferences:styles.filter(s=>prefs.styles.includes(s[0])).map(s=>s[1]),
    });
    if(!await waitForWorkflow(attempt))return;
    await Promise.all(ids.map(async id=>{
      pendingDesigners.add(id);renderPanel();
      let result;
      try {result={id,...await post('/api/workspace/render',{approval,id})};}
      catch(error){result={id,error:error.message};}
      if(!await waitForWorkflow(attempt))return;
      pendingDesigners.delete(id);
      if(result.design)recordStat(id,result.design,false);
      const variants=result.variants?.map(v=>({id,design:result.design,...v}))||[result];
      for(const item of variants){results.push(item);if(item.image)recordStat(id,item);}
      results.sort((a,b)=>ids.indexOf(a.id)-ids.indexOf(b.id));
      await persistResults(state.roundId,results);
      if(attempt===revision)render();
    }));
    if(!await waitForWorkflow(attempt))return;
    const count=results.filter(r=>r.image).length;
    const ok=new Set(results.filter(r=>r.image).map(r=>r.id)).size;
    if(prefs.live&&state.livePlan?.iris&&ok){
      runningAgent='analyst';render();
      try{const analysis=await post('/api/workspace/review',{approval});if(!await waitForWorkflow(attempt))return;state.analysis=analysis;recordStat('analyst',analysis);}
      catch(error){if(attempt===revision)add('manager','Analist: '+error.message);}
      finally{runningAgent='';}
    }
    state.stage=ok===ids.length?'complete':'approval';
    add('manager',ok===ids.length?txt(`${count} mockup hazır.`,`${count} mockups are ready.`):txt(`Bu turda ${ok}/3 mockup tamamlandı. Yeni deneme yine onayını bekler.`,`${ok}/3 mockups completed. Try again after reviewing the errors.`));
  }catch(error){if(attempt===revision){state.stage='approval';add('manager',error.message);}}
  finally{pendingDesigners.clear();working=false;update();if(attempt!==revision)void advanceLive();}
}
if(state.stage==='running')state.stage='approval';
if(state.brief && state.stage!=='complete'){reconcile();if(!state.remoteQuestion)ask();save();}

function renderCatalog(focusKey){
  const term=plain($('search').value);
  const media=[['photo',txt('Fotoğraf','Photography')],['collage',txt('Kolaj','Collage')],['illustration',txt('İllüstrasyon','Illustration')],['type',txt('Tipografi','Typography')],['graphic',txt('Grafik','Graphic')]];
  const labels={'series-design':txt('Seriler','Series'),'literary-fiction':txt('Edebî kurgu','Literary fiction'),'crime-thriller':txt('Suç ve gerilim','Crime and thriller'),'sci-fi-fantasy':txt('Bilimkurgu ve fantastik','Sci-fi and fantasy'),'non-fiction':txt('Kurgu dışı','Non-fiction'),'classics-reissue':txt('Klasikler ve yeniden baskılar','Classics and reissues')};
  const filters=[
    ...media.map(([id,label])=>['media:'+id,label,r=>r.medium===id||r.media?.includes(id)]),
    ...[...new Set(catalog.map(r=>r.genre).filter(Boolean))].sort((a,b)=>Number(b==='series-design')-Number(a==='series-design')||a.localeCompare(b))
      .map(id=>['genre:'+id,labels[id]||id.replaceAll('-',' '),r=>r.genre===id]),
    ['photographic-collection','Covering Photography',r=>r.photographic===true],
    ['reviewed',txt('İncelenenler','Reviewed'),r=>r.reviewed===true],
  ];
  const active=filters.filter(([id])=>benchmarkFilters.has(id));
  const rows=catalog.filter(r=>(!active.length||active.some(([, ,match])=>match(r)))&&plain([r.title,r.author,r.designer,r.photographer,r.imprint,r.collection,r.genre,...r.tags].join(' ')).includes(term));
  const count=txt(rows.length+' adet',rows.length+' entries');
  const group=$('benchmark-chips');
  const chip=(id,label,selected,onClick)=>{
    const el=button(label,onClick,'benchmark-chip');el.dataset.filter=id;el.setAttribute('aria-pressed',String(selected));return el;
  };
  const all=chip('all',txt('Tümü','All'),!active.length,()=>{benchmarkFilters.clear();renderCatalog('all');});
  if(active.length){all.append(node('span','×','benchmark-clear'));all.setAttribute('aria-label',txt('Filtreleri temizle','Clear filters'));}
  const total=node('span',count,'benchmark-total');
  group.replaceChildren(all,total,...filters.map(([id,label])=>chip(id,label,benchmarkFilters.has(id),()=>{
    if(benchmarkFilters.has(id))benchmarkFilters.delete(id);else benchmarkFilters.add(id);
    renderCatalog(id);
  })));
  if(typeof focusKey==='string') [...group.children].find(el=>el.dataset.filter===focusKey)?.focus({preventScroll:true});
  $('count').textContent=count;
  $('catalog').replaceChildren(...rows.map(r=>{
    const card=node('article');
    const open=button('',()=>openCover(r),'cover-tile');
    open.setAttribute('aria-label',r.title+' ayrıntıları');
    const img=node('img');img.alt=r.title;img.src=r.image;img.loading='lazy';img.referrerPolicy='no-referrer';
    open.append(img);
    if(r.observation)open.append(node('span',r.observation,'peek'));
    card.append(open,node('h3',r.title));
    return card;
  }));
}
function openCover(r){
  const dialog=$('cover-detail'),frame=node('div','','modal-frame'),body=node('div','','modal-body');
  const label=node('h2',r.title);label.id='cover-detail-title';
  const img=node('img');img.src=r.image;img.alt=r.title;img.referrerPolicy='no-referrer';
  const likes=button(state.pinned?.includes(r.id)?'Örneği kaldır':'Örnek olarak ekle',()=>{
    state.pinned ||= [];
    if(state.pinned.includes(r.id))state.pinned=state.pinned.filter(id=>id!==r.id);
    else state.pinned=[r.id,...state.pinned].slice(0,3);
    invalidate();ask();update();
    likes.textContent=state.pinned.includes(r.id)?'Örneği kaldır':'Örnek olarak ekle';
    toast(state.pinned.includes(r.id)?'Benchmark örneği kaydedildi.':'Benchmark örneği kaldırıldı.');
  });
  likes.disabled=working||Boolean(runningAgent);
  const rating=node('label','Kişisel puan ');
  const score=node('select');score.add(new Option('Puanla',''));
  for(let i=1;i<=5;i++)score.add(new Option(String(i),String(i)));
  score.value=state.scores?.[r.id]||'';
  score.onchange=()=>{state.scores||={};state.scores[r.id]=score.value;save();};
  rating.append(score);
  body.append(node('p',[r.author,r.designer,r.photographer,r.imprint,r.genre].filter(Boolean).join(' · '),'muted'),img,
    node('p',r.observation||txt('Görsel analiz bekliyor.','Visual analysis pending.')),
    ...(r.photographic?[node('small',r.reviewed?txt('Covering Photography · Editoryal kontrol','Covering Photography · Editorial check'):txt('Covering Photography · Kaynak ve otomatik görsel kontrol','Covering Photography · Source and automated visual check'),'muted')]:[]),
    ...(r.needsReview?[node('p',txt('Teknik ayrımı yakın. Editoryal kontrol bekliyor.','The media classification is close. Editorial review pending.'),'muted')]:[]),node('p',r.transfer),rating);
  const footer=node('footer','','modal-footer');
  footer.append(link(txt('Özgün kaynak','Original source'),r.source),likes);
  frame.append(modalHeader(dialog,label),body,footer);dialog.replaceChildren(frame);
  if(!dialog.open)dialog.showModal();

}
$('filters').onsubmit=e=>e.preventDefault();
$('search').oninput=renderCatalog;
function dirty(){
  $('save-settings').disabled=false;$('settings-status').textContent=txt('Kaydedilmemiş değişiklikler','Unsaved changes');
}
function options(select,rows,value){
  select.replaceChildren(...rows.map(([id,label])=>new Option(label,id)));
  if(rows.some(([id])=>id===value))select.value=value;
}
function renderTags(){
  $('styles').replaceChildren(...styles.filter(([id,,group])=>draftStyles.includes(id)||!styles.some(s=>s[2]===group&&draftStyles.includes(s[0]))).map(([id,label])=>{
    const b=button(tr(label),()=>{
      if(draftStyles.includes(id))draftStyles=draftStyles.filter(v=>v!==id);
      else if(draftStyles.length<3)draftStyles.push(id);
      dirty();renderTags();
    });
    b.setAttribute('aria-pressed',String(draftStyles.includes(id)));
    b.disabled=draftStyles.length>=3&&!draftStyles.includes(id);return b;
  }));
}
function connectionRows(){
  $('connections').replaceChildren(...providers.map(([id,label])=>{
    const row=node('div','','connection-row');
    const enabled=Boolean(draftKeys[id]);
    const status=node('span',verified[id]||(enabled?txt('✓ Anahtar eklendi','✓ Key added'):txt('Bağlı değil','Not connected')),'connection-status'+(enabled?' is-on':''));
    const controls=node('div','','controls');
    const locked=id==='github'&&$('github-lock').checked;
    const entry=button(enabled?txt('Değiştir','Replace'):txt('Anahtar ekle','Add key'),()=>{
      $('key-form').dataset.provider=id;$('key-heading').textContent=label;$('connection-key').value='';$('key-dialog').showModal();$('connection-key').focus();
    });
    const test=button(txt('Test et','Test'),async()=>{
      test.disabled=true;status.textContent=txt('Deneniyor…','Testing…');
      try{await post('/api/workspace/provider-test',{provider:id,githubAllowed:!$('github-lock').checked},{[id]:draftKeys[id]});verified[id]=txt('✓ Bağlantı doğrulandı','✓ Connection verified');}
      catch(error){verified[id]=error.message;}
      connectionRows();
    });
    entry.disabled=locked;test.disabled=locked||!enabled;
    controls.append(entry,test);
    if(enabled)controls.append(button(txt('Sil','Remove'),()=>{delete draftKeys[id];delete verified[id];dirty();connectionRows();}));
    const title=node('div');title.append(node('strong',label),node('br'),status);row.append(title,controls);return row;
  }));
  $('github-info').textContent=$('github-lock').checked?
    txt('Bağlamak için kilidi kapat. GitHub satırına asilkandemirer/coversay için Issues yazma yetkili bir anahtar ekle, test et ve kaydet.','To connect, turn off the lock. Add a token with Issues write access to asilkandemirer/coversay, test it, and save.'):
    txt('GitHub’a gönderim yalnızca dışa aktarma penceresinden onaylanınca yapılır.','GitHub sending requires an explicit export confirmation.');
}
function renderSettings(){
  $('language').value=prefs.language||'tr';$('live-agents').checked=Boolean(prefs.live);
  $('dual-images').checked=Boolean(prefs.dual);$('github-lock').checked=prefs.githubLock!==false;
  options($('image-model'),imageModels,prefs.imageModel||'gpt-image-1.5');
  const labels={'':txt('Varsayılan','Default'),low:txt('Düşük','Low'),medium:txt('Orta','Medium'),high:txt('Yüksek','High')};
  $('model-settings').replaceChildren(...roster().map(([id,name,role])=>{
    const row=node('div','','model-row'),heading=node('div');heading.append(node('div',name),node('small',role,'muted'));
    const model=node('select');model.dataset.model=id;model.setAttribute('aria-label',name+' model');
    options(model,textModels,prefs.models?.[id]?.model);
    const wrap=node('label','','effort-control'),effort=node('input'),output=node('output');
    effort.type='range';effort.min='0';effort.step='1';effort.dataset.effort=id;effort.setAttribute('aria-label',name+' '+txt('efor','effort'));
    const refresh=selected=>{
      const list=effortsFor(model.value);effort.max=String(list.length-1);effort.disabled=list.length===1;
      effort.value=String(Math.max(0,list.indexOf(selected)));effort.dataset.value=list[Number(effort.value)];
      output.textContent=labels[effort.dataset.value];
    };
    effort.oninput=()=>{refresh(effortsFor(model.value)[Number(effort.value)]);dirty();};
    model.onchange=()=>{refresh('');dirty();};
    refresh(modelSettings(id).effort);wrap.append(effort,output);row.append(heading,model,wrap);
    if(designers().some(x=>x[0]===id)){
      const visual=node('select');visual.dataset.image=id;visual.setAttribute('aria-label',name+' '+txt('görsel modeli','image model'));
      options(visual,[['',txt('Varsayılan görsel','Default image')],...imageModels],prefs.imageModels?.[id]||'');row.append(visual);
    }
    return row;
  }));
  draftStyles=[...(prefs.styles||[])];draftKeys={...keys};renderTags();connectionRows();$('save-settings').disabled=true;
}
$('key-close').onclick=()=>$('key-dialog').close();
$('key-form').onsubmit=e=>{
  e.preventDefault();const id=$('key-form').dataset.provider;
  if(id==='github'&&$('github-lock').checked)return;
  const value=$('connection-key').value.trim();if(!value)return;
  draftKeys[id]=value;delete verified[id];$('connection-key').value='';$('key-dialog').close();dirty();connectionRows();
};
$('preferences').addEventListener('change',dirty);
$('github-lock').onchange=()=>{if($('github-lock').checked){delete draftKeys.github;delete keys.github;delete verified.github;prefs.githubLock=true;localStorage.setItem(key+'-preferences',JSON.stringify(prefs));}connectionRows();};
$('language').onchange=()=>{
  prefs.language=$('language').value;localStorage.setItem(key+'-preferences',JSON.stringify(prefs));localize();renderTags();connectionRows();render();renderCatalog();dirty();
};
$('preferences').onsubmit=e=>{
  e.preventDefault();
  if(working||runningAgent){toast(txt('Devam eden teslimi bekle.','Wait for the current task.'));return;}
  const models=Object.fromEntries([...$('model-settings').querySelectorAll('[data-model]')].map(m=>[m.dataset.model,{model:m.value,effort:$('model-settings').querySelector('[data-effort="'+m.dataset.model+'"]').dataset.value}]));
  const imageAssignments=Object.fromEntries([...$('model-settings').querySelectorAll('[data-image]')].map(m=>[m.dataset.image,m.value]));
  prefs={...prefs,models,imageModels:imageAssignments,live:$('live-agents').checked,dual:$('dual-images').checked,
    githubLock:$('github-lock').checked,imageModel:$('image-model').value,language:$('language').value,styles:[...draftStyles]};
  keys={...draftKeys};
  localStorage.setItem(key+'-preferences',JSON.stringify(prefs));
  if(['planning','approval','conflict'].includes(state.stage)){invalidate();ask();}
  $('save-settings').disabled=true;
  $('settings-status').textContent=txt('Kaydedildi','Saved');
  localize();update();renderCatalog();
};
function localize(){
  for(const close of document.querySelectorAll('.modal-close'))close.setAttribute('aria-label',txt('Kapat','Close'));
  document.documentElement.lang=prefs.language||'tr';
  for(const el of document.querySelectorAll('[data-i]'))el.textContent=tr(el.dataset.i);
  for(const [view,label] of [['work','Çalışma Alanı'],['benchmark','Benchmark'],['market','Çok Satanlar'],['team','Ekip'],['settings','Ayarlar']]){
    const control=document.querySelector('.rail [data-view="'+view+'"]');
    control.title=tr(label);control.setAttribute('aria-label',tr(label));
  }
  $('new').replaceChildren(icon('plus'),document.createTextNode(tr('Yeni çalışma')));
  $('message').placeholder=txt('Kitabından bahset…','Tell me about your book…');
  $('message').setAttribute('aria-label',txt('Mesaj','Message'));
  $('search').placeholder=txt('Kitap, teknik veya tasarımcı','Book, technique or designer');
}
const emptyStat=()=>({deliveries:0,picked:0,ratings:[],tokens:0,usd:0,priced:0});
const roundStats=()=>state.roundId&&lastRound?.id===state.roundId?lastRound.stats:null;
function persistStats(){
  localStorage.setItem(key+'-stats',JSON.stringify(stats));
  localStorage.setItem(key+'-last-round',JSON.stringify(lastRound));
}
function recordStat(id,result,delivery=true){
  if(id==='mara')return;
  const round=state.stage==='planning'?(state.planningStats||={}):roundStats();
  const usage=result?.usage||{};
  const input=Number(usage.input_tokens??usage.promptTokenCount)||0;
  const output=Number(usage.output_tokens??usage.candidatesTokenCount)||0;
  for(const row of [stats[id]||=emptyStat(),...(round?[round[id]||=emptyStat()]:[])]){
    if(delivery)row.deliveries++;
    row.tokens+=input+output;
    if(result?.model==='claude-sonnet-4-6'&&(input||output)){row.usd+=(input*3+output*15)/1e6;row.priced++;}
  }
  persistStats();
}
function renderTeam(){
  const cards=roster().map(([id,name,role,,color,bio])=>{
    const card=button('',()=>openPersona(id),'team-card'),mark=icon(agentIcons[id]||'brush');
    mark.style.color=color;card.append(mark,node('strong',name),node('small',tr(role),'muted'),node('span',bio,'persona-preview'));return card;
  });
  const addDesigner=button('',openDesigner,'team-card add-designer');
  addDesigner.append(icon('plus'),node('strong',txt('Tasarımcı oluştur','Create designer')));
  $('personas').replaceChildren(...cards,addDesigner);
  renderStats();
}
function renderStats(){
  const root=$('team-stats');
  const filters=node('div','','stat-filters');
  for(const [scope,label] of [['latest',txt('Son üretim','Latest run')],['all',txt('Tüm çalışmalar','All work')]]){
    const tab=button(label,()=>{statScope=scope;renderStats();});
    tab.setAttribute('aria-pressed',String(scope===statScope));filters.append(tab);
  }
  const data=statScope==='latest'?lastRound?.stats||{}:stats;
  const table=node('table','','stat-matrix'),header=node('tr');
  for(const title of [txt('Ajan','Agent'),txt('Teslim','Deliveries'),txt('Seçilme','Picks'),txt('Yazar puanı','Author rating'),'Token',txt('Tahmini maliyet','Estimated cost')])header.append(node('th',title));
  table.createTHead().append(header);
  const body=table.createTBody();
  const average=row=>row.ratings?.length?row.ratings.reduce((a,b)=>a+b,0)/row.ratings.length:null;
  for(const [id,name,,,color] of roster().filter(x=>x[0]!=='mara')){
    const row=body.insertRow(),summary=data[id]||{};
    const pick=button(name,()=>{
      if(comparison.has(id))comparison.delete(id);
      else{if(comparison.size===2)comparison.delete(comparison.values().next().value);comparison.add(id);}
      renderStats();document.getElementById('compare-'+id)?.focus();
    });
    pick.id='compare-'+id;pick.setAttribute('aria-pressed',String(comparison.has(id)));
    row.classList.toggle('comparing',comparison.has(id));row.insertCell().append(pick);
    for(const value of [summary.deliveries||0,summary.picked||0])row.insertCell().textContent=value;
    const rating=row.insertCell(),avg=average(summary);
    if(avg===null)rating.textContent='—';
    else{
      const bar=node('progress');bar.max=5;bar.value=avg;bar.style.accentColor=color;bar.setAttribute('aria-label',name+' '+avg.toFixed(1)+'/5');
      rating.append(bar,document.createTextNode(' '+avg.toFixed(1)+'/5'));
    }
    row.insertCell().textContent=summary.tokens||0;
    row.insertCell().textContent=summary.priced?'≈ $'+summary.usd.toFixed(4):'—';
  }
  const scroll=node('div','','stat-scroll');scroll.append(table);
  const insight=node('div','','stat-insight');insight.setAttribute('aria-live','polite');
  const selected=[...comparison].map(id=>[people[id][1],data[id]||{}]);
  if(!selected.length)insight.textContent=txt('Tek ajanı incelemek veya iki ajanı kıyaslamak için isme tıkla.','Select an agent to inspect or two agents to compare.');
  else{
    for(const [name,row] of selected)insight.append(node('p',name+' · '+(row.deliveries||0)+' '+txt('teslim','deliveries')+' · '+(row.picked||0)+' '+txt('seçim','picks')+' · '+(row.ratings?.length||0)+' '+txt('yazar puanı','author ratings')));
    if(selected.length===2){
      const [a,b]=selected.map(([,row])=>average(row));
      insight.append(node('p',a!==null&&b!==null?txt('Ortalama puan farkı ','Average rating difference ')+Math.abs(a-b).toFixed(1)+'/5':txt('Puan farkı için iki ajanın da yazar puanı olmalı.','Both agents need author ratings to compare scores.')));
    }
  }
  root.replaceChildren(filters,scroll,insight);
}
const personaDetails={
  mara:'Metni, yazarın yanıtlarını ve belirsizlikleri bir araya getirir. Ekibin önerilerini yazara sunar ve üretim onayını bekler.',
  nadia:'Tür, hedef okur ve raf konumunu değerlendirir. Benchmark kayıtlarından hangi yaklaşımın neden işe yaradığını çıkarıp Iris’e iletir.',
  iris:'Stratejiyi görsel brief’e çevirir. Birbirinden farklı yaklaşımlar getirecek üç tasarımcı seçer ve teslimlerde kitabın hedefini gözetir.',
  nell:'Gündelik jestler ve ışığı fırça iziyle taşır. Figürün duruşunu ve sıcaklık farklarını anlatının duygusunu kurmak için kullanır.',
  kit:'Sahne tasarımındaki mekân ve perspektif oyunlarını afiş mantığıyla birleştirir. Küçük ölçekte de çalışan güçlü siluetler arar.',
  martin:'Raf mesafesinden ilk okunan öğeyi belirler. Bir güçlü simgeye yer açmak için tipografik hiyerarşiyi ve boşluğu düzenler.',
  leonie:'35 mm fotoğrafın grenini ve kadraj dışındaki olay hissini kullanır. Işık, kırpma ve atmosfer üzerinden çalışır.',
  edith:'Kâğıt, kat, kabartma ve baskı iziyle kitabın elde nasıl hissedileceğini düşünür. Malzeme seçimini anlatının parçası yapar.',
  rafi:'Farklı yüzeylerden koparılmış parçaları bir araya getirir. Kesik, katman ve ölçek farklarıyla hikâyenin gerilimini görünür kılar.',
  june:'Başlığı kompozisyonun bir parçası gibi çizer. Elle boyanmış harflerde ritim kurarken küçük boyda okunurluğu gözetir.',
  analyst:'Adayları brief’e uygunluk ve görsel anlatım üzerinden inceler. Karar özetini ve yazar geri bildirimini değerlendirme kaydına alır.'
};
function openPersona(id){
  const [,name,role,,color,bio]=people[id],dialog=$('persona-dialog');
  const mark=icon(agentIcons[id]||'brush');mark.style.color=color;
  const heading=node('h2',name);heading.id='persona-title';
  const frame=node('div','','modal-frame'),body=node('div','','modal-body');
  body.append(mark,node('small',tr(role),'muted'),node('p',bio));
  if(personaDetails[id])body.append(node('p',personaDetails[id]));
  frame.append(modalHeader(dialog,heading),body);dialog.replaceChildren(frame);dialog.showModal();
}
function openDesigner(){
  if(custom().length>=12){toast(txt('En fazla 12 özel tasarımcı.','Up to 12 custom designers.'));return;}
  const form=$('new-designer');
  form.reset();
  const professions=['İllüstratör','Grafik tasarımcı','Analog fotoğrafçı','Tipografi tasarımcısı','Baskı tasarımcısı','Kolaj sanatçısı','Sahne tasarımcısı'];
  const notes=['Görsel motifleri ve dokuyu','Biçim, hiyerarşi ve boşluğu','Işık, kadraj ve greni','Harf, ritim ve okunurluğu','Malzeme ve baskı izlerini','Katmanları ve ölçek farklarını','Mekân, perspektif ve atmosferi'];
  options(form.elements.role,professions.map(role=>[role,role]));
  const swatches=$('designer-colors');
  swatches.replaceChildren(...designerColors.map(([color,trName,enName],index)=>{
    const label=node('label','','designer-swatch'),radio=node('input');radio.type='radio';radio.name='color';radio.value=color;radio.checked=index===0;
    radio.setAttribute('aria-label',txt(trName,enName));label.title=txt(trName,enName);
    const dot=node('span');dot.style.background=color;label.append(radio,dot);return label;
  }));
  const bio=form.elements.bio, counter=$('designer-count');
  function count(){counter.textContent=bio.value.length+' / 400';}
  bio.oninput=count;count();
  $('designer-generate').onclick=()=>{
    const seed=bio.value.trim().replace(/\s+/g,' ').replace(/[.!?,;:]+$/,'').slice(0,170);
    const roleIndex=form.elements.role.selectedIndex;
    bio.value=(txt(notes[roleIndex]+' kitabın tonuna göre kullanır. ','Uses the tools of their profession to match the tone of the book. ')+
      (seed?txt('Çalışmalarında şu ilgi alanlarından beslenir: ','Draws on these interests: ')+seed+'. ':'')+
      txt('Kapakta tek bir güçlü fikir kurar ve başlığın okunurluğunu gözetir.','Builds around one strong cover idea and keeps the title legible.')).slice(0,400);
    count();
  };
  $('designer-dialog').showModal();
}
$('designer-close').onclick=()=>$('designer-dialog').close();
$('new-designer').onsubmit=e=>{
  e.preventDefault();if(working||runningAgent){toast(txt('Üretim tamamlanınca tekrar dene.','Try again when production finishes.'));return;}
  if(custom().length>=12)return;
  const data=new FormData(e.currentTarget),name=String(data.get('name')).trim(),bio=String(data.get('bio')).trim();
  const color=data.get('color');
  if(!name||!bio||!designerColors.some(entry=>entry[0]===color))return;
  const person={id:'custom-'+crypto.randomUUID(),name,bio,role:String(data.get('role')),color};
  prefs.custom=[...custom(),person];people[person.id]=roster().at(-1);
  localStorage.setItem(key+'-preferences',JSON.stringify(prefs));
  $('designer-dialog').close();renderSettings();renderTeam();renderPanel();
};
function feedbackCard(item){
  if(state.feedback?.skipped)return node('p',txt('Puanlama atlandı.','Rating skipped.'),'muted');
  if(state.feedback)return node('p',txt('Kapak puanın kaydedildi.','Your cover rating was saved.'),'muted');
  const form=node('form','','author-feedback');
  form.append(node('h3',txt('Bu kapağı değerlendir','Rate this cover')),
    node('p',txt(people[item.id][1]+' · İsteğe bağlı',people[item.id][1]+' · Optional'),'muted'));
  const criteria=[
    ['fit',txt('Kapak kitabın havasını ne kadar iyi yansıtıyor?','How well does the cover capture the mood of the book?'),txt('Hiç yansıtmıyor','Not at all'),txt('Tam yansıtıyor','Very well')],
    ['legibility',txt('Küçük görselde başlığı ne kadar kolay okuyorsun?','How easily can you read the title at thumbnail size?'),txt('Çok zor','Very hard'),txt('Çok kolay','Very easy')],
    ['interest',txt('Bu kapağı rafta görsen kitabı eline almak ister miydin?','Would you pick up this book if you saw it on a shelf?'),txt('Kesinlikle hayır','Definitely not'),txt('Kesinlikle evet','Definitely yes')],
  ];
  const draft=ratingDrafts.get(item)||{};
  ratingDrafts.set(item,draft);
  const submit=node('button',txt('Puanı kaydet','Save rating'),'primary');
  const refresh=()=>{submit.disabled=criteria.some(([id])=>!draft[id]);};
  for(const [id,question,low,high] of criteria){
    const field=node('fieldset','','rating-field'),scale=node('div','','rating-scale');
    field.append(node('legend',question));
    for(let value=1;value<=5;value++){
      const option=node('label'),radio=node('input');
      radio.type='radio';radio.name=id;radio.value=String(value);radio.checked=draft[id]===value;
      radio.onchange=()=>{draft[id]=value;refresh();};
      option.append(radio,node('span',String(value)));scale.append(option);
    }
    const anchors=node('div','','rating-anchors');
    anchors.append(node('span',low),node('span',high));
    field.append(scale,anchors);form.append(field);
  }
  const feedbackActions=node('div','','controls');
  feedbackActions.append(button(txt('Atla','Skip'),()=>{state.feedback={skipped:true};update();}),submit);
  form.append(feedbackActions);refresh();
  form.onsubmit=e=>{
    e.preventDefault();
    if(submit.disabled||state.feedback)return;
    const ratings={...draft};
    const score=(ratings.fit+ratings.legibility+ratings.interest)/criteria.length;
    state.feedback={id:item.id,model:item.model,score,ratings};
    recordStat(item.id,null,false);
    for(const metric of [stats[item.id],roundStats()?.[item.id]].filter(Boolean)){metric.picked++;metric.ratings.push(score);}
    persistStats();
    ratingQueue.push({id:crypto.randomUUID(),designer:item.id,model:item.model,ratings});
    localStorage.setItem(key+'-rating-queue',JSON.stringify(ratingQueue));update();
  };
  return form;
}
function evaluation(){
  return JSON.stringify({analyst:state.analysis?{summary:state.analysis.summary,assessment:state.analysis.handoff}:null,
    author:state.feedback,interaction:results.filter(r=>r.rating).map(r=>({rating:r.rating,model:r.model}))},null,2);
}
function exportMode(){
  const images=$('export-form').elements.scope.value==='images';
  $('export-github').disabled=images||prefs.githubLock!==false||$('github-lock').checked||!keys.github||!ratingQueue.length;
  $('export-note').textContent=images?txt('Görseller yerel HTML dosyasına eklenir.','Images are included in a local HTML file.'):txt(ratingQueue.length+' puanlama toplu gönderim için bekliyor.',ratingQueue.length+' ratings are queued for batch publishing.');
}
$('export-evaluation').onclick=()=>{$('export-form').elements.scope.value='text';exportMode();$('export-dialog').showModal();};
$('export-form').onchange=exportMode;$('export-close').onclick=()=>$('export-dialog').close();
$('export-form').onsubmit=e=>{
  e.preventDefault();const images=e.currentTarget.elements.scope.value==='images';
  const escape=s=>s.replace(/[&<>]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;'}[c]));
  const text=images?evaluation():JSON.stringify({...JSON.parse(evaluation()),queuedRatings:ratingQueue},null,2);
  const content=images?'<!doctype html><meta charset="utf-8"><title>CoverSay</title><pre>'+escape(text)+'</pre>'+
    results.filter(r=>r.image&&/^[a-z0-9+/=]+$/i.test(r.image)).map(r=>'<img alt="Mockup" width="400" src="data:'+(['image/png','image/jpeg','image/webp'].includes(r.mime)?r.mime:'image/png')+';base64,'+r.image+'">').join(''):text;
  const href=URL.createObjectURL(new Blob([content],{type:images?'text/html':'application/json'}));
  download(href,'coversay-evaluation.'+(images?'html':'json'));setTimeout(()=>URL.revokeObjectURL(href),500);$('export-dialog').close();
};
$('export-github').onclick=async()=>{
  const control=$('export-github');
  if(control.disabled||prefs.githubLock!==false||$('github-lock').checked||!keys.github)return;
  const batch=ratingQueue.slice(0,75);
  if(!batch.length)return;
  const choice=await modalConfirm(txt('GitHub’a gönder','Send to GitHub'),
    txt(batch.length+' puanlama herkese açık asilkandemirer/coversay deposunda issue olarak yayımlanacak.',
      batch.length+' ratings will be published as an issue on the public asilkandemirer/coversay repository?'),
    txt('Yayımla','Publish'));
  if(choice!=='yes'||prefs.githubLock!==false||$('github-lock').checked||!keys.github)return;
  control.disabled=true;
  try{
    const published=await post('/api/workspace/export',{githubAllowed:true,summary:JSON.stringify({version:1,ratings:batch},null,2)},{github:keys.github});
    const sent=new Set(batch.map(entry=>entry.id));
    ratingQueue=ratingQueue.filter(entry=>!sent.has(entry.id));
    localStorage.setItem(key+'-rating-queue',JSON.stringify(ratingQueue));
    exportMode();
    if(published.url)$('export-note').append(' ',link(txt('Issue’yu aç','Open issue'),published.url));
  }catch(error){exportMode();$('export-note').textContent=error.message;}
};

localize();renderSettings();render();void restoreResults(state);
activate(views.includes(location.hash.slice(1))?location.hash.slice(1):'work');
fetch('/benchmark.json').then(response=>{
  if(!response.ok)throw new Error();
  return response.json();
}).then(rows=>{
  catalog=rows;
  if(state.stage==='approval'&&!state.livePlan)prepare();
  update();renderCatalog();
}).catch(()=>{$('count').textContent=txt('Benchmark yüklenemedi.','Benchmark could not be loaded.');});
