import {filterLibrary,libraryGroups,genreLabels} from './library-view.js';
import {createArchiveClient} from './archive.js';
import { printCover } from './print.js';
import { textModels, imageModels, providers, effortsFor,defaultImageModel,imagePlan } from './models.js';
import { translate,dictionary } from './language.js';
import { icon } from './icons.js';
import { team, styles } from './team.js';
import {personas as practice,promptVersion,personaPortraits,assignmentFor} from './personas.js';
import {migrateModelSettings,groupSettings,connectedModels,compatibleImages} from './model-settings.js';
import {detectKeyProvider,connectionModels} from './connections.js';
import {styleContract,productionFor,runLimited} from './production.js';
import {createVoiceInput} from './voice-input.js';
import { questions, intakeFields, fresh, nextQuestion, plain, choose, shortlist, applyBookContext, extractDecisions, delegateIntake, stableHash } from './workflow.js';

const staticTextNodes=[];
const staticWalker=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);
while(staticWalker.nextNode()){const text=staticWalker.currentNode;if(text.textContent.trim())staticTextNodes.push([text,text.textContent]);}
const staticAttributes=[...document.querySelectorAll('[aria-label],[title],[placeholder]')].flatMap(el=>['aria-label','title','placeholder'].filter(attr=>el.hasAttribute(attr)).map(attr=>[el,attr,el.getAttribute(attr)]));
const $ = id => document.getElementById(id);
const key = 'kapak-workspace-v1';
function read(key, fallback) {
  try { return JSON.parse(localStorage.getItem(key)) || fallback; } catch { return fallback; }
}
let archiveReady=false;
let state = read(key, fresh());
let prefs = migrateModelSettings(read(key + '-preferences', {language:'tr',styles:[]}));
let keys={},draftKeys={},draftStyles=[],verified={};
let draftLive=Boolean(prefs.live);
let serverProviders={};
let voice;
let updateInfo=null;
let shelfSearch='',shelfMedium='';
let settingSection='general';
state.authorShelfIds ||= state.pinned||[];
delete state.pinned;
if(state.intakeVersion!=='0.5.0'){state.remoteQuestion=null;state.intakeVersion='0.5.0';}
let stats=read(key+'-stats',{});
let lastRound=read(key+'-last-round',null);
let ratingQueue=read(key+'-rating-queue',[]);
let ratingReceipts=read(key+'-rating-receipts',[]);
let statScope='all';
const comparison=new Set();
const designerColors=[['#f29954','Turuncu','Orange'],['#82b982','Yeşil','Green'],['#b1a3f5','Lavanta','Lavender'],['#e287a8','Pembe','Pink'],['#69c6b6','Turkuaz','Teal'],['#88a4ec','Mavi','Blue'],['#c49a79','Toprak','Clay']];
const custom=()=>prefs.custom||[];
const roster=()=>[...team,...custom().map(x=>[x.id,x.name,x.role||'Tasarımcı','',x.color||'#f29954',x.bio])];
const designers=()=>roster().filter(row=>!['mara','nadia','iris','analyst'].includes(row[0]));
let catalog = [];
const libraryFilters={genre:new Set(),media:new Set(),year:new Set(),collection:new Set()};
let openFilter='',libraryLimit=72,webBooks=null,webSearchRevision=0;
let working = false;
let reading = false;
let readingPhase='';
const strategyTask=()=>tr('Görev: Kitabın okur vaadini ve raf konumunu belirle. Kendi araştırmanı gerekçelendir; Iris’e yalnızca hikâye, duygu, okur ve sınırları aktar. Yazar seçkisi görsel referans değildir.');
let results = [];
let productionApproval='';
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
const modelSettings=id=>{const chosen=groupSettings(prefs,id),available=textChoices();return !available.length||available.some(([model])=>model===chosen.model)?chosen:{model:available[0][0],effort:effortsFor(available[0][0]).includes(chosen.effort)?chosen.effort:''};};
const connections=()=>Object.fromEntries(['openai','google','anthropic','xai'].map(id=>[id,Boolean(serverProviders[id]&&verified[id]?.status==='verified')]));
const textChoices=()=>connectionModels(textModels,serverProviders,verified);
const imageChoices=()=>connectionModels(imageModels,serverProviders,verified);
const liveMode=()=>Boolean(prefs.live&&textChoices().length);
const agentIcons={mara:'heel',nadia:'telescope',iris:'palette',analyst:'chart'};
const people = Object.fromEntries(roster().map(row => [row[0],row]));
const attachments = new Map();
const views = ['work','benchmark','market','team','settings','archive'];
const archive=createArchiveClient({onStatus(status){const el=$('archive-status');if(el){el.dataset.status=status;el.textContent=tr(status==='saving'?'Kaydediliyor…':status==='error'?'Kayıt tamamlanamadı. Tekrar dene.':'Bu Mac’e kaydedildi');}}});
const identify=project=>{project.id ||= 'project-'+stableHash(project.title+'|'+project.brief+'|'+(project.messages?.[0]?.text||'')).toString(36)+'-'+(project.brief||project.messages?.length?'saved':crypto.randomUUID());return project;};
const save = () => {identify(state);if(archiveReady){state.updatedAt=new Date().toISOString();archive.enqueue(state);}try{localStorage.setItem(key,JSON.stringify(state));}catch{if(!archiveReady)toast(tr('Tarayıcı kaydı dolu. Uygulama arşivi açılıyor…'));}};

const english = () => prefs.language === 'en';
const tr=(value,variables)=>translate(value,prefs.language||'tr',variables);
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
  return archive.saveRound({id:round,project:identify(state),items:items.map(({image,...metadata})=>metadata)}).then(()=>resultStore('readwrite',store=>store.put(items,round)).catch(()=>{})).catch(()=>{
    toast(tr('Mockup kaydedilemedi. Görselleri indirerek saklayabilirsin.'));
  });
}
async function restoreResults(project){
  if(!project.roundId)return;
  try{
    let stored=(await archive.round(project.roundId)).items;
    if(!stored?.length)stored=await resultStore('readonly',store=>store.get(project.roundId));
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
  const header=node('header',tr(''),'modal-header');
  const close=button(tr('×'),()=>dialog.close(),'modal-close');
  close.setAttribute('aria-label',tr('Kapat'));
  header.append(heading,close);
  return header;
}
function modalConfirm(title,message,acceptLabel,declineLabel=tr('Vazgeç')){
  const dialog=node('dialog'),frame=node('div','','modal-frame'),heading=node('h2',title);
  dialog.setAttribute('aria-label',title);
  const body=node('div',message,'modal-body'),footer=node('footer',tr(''),'modal-footer');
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
  const like=iconButton('like',tr('Beğen'),()=>toggle('like')),dislike=iconButton('dislike',tr('Beğenmedim'),()=>toggle('dislike'));
  like.setAttribute('aria-pressed',String(item.rating==='like'));dislike.setAttribute('aria-pressed',String(item.rating==='dislike'));
  row.append(like,dislike,iconButton('download',tr('İndir'),()=>{
    if(image){download(image,filename);return;}
    const href=URL.createObjectURL(new Blob([text],{type:'text/plain'}));download(href,filename);setTimeout(()=>URL.revokeObjectURL(href),500);
  }),iconButton('share',tr('Paylaş'),async()=>{
    try {
      if(image){
        const blob=await (await fetch(image)).blob();
        const file=new File([blob],filename,{type:blob.type});
        if(navigator.canShare?.({files:[file]})){await navigator.share({files:[file]});return;}
        if(navigator.clipboard?.write&&typeof ClipboardItem!=='undefined'){await navigator.clipboard.write([new ClipboardItem({[blob.type]:blob})]);}
        else {download(image,filename);toast(tr('Paylaşmak için görsel indirildi.'));return;}
      }else if(navigator.share){await navigator.share({text});return;}
      else await navigator.clipboard.writeText(text);
      toast(tr('Panoya kopyalandı.'));
    }catch(error){if(error.name!=='AbortError')toast(tr('Paylaşım açılamadı. İndir düğmesini kullanabilirsin.'));}
  }));
  return row;
}
for(const id of ['work','benchmark','market','team','settings']) document.querySelector('.rail [data-view="'+id+'"]').replaceChildren(icon(id));
$('attach').replaceChildren(icon('plus')); $('composer').querySelector('[type=submit]').replaceChildren(icon('send'));
$('new').replaceChildren(icon('plus'),document.createTextNode('Yeni çalışma'));
function refreshComposer(){const send=$('composer').querySelector('[type=submit]');send.disabled=!$('message').value.trim()||Boolean(voice?.busy)||reading;send.setAttribute('aria-label',tr('Gönder'));send.title=tr('Gönder');}
$('message').addEventListener('input',()=>{const box=$('message');box.style.height='auto';box.style.height=Math.min(176,box.scrollHeight)+'px';refreshComposer();});
for(const area of document.querySelectorAll('.messages,.details,.page')){
  let timer;area.addEventListener('scroll',()=>{area.classList.add('is-scrolling');clearTimeout(timer);timer=setTimeout(()=>area.classList.remove('is-scrolling'),550);},{passive:true});
}
function link(text, url) {
  const el=node('a',text);
  if (/^https:\/\//.test(url || '')) {el.href=url;el.target='_blank';el.rel='noopener noreferrer';}
  return el;
}
function update() { save(); render(); }
function add(role,text) { const copyKey=role==='manager'?(dictionary[text]?text:Object.keys(dictionary).find(key=>dictionary[key].en===text)):undefined;state.messages.push({role,text,...(copyKey?{copyKey}:{} )}); }
function title() { return state.title || tr('Yeni kitap'); }
function activate(view) {
  if(view!=='work')voice?.cancel();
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
  if(!state.livePlan?.iris&&!state.teamCustomized)state.selected=choose(state.decisions.genre?.value,prefs.styles,state.brief,stats);
  if (catalog.length&&!state.livePlan?.nadia) state.refs=shortlist(catalog.filter(item=>item.reviewed!==false),state.decisions.genre?.value,3,state.brief).map(item=>({
    id:item.id, title:item.title, source:item.source, observation:item.observation, transfer:item.transfer,
  }));
  if(!state.teamCustomized)state.recommended=state.selected.slice();
  state.stage=state.conflicts?.length?'conflict':liveMode()&&!state.livePlan?.iris?'planning':'approval';
}
function refreshBrief(){
  revision++;
  productionApproval='';
  setPaused(false);
  state.livePlan=null;delete state.strategyTask;state.liveChecked=false;state.remoteQuestion=null;state.remoteAnswer=null;
  delete state.planningStats;
}
const decisionValues=()=>Object.fromEntries(Object.entries(state.decisions).map(([name,value])=>[name,value.value]));
const intakeSuggestions=q=>{
  return q.key==='secondaryGenre'?q.options.filter(option=>plain(option)!==plain(state.decisions.genre?.value)):q.options;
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
  state.customAnswer=null;
  state.decisions[q.key]={value,source:assumed?'assumed':'author'};
  state.skipped=(state.skipped||[]).filter(key=>key!==q.key);
  if(q.key==='title')state.title=value;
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
function delegateAll(message=tr('Tüm süreci ekibe bırakıyorum.')){
  delegateIntake(state,catalog,prefs.language);state.customAnswer=null;
  add('user',message);
  add('manager',tr('Yaratıcı kararları biz üstleniyoruz. Yazar adı ve yayın tarihi gibi sana ait bilgileri uydurmayacağız; onları yanıtlayabilir ya da atlayabilirsin. Tüm kararları sağdaki panelden değiştirebilirsin.'));
  ask();update();void advanceLive();
}
function chatQuestion(text,values,onAnswer,onSkip,onDelegate,questionKey){
  const card=node('section','','composer-question');
  const header=node('div','','question-heading');
  header.append(node('span',tr('Mara soruyor'),'question-label'),node('h3',text));
  card.append(header);
  if(values.length){
    const options=node('div','','composer-choices');
    for(const value of values)options.append(button(tr(value),()=>onAnswer(value),'question-choice'));
    card.append(options);
  }
  const other=button(tr('Diğer…'),()=>{state.customAnswer=questionKey||'remote';$('message').placeholder=tr('Kendi yanıtını yaz…');$('message').focus();other.setAttribute('aria-pressed','true');},'question-other');
  card.append(other);
  const footer=node('div','','question-tools');
  footer.append(node('small',tr('Yanıtını aşağıya da yazabilirsin.')));
  if(onDelegate)footer.append(button(tr('Ekibin önerisiyle ilerle'),onDelegate));
  footer.append(button(tr('Şimdilik geç'),onSkip));
  if(questionKey&&!state.delegated)footer.append(button(tr('Tüm süreci ekibe bırak'),()=>delegateAll()));card.append(footer);
  return card;
}
function selectedShelf(){return (state.authorShelfIds||[]).map(id=>catalog.find(r=>r.id===id)).filter(Boolean);}
function changeShelf(id){
  if(working||runningAgent||reading)return false;
  state.authorShelfIds ||= [];
  if(state.authorShelfIds.includes(id))state.authorShelfIds=state.authorShelfIds.filter(value=>value!==id);
  else{
    if(state.authorShelfIds.length===3){toast(tr('En fazla üç kitap seçebilirsin.'));return false;}
    state.authorShelfIds.push(id);
  }
  const titles=selectedShelf().map(r=>r.title).join(' / ');
  if(state.decisions.readalikes)state.decisions.readalikes={value:titles||tr('Seçki yapılmadı'),source:'author'};
  refreshBrief();
  if(!['new','questions'].includes(state.stage)){results=[];delete state.roundId;prepare();}
  save();return true;
}
function shelfPicker(onDone){
  const wrap=node('div','','shelf-picker');
  let shelfLimit=36;
  const intro=node('div','','shelf-heading'),count=node('span','','shelf-count');count.setAttribute('role','status');
  intro.append(node('strong',tr('Aynı rafta')),count);wrap.append(intro,
    node('p',tr('Uyumlu durmasını istediğin komşu kitaplar. Ekip bu kapakları örnek almaz.'),'muted'));
  const selected=node('div','','shelf-selected');wrap.append(selected);
  const tools=node('div','','shelf-tools'),search=node('input'),medium=node('select');
  search.type='search';search.placeholder=tr('Kitap, yazar veya tasarımcı ara');search.setAttribute('aria-label',search.placeholder);search.value=shelfSearch;
  options(medium,[['',tr('Tüm teknikler')],['photo',tr('Fotoğraf')],['illustration',tr('İllüstrasyon')],['collage',tr('Kolaj')],['type',tr('Tipografi')],['graphic',tr('Grafik')]],shelfMedium);
  medium.setAttribute('aria-label',tr('Kapak tekniği'));tools.append(search,medium);wrap.append(tools);
  const label=node('small',tr(''),'muted'),grid=node('div','','shelf-grid shelf-rail');grid.setAttribute('aria-label',tr('Önerilen kitaplar'));grid.tabIndex=0;wrap.append(label,grid);
  const more=button(tr('Daha fazla kitap göster'),()=>{shelfLimit+=36;draw();});
  const browse=button(tr('Tüm kütüphanede ara'),()=>{activate('benchmark');$('search').value=shelfSearch;renderCatalog();});
  const web=button(tr('Web’de ara'),()=>openWebSearch(shelfSearch));wrap.append(more,browse,web);
  const done=onDone?button(tr('Seçkiyle devam et'),()=>onDone(selectedShelf()),'primary'):null;
  function draw(){
    count.textContent=(state.authorShelfIds||[]).length+' / 3';
    selected.replaceChildren(...selectedShelf().map(r=>{
      const b=button(r.title+' ×',()=>{changeShelf(r.id);draw();renderShelfSummary();renderCatalog();renderPanel();});b.setAttribute('aria-label',tr('Seçkiden çıkar: ')+r.title);return b;
    }));
    const eligible=catalog.filter(r=>r.genre!=='series-design'&&(!shelfMedium||r.medium===shelfMedium||r.media?.includes(shelfMedium))&&plain([r.title,r.author,r.designer,...(r.tags||[])].join(' ')).includes(plain(shelfSearch)));
    const recommended=shortlist(eligible,state.decisions.genre?.value,18,state.brief);
    const rows=[...new Map([...recommended,...eligible].map(r=>[r.id,r])).values()].slice(0,shelfLimit);
    label.textContent=shelfSearch||shelfMedium?tr('{count} eşleşme',{count:eligible.length}):tr('Kitabının rafına yakın öneriler · Arşivde de arayabilirsin');
    grid.replaceChildren(...rows.map(r=>{
      const chosen=state.authorShelfIds?.includes(r.id),b=button('',()=>{if(changeShelf(r.id)){draw();renderShelfSummary();renderCatalog();renderPanel();}},'shelf-book');
      b.setAttribute('aria-pressed',String(Boolean(chosen)));b.setAttribute('aria-label',r.title+(chosen?tr(' · Seçili'):''));b.disabled=!chosen&&state.authorShelfIds?.length===3;
      const img=node('img');img.src=r.image;img.alt='';img.loading='lazy';img.referrerPolicy='no-referrer';
      b.append(img,node('span',r.title),node('small',r.author||''));return b;
    }));
    if(!rows.length)grid.append(node('p',tr('Eşleşme bulunamadı. Aramayı veya filtreyi değiştir.')));
    more.hidden=rows.length>=eligible.length;
    if(done)done.disabled=!selectedShelf().length;
  }
  search.oninput=()=>{shelfSearch=search.value;shelfLimit=36;draw();};medium.onchange=()=>{shelfMedium=medium.value;shelfLimit=36;draw();};
  if(done)wrap.append(done);draw();return wrap;
}
function openWebSearch(initial=''){
  const dialog=node('dialog'),frame=node('div','','modal-frame'),body=node('div','','modal-body');
  const form=node('form',tr(''),'web-search-form'),input=node('input'),submit=node('button',tr('Ara'),'primary');
  input.type='search';input.required=true;input.minLength=2;input.maxLength=200;input.value=initial;
  input.placeholder=tr('Kitap adı veya yazar');input.setAttribute('aria-label',input.placeholder);
  form.append(input,submit);const status=node('p',tr(''),'muted'),rows=node('div','','web-results');status.setAttribute('role','status');
  body.append(node('p',tr('Open Library’de kitap ara. Seçtiğin kitabı Nadia inceleyip kütüphaneye ekler.')),form,status,rows);
  frame.append(modalHeader(dialog,node('h2',tr('Web’de kitap ara'))),body);dialog.append(frame);document.body.append(dialog);
  let searchRevision=0;dialog.addEventListener('close',()=>{searchRevision++;dialog.remove();},{once:true});
  form.onsubmit=async event=>{
    event.preventDefault();if(input.value.trim().length<2)return;
    const attempt=++searchRevision;submit.disabled=true;rows.replaceChildren();status.textContent=tr('Kitaplar aranıyor…');
    try{
      const response=await fetch('/api/library/search?'+new URLSearchParams({q:input.value.trim(),language:prefs.language}));const data=await response.json();if(!response.ok)throw new Error(tr(data.error));if(attempt!==searchRevision)return;
      status.textContent=data.books.length?tr('Kaynak: Open Library. Eklenen kayıtlar yerelde saklanır; GitHub’a kendiliğinden gönderilmez.'):tr('Kitap bulunamadı. Başlığı özgün dilinde veya yazar adıyla aramayı deneyebilirsin.');
      for(const book of data.books){
        const card=node('article',tr(''),'web-book');if(book.image){const img=node('img');img.src=book.image;img.alt=book.title;img.loading='lazy';img.referrerPolicy='no-referrer';card.append(img);}
        card.append(node('h3',book.title),node('small',[book.author,book.year].filter(Boolean).join(' · ')),link('Open Library',book.source));
        const add=button(book.added?tr('Kütüphanede'):tr('Analiz et ve kütüphaneye ekle'),async()=>{
          add.disabled=true;status.textContent=tr('Nadia kitabı inceliyor…');
          try{
            const result=await post('/api/library/add',{id:book.id,settings:modelSettings('nadia'),language:prefs.language});
            if(!catalog.some(row=>row.id===result.book.id))catalog.push(result.book);
            add.textContent=tr('Kütüphaneye eklendi');
            status.textContent=result.book.provenance?.visual?tr('Nadia’nın kapak analizi ve kaynak bilgisi kaydedildi. Raf seçkinden bu kitabı seçebilirsin.'):tr('Kitap bilgisi kaydedildi; kapak görseli alınamadığı için görsel analiz bekliyor.');
            renderCatalog();renderChat();renderPanel();
          }catch(error){status.textContent=tr(error.message);add.disabled=false;}
        });add.disabled=book.added;card.append(add);rows.append(card);
      }
    }catch(error){if(attempt===searchRevision)status.textContent=tr(error.message);}
    finally{if(attempt===searchRevision)submit.disabled=false;}
  };
  dialog.showModal();input.focus();
  if(initial.trim().length>=2)form.requestSubmit();
}
function renderShelfSummary(){
  const wrap=$('shelf-summary');
  if(!wrap)return;
  const heading=node('div','','shelf-heading');heading.append(node('h3',tr('Yazarın raf seçkisi')),node('span',(state.authorShelfIds||[]).length+' / 3','shelf-count'));
  const books=node('div','','shelf-summary-books');
  for(const r of selectedShelf()){
    const b=button('',()=>openCover(r));const img=node('img');img.src=r.image;img.alt=r.title;img.loading='lazy';img.referrerPolicy='no-referrer';b.append(img);books.append(b);
  }
  const edit=button(tr('Seçkiyi düzenle'),openShelfDialog);edit.disabled=working||Boolean(runningAgent)||reading;
  wrap.replaceChildren(heading,books,edit);
}
function openShelfDialog(){
  if(working||runningAgent||reading)return;
  const dialog=$('cover-detail'),frame=node('div','','modal-frame'),body=node('div','','modal-body');
  body.append(shelfPicker(()=>{dialog.close();ask();update();void advanceLive();}));
  frame.append(modalHeader(dialog,node('h2',tr('Yazarın raf seçkisi'))),body);dialog.replaceChildren(frame);dialog.showModal();
}
function changeTeam(ids){
  if(working||reading||runningAgent)return;
  revision++;productionApproval='';state.selected=[...new Set(ids)];state.teamCustomized=true;
  state.teamPlanPending=Boolean(liveMode()&&state.livePlan?.iris);state.analysis=null;
  results=[];delete state.roundId;update();
}
function productionSettings(){
  const draft=productionFor(state,prefs),images=imageChoices();
  return images.length?{...draft,...compatibleImages(draft,connections(),images)}:draft;
}
function productionControls(){
  const card=node('section','','production-summary'),settings=productionSettings(),models=imagePlan(settings);
  card.append(node('strong',tr('Tasarım planın hazır')),node('p',state.selected.map(id=>people[id]?.[1]).join(' · ')||tr('Henüz tasarımcı seçilmedi.')),
    node('small',tr('{designers} tasarımcı · {models} görsel model · {count} kapak',{designers:state.selected.length,models:models.length,count:state.selected.length*models.length})));
  const actions=node('div','','summary-actions');actions.append(button(tr('Ekibi değiştir'),()=>openProductionPanel('team')),button(tr('Modelleri değiştir'),()=>openProductionPanel('models')),button(tr('Planı incele'),()=>openProductionPanel('review'),'primary'));card.append(actions);return card;
}
function openProductionPanel(mode){
  const dialog=node('dialog'),frame=node('div','','modal-frame production-panel'),body=node('div','','modal-body'),footer=node('footer','','modal-footer');
  const headings={team:tr('Tasarım ekibi'),models:tr('Görsel modeller'),review:tr('Üretim planı')};
  frame.append(modalHeader(dialog,node('h2',headings[mode])),body,footer);dialog.append(frame);document.body.append(dialog);dialog.addEventListener('close',()=>dialog.remove(),{once:true});
  const done=button(tr('Tamam'),()=>dialog.close(),'primary');
  function draw(){
    body.replaceChildren();footer.replaceChildren();
    const settings=productionSettings(),images=imageChoices(),models=imagePlan(settings);
    if(mode==='team'){
      body.append(node('p',tr('Her tasarımcı kitabını kendi yöntemiyle, bağımsız olarak ele alır.'),'setting-description'));
      const shortcuts=node('div','','team-shortcuts');const recommended=state.recommended?.length?state.recommended:choose(state.decisions.genre?.value,prefs.styles,state.brief,stats);
      shortcuts.append(button(tr('Önerilen üçlü'),()=>{changeTeam(recommended);draw();}),button(tr('Tüm tasarımcılar'),()=>{changeTeam(designers().map(([id])=>id));draw();}));body.append(shortcuts);
      const list=node('div','','team-selection-list');
      for(const [id,name,role,,color] of designers()){
        const selected=state.selected.includes(id),pick=button('',()=>{changeTeam(selected?state.selected.filter(value=>value!==id):[...state.selected,id]);draw();},'team-selection');pick.setAttribute('aria-pressed',String(selected));
        const avatar=node('span',name[0],'person-avatar');avatar.style.setProperty('--person',color);const text=node('span');text.append(node('strong',name),node('small',tr(role)));pick.append(avatar,text,node('span',selected?'✓':'＋','selection-mark'));list.append(pick);
      }
      body.append(list,button(tr('Persona oluştur'),()=>{openDesigner();$('designer-dialog').addEventListener('close',draw,{once:true});},'quiet-button'));done.disabled=!state.selected.length;footer.append(node('small',tr('{count} tasarımcı',{count:state.selected.length})),done);
    }else if(mode==='models'){
      body.append(node('p',tr('Seçtiğin görsel modeller her tasarımcı için ayrı bir kapak üretir.'),'setting-description'));
      if(!images.length){body.append(node('p',tr('Önce bir görsel sağlayıcı bağla.')),button(tr('Bağlantı ekle'),()=>{dialog.close();activate('settings');selectSetting('connections');openConnection();},'primary'));footer.append(done);return;}
      const first=node('select');first.setAttribute('aria-label',tr('Görsel model'));options(first,images,models[0]);
      const firstLabel=node('label',tr('Görsel model'));firstLabel.append(first);body.append(firstLabel);
      const dual=node('input');dual.type='checkbox';dual.checked=Boolean(settings.dual);dual.disabled=images.length<2;const dualLabel=node('label',tr('İkinci bir modelle de üret'),'switch-row');dualLabel.append(dual);body.append(dualLabel);
      const second=node('select');second.setAttribute('aria-label',tr('İkinci görsel model'));options(second,images.filter(([id])=>id!==models[0]),models[1]||settings.secondImageModel);const secondLabel=node('label',tr('İkinci görsel model'));secondLabel.append(second);secondLabel.hidden=!dual.checked;body.append(secondLabel);
      const change=()=>{state.production={...settings,imageModel:first.value,secondImageModel:second.value,dual:dual.checked};productionApproval='';update();draw();};first.onchange=change;dual.onchange=change;second.onchange=change;footer.append(done);
    }else{
      const summary=node('dl','','review-decisions');
      for(const [label,value] of [[tr('Kitap adı'),title()],[tr('Yazar adı'),state.decisions.author?.value],[tr('Tür'),tr(state.decisions.genre?.value)],[tr('Tasarım ekibi'),state.selected.map(id=>people[id]?.[1]).join(', ')],[tr('Görsel modeller'),models.map(id=>imageModels.find(row=>row[0]===id)?.[1]||id).join(' + ')]]){if(value)summary.append(node('dt',label),node('dd',value));}
      body.append(summary,node('p',tr('{count} kapak görseli üretilecek. Sağlayıcı her görseli ayrıca ücretlendirir.',{count:state.selected.length*models.length}),'production-total'));
      if(!images.length)body.append(node('p',tr('Önce bir görsel sağlayıcı bağla.'),'muted'));
      const approve=button(liveMode()&&state.teamPlanPending?tr('Planı tamamla'):tr('Onayla ve üret'),async()=>{
        if(liveMode()&&state.teamPlanPending){approve.disabled=true;await planSelectedTeam();if(!state.teamPlanPending)draw();else approve.disabled=false;return;}
        dialog.close();void generate(true);
      },'primary');approve.disabled=!state.selected.length||!images.length;footer.append(button(tr('Vazgeç'),()=>dialog.close()),approve);
    }
  }
  draw();dialog.showModal();
}
async function planSelectedTeam(){
  const attempt=revision;runningAgent='iris';render();
  try{
    const delivery=await post('/api/workspace/agent',{id:'iris',brief:state.brief,decisions:decisionValues(),authorSelectedDesigners:state.selected,
      authorShelfIds:state.authorShelfIds||[],previous:{nadia:{brief:state.livePlan?.nadia?.brief}},settings:modelSettings('iris'),language:prefs.language,custom:custom(),
      ...styleContractPayload()});
    if(attempt!==revision)return;
    state.livePlan={...state.livePlan,iris:delivery};state.teamPlanPending=false;recordStat('iris',delivery);
  }catch(error){if(attempt===revision)add('manager',error.message);}
  finally{runningAgent='';update();}
}
function styleContractPayload(){return {styleNote:prefs.styleNote||'',styleLocked:Boolean(prefs.styleLocked),preferences:styleContract(prefs).tags};}
function renderChat() {
  $('project').textContent=$('chat-title').textContent=title();
  const items=[];
  const dock=$('question-dock');dock.replaceChildren();dock.hidden=true;
  const dockQuestion=card=>{dock.hidden=false;dock.append(card);};
  const message = (kind,text) => {
    const box=node('div','','message '+kind);
    if(kind==='manager') box.append(node('strong',people.mara[1]));
    box.append(node('div',text));
    return box;
  };
  for(const m of state.messages){const text=m.role==='manager'?tr(m.copyKey||(dictionary[m.text]?m.text:Object.keys(dictionary).find(key=>dictionary[key].en===m.text))||m.text):m.text;const box=message(m.role,text);box.append(actions(m,{text:m.text}));items.push(box);}
  if(!state.messages.length){const welcome=node('div','','welcome');welcome.append(node('h2',tr('Kitabınla başlayalım.')),node('p',tr('Metnini bırak ya da aklındaki kitabı anlat.')));welcome.append(button(tr('API bağlantısı kurmayı öğren'),openAPIGuide,'quiet-button'));items.push(welcome);}
  const q=nextQuestion(state);
  if(reading||runningAgent==='mara'&&!paused){
    const progress=message('manager',readingPhase||tr('Metni yorumluyor, brief için bilgileri çıkarıyorum. Bu sırada not ekleyebilirsin.'));
    progress.classList.add('reading-message');progress.setAttribute('role','status');items.push(progress);
  }
  if(q&&state.stage==='questions'&&!reading&&runningAgent!=='mara'&&!state.remoteQuestion){
    const skip=()=>{
      add('manager',tr(q.ask));add('user',tr('Şimdilik geç'));
      state.customAnswer=null;(state.skipped||=[]).push(q.key);
      // Production requires these three creative decisions; skipped ones remain visible as team proposals.
      if(['audience','genre','tone'].includes(q.key))state.decisions[q.key]={value:q.fallback,source:'assumed'};
      ask();update();void advanceLive();
    };
    const delegate=()=>{
      if(q.personal){
        state.authorOnly=q.key;add('manager',tr('Bu bilgiyi bizim uydurmamız doğru olmaz. Yanıtını yazabilir ya da “Şimdilik geç” diyebilirsin.'));update();return;
      }
      if(q.key==='readalikes'){
        const rows=shortlist(catalog,state.decisions.genre?.value,3,state.brief);state.authorShelfIds=rows.map(r=>r.id);
        answer(q,rows.map(r=>r.title).join(' / ')||tr('Seçki yapılmadı'),true);
      }else{const draft={...state,decisions:{...state.decisions}};delegateIntake(draft,catalog,prefs.language);answer(q,draft.decisions[q.key]?.value||q.fallback,true);}
    };
    if(q.key==='readalikes'){
      const shelfCard=node('section','','chat-shelf-card');shelfCard.append(node('h3',tr(q.ask)),shelfPicker(rows=>{add('user',rows.map(r=>r.title).join(' / '));answer(q,rows.map(r=>r.title).join(' / '));}));
      // Keep the book rail in the conversation, with its own horizontal scroll.
      items.push(shelfCard);
      dockQuestion(chatQuestion(tr('Seçkini yukarıdan oluşturabilir ya da bu kararı bize bırakabilirsin.'),[],()=>{},skip,delegate,q.key));
    }else dockQuestion(chatQuestion(tr(q.ask),intakeSuggestions(q),value=>{
      add('manager',tr(q.ask));add('user',tr(value));answer(q,value);
    },skip,delegate,q.key));
    if(state.authorOnly===q.key)dock.append(node('p',tr('Bu bilgi sana ait. Yanıtlayabilir ya da atlayabilirsin.'),'muted'));
  }

  if(state.remoteQuestion){
    const remote=state.remoteQuestion;
    dockQuestion(chatQuestion(remote.question,remote.options,answerRemote,()=>answerRemote('')));
  }
  if(state.stage==='planning'&&!state.remoteQuestion&&!reading&&runningAgent!=='mara'){
    const card=message('manager',runningAgent?tr('Ekip brief üzerinde çalışıyor.'):tr('Canlı planı hazırlamak için ajanları çalıştır.'));
    if(runningAgent)card.classList.add('working-message');
    else card.append(button(tr('Planı hazırla'),advanceLive));
    items.push(card);
  }
  if(state.stage==='conflict'){
    const conflict=state.conflicts[0];
    const card=message('manager',tr('Metinde “{text}” ifadesi var; sen “{choice}” seçtin. Hangisini esas alalım?',{text:tr(conflict.value),choice:tr(conflict.current)}));
    const options=node('div','','controls');
    for(const value of [conflict.value,conflict.current]) options.append(button(value,()=>{
      state.resolvedConflicts ||= {};
      state.resolvedConflicts[conflict.field]=JSON.stringify([conflict.value,value]);
      state.decisions[conflict.field]={value,source:'author'};
      add('user',value);reconcile();ask();update();void advanceLive();
    }));
    card.append(options);items.push(card);
  }
  if(state.stage==='approval'&&!runningAgent) {
    const d=state.decisions;
    const card=message('manager',tr('Plan hazır. Okur: {audience}. Tür: {genre}. Duygu: {tone}. Şimdi tasarımcıları ve görsel modelleri seçebilirsin.',{audience:tr(d.audience.value),genre:tr(d.genre.value),tone:tr(d.tone.value)}));
    if(state.livePlan?.iris?.summary){card.append(node('p',state.livePlan.iris.summary));items.push(card);}
    items.push(productionControls());
  }
  if(state.stage==='approval'&&runningAgent==='iris')items.push(message('manager',tr('Iris seçtiğin ekibe bağımsız görevler hazırlıyor.')));
  if(state.productionNotes?.length){
    const note=message('manager',tr('Notları aldım. Yeni brief’e ekleyebilirsin.'));
    if(!working)note.append(button(tr('Notları yeni brief’e ekle'),()=>{
      state.brief=[state.brief,...state.productionNotes].join('\n').slice(0,24000);
      delete state.productionNotes;refreshBrief();reconcile();invalidate();ask();update();void advanceLive();
    }));
    items.push(note);
  }
  if(working){
    const progress=message('manager',paused?tr('Üretim duraklatıldı.'):tr('Onay alındı. Ekip çalışıyor.'));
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
    caption.append(node('span',people[current.id][1]+(current.model&&new Set(successful.map(r=>r.model)).size>1?' · '+current.model:'')),actions(current,{image:img.src,filename:current.id+'-mockup.'+(current.mime==='image/jpeg'?'jpg':'png')}));
    figure.append(img,caption);
    const thumbnails=node('div','','thumbnails');
    successful.forEach((result,i)=>{
      const control=button('',()=>{
        const top=$('messages').scrollTop;resultIndex=i;renderChat();$('messages').scrollTop=top;
        $('messages').querySelectorAll('.thumbnails button')[i]?.focus({preventScroll:true});
      });
      control.title=people[result.id][1]+(result.model&&new Set(successful.map(r=>r.model)).size>1?' · '+result.model:'');control.setAttribute('aria-label',control.title);
      control.setAttribute('aria-pressed',String(result===current));
      const img=node('img');img.alt='';img.src='data:'+(result.mime||'image/png')+';base64,'+result.image;control.append(img);thumbnails.append(control);
    });
    gallery.append(figure,thumbnails);items.push(gallery);
    if(!working){
      if(new Set(successful.map(item=>item.id)).size>1){
        const oneEach=[...new Map([...successful].reverse().map(item=>[item.id,item])).values()].reverse();
        items.push(button(tr('Mockup’ları yan yana indir'),()=>{
          void downloadComparison(oneEach).catch(()=>toast(tr('Karşılaştırma görseli hazırlanamadı.')));
        }));
      }
      const feedback=node('details','','feedback-disclosure');feedback.append(node('summary',tr('Bu kapağı değerlendir')),feedbackCard(current));items.push(feedback);
    }
  }
  const failures=results.filter(result=>result.error),failureDetails=node('details','','failure-disclosure');
  if(failures.length)failureDetails.append(node('summary',tr('{count} model çıktısı tamamlanamadı',{count:failures.length})));
  for(const r of failures){
    const error=node('div','','variant-error');error.append(node('p',people[r.id][1]+(r.model?' · '+r.model:'')+' · '+r.error,'muted'));
    if(r.retryable&&productionApproval&&!working)error.append(button(tr('Yalnızca bu modeli yeniden dene'),()=>retryVariant(r)));
    failureDetails.append(error);
  }
  if(failures.length)items.push(failureDetails);
  $('messages').replaceChildren(...items);
  $('messages').scrollTop=$('messages').scrollHeight;
}

function renderPanel() {
  state.authorShelfIds ||= state.pinned||[];
  delete state.pinned;
  let shelf=$('author-shelf-panel');
  if(!shelf){shelf=node('section');shelf.id='author-shelf-panel';$('decisions').after(shelf);}
  const shelfLabel=node('h3',tr('Raf seçkisi')+' · '+(state.authorShelfIds||[]).length+' / 3');
  shelf.replaceChildren(shelfLabel,...selectedShelf().map(r=>node('small',r.title)),button(tr('Seçkiyi düzenle'),openShelfDialog));
  $('attachments').replaceChildren(node('h3',tr('Görsel ekler ve dosyalar')));
  if(!state.attachments.length) $('attachments').append(node('small',tr('Henüz dosya eklenmedi.')));
  for(const file of state.attachments) {
    const block=node('div');
    block.append(node('small',file.name));
    if(file.image){
      const img=attachments.get(file.id)||(file.asset?'/api/archive/asset/'+encodeURIComponent(file.asset):null);
      if(img){const el=node('img');el.src=img;el.alt=file.name;el.width=42;block.append(el);}
      const select=node('select');
      select.setAttribute('aria-label',file.name);
      for(const type of ['Karakter referansı','Yazar · arka kapak','Ön kapak','Diğer']) select.add(new Option(tr(type),type));
      select.value=file.role;
      select.onchange=()=>{file.role=select.value;save();};
      block.append(select);
    }
    $('attachments').append(block);
  }
  $('decisions').replaceChildren(node('h3',tr('Hızlı kararlar')));
  const secondary=node('details','','secondary-decisions');secondary.append(node('summary',tr('Diğer kararlar')));
  for(const q of intakeFields){
    const decision=state.decisions[q.key],target=['title','author','audience','genre','tone'].includes(q.key)?$('decisions'):secondary;
    if(!decision){if(state.skipped?.includes(q.key))target.append(button(tr(q.label)+' · '+tr('Atlandı'),()=>editDecision(q),'decision-row skipped-decision'));continue;}
    const source=decision.source==='assumed'?['team',tr('Ekip varsayımı')]:
      decision.source==='text'?['benchmark',tr('Kitap metninden')]:['person',tr('Yazar kararı')];
    const row=button('',()=>editDecision(q,decision),'decision-row');
    const marker=node('span','','decision-source');marker.title=source[1];marker.append(icon(source[0]));
    row.setAttribute('aria-label',[tr(q.label),tr(decision.value),source[1],tr('Düzenle')].join(' · '));
    row.append(node('span',tr(q.label),'decision-label'),node('span',tr(decision.value),'decision-value'),marker);
    target.append(row);
  }
  if(secondary.children.length>1)$('decisions').append(secondary);
  $('decisions').append(button(tr('Baskı ayrıntıları'),()=>editDecision('print'),'print-details-link'));
  const opened=new Set([...$('agents').querySelectorAll('details[open][data-agent]')].map(row=>row.dataset.agent));
  const openRefs=new Set([...$('agents').querySelectorAll('details[open][data-reference]')].map(row=>row.dataset.reference));
  const heading=node('div','','agent-heading');
  heading.append(node('h3',tr('Ekip ve teslimler')));
  if(working||runningAgent||paused){
    const toggle=iconButton(paused?'play':'pause',paused?tr('Akışı sürdür'):tr('Akışı duraklat'),()=>{setPaused(!paused);renderChat();});
    toggle.classList.add(paused?'workflow-play':'workflow-pause');heading.append(toggle);
  }
  $('agents').replaceChildren(heading);
  const note=paused?tr('Duraklatıldı. Gönderilmiş istekler sağlayıcıda tamamlanabilir.'):workflowNotice;
  if(note){const status=node('p',note,'workflow-notice');status.setAttribute('role','status');$('agents').append(status);}
  if(state.brief){
    const checklist=node('details','','intake-checklist');
    checklist.open=reading||runningAgent==='mara'||opened.has('intake');checklist.dataset.agent='intake';
    checklist.append(node('summary',tr('Brief kontrol listesi')));
    for(const q of intakeFields){
      const value=state.decisions[q.key];
      const done=Boolean(value)||state.skipped?.includes(q.key);
      const marker=value?.source==='assumed'?'≈ ':done?'✓ ':'· ';
      const item=node('p',marker+tr(q.label)+(value?' · '+tr(value.value):state.skipped?.includes(q.key)?tr(' · Atlandı'):''),done?'intake-done':'');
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
    const active=!paused&&(runningAgent===id||pendingDesigners.has(id)||id==='mara'&&reading);
    const handed=Boolean(delivery||result?.image);
    const actions={mara:tr('Metni inceliyor'),nadia:tr('Kaynakları inceliyor'),iris:tr('Brief hazırlıyor'),analyst:tr('Kapakları değerlendiriyor')};
    let status=skipped?'—':active?(actions[id]||tr('Kapak üretiyor')):
      result?.error?tr('Üretim hatası'):handed?tr('Teslim etti'):
      id==='mara'&&state.stage==='questions'?tr('Yanıtını bekliyor'):
      ready&&!liveMode()&&['nadia','iris'].includes(id)?tr('Kural tabanlı plan'):
      chosen.includes(id)&&ready?tr('Onay bekliyor'):'';
    if(results.some(r=>r.id===id&&r.image)&&results.some(r=>r.id===id&&r.error))status=tr('Bir model eksik');
    if(paused&&(runningAgent===id||pendingDesigners.has(id)))status=tr('Duraklatıldı');
    const row=node('details'),sum=node('summary');row.dataset.agent=id;row.open=opened.has(id);
    row.className=active?'active':skipped?'unassigned':handed?'delivered':'';
    const marker=node('span','','agent-icon');marker.style.setProperty('--agent',color);marker.append(icon(agentIcons[id]||'brush'));
    sum.append(marker,node('span',id==='analyst'?tr(name):name,'agent-name'),node('span',status,'agent-status'));
    row.append(sum,node('p',tr(role),'agent-role'));
    const settings=modelSettings(id);
    const model=textModels.find(entry=>entry[0]===settings?.model)||textModels[0];
    const effort=settings?.effort;
    const effortLabel={low:tr('Düşük'),medium:tr('Orta'),high:tr('Yüksek')}[effort]||tr('Varsayılan');
    row.append(node('p',model[1]+' · '+effortLabel,'agent-role'));
    const received=id==='nadia'?state.livePlan?.mara:id==='iris'?state.livePlan?.nadia:null;
    const assignment=designer?assignmentFor(id,custom().find(person=>person.id===id)):null;
    if(designer&&assignment){const task=node('details','','agent-handoff');task.append(node('summary',tr('Bağımsız görev')),node('p',[assignment.approach,assignment.question,assignment.avoid,assignment.rationale].join('\n')));row.append(task);}
    if((received?.handoff||id==='nadia'&&state.strategyTask)&&(delivery||active||handed||chosen.includes(id))){
      const incoming=node('details','','agent-handoff');
      incoming.append(node('summary',tr('Aldığı brief')),node('p',id==='nadia'&&state.strategyTask?state.strategyTask:JSON.stringify(received.brief||{},null,2)));
      row.append(incoming);
    }
    if(delivery?.promptVersion)row.append(node('small',delivery.promptVersion,'muted'));
    for(const note of delivery?.research||[])row.append(node('p',[note.id,note.reason,note.principle,note.application].join(' · '),'agent-research'));
    if(delivery?.summary)row.append(node('p',delivery.summary,'agent-delivery'));
    if(delivery?.handoff){const handoff=node('details','','agent-handoff');handoff.append(node('summary',tr('Teslim notu')),node('p',delivery.handoff));row.append(handoff);}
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
  const heading=node('h2',tr('Proje kararları'));heading.id='decision-title';
  const header=modalHeader(dialog,heading);
  const form=node('form',tr(''),'modal-frame'),content=node('div','','modal-body decision-content');
  const footer=node('footer',tr(''),'modal-footer decision-footer');
  const warning=node('p',tr(''),'decision-warning');warning.setAttribute('role','status');
  const saveButton=node('button',tr('Değişiklikleri kaydet'),'primary');
  const changed=()=>questions.some(q=>draft[q.key]!==original[q.key]);
  const affects=()=>!['new','questions'].includes(state.stage);
  function refresh(){
    saveButton.disabled=loadingAssets>0||(!changed()&&!printChanged);
    warning.textContent=changed()&&affects()?tr('Kaydedince mevcut akış durur ve yeni plan yeniden onayına sunulur.'):'';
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
    const other=tr('Kendi yanıtımı yaz');
    const input=node('input');
    input.maxLength=500;
    const customField=field(tr('Kendi yanıtın'),input);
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
    printSection.append(node('h3',tr('Baskı ayrıntıları')),node('p',tr('İsteğe bağlı. Arka kapak, sırt ve ön kapak için ölçülü bir baskı provası hazırla.'),'muted'));
    for(const [id,label] of [['copy',tr('Arka kapak yazısı')],['quotes',tr('Diğer yazarlardan alıntılar ve isimleri')]]){
      const input=node('textarea');input.rows=3;input.maxLength=1400;input.value=print[id]||'';
      input.oninput=()=>{print[id]=input.value;printChanged=true;refresh();};
      printSection.append(field(label,input));
    }
    for(const [id,label] of [['back',tr('Arka kapak görseli')],['logo',tr('Yayınevi logosu')],['front',tr('Düz ön kapak dosyası')]]){
      const input=node('input');input.type='file';input.accept='image/png,image/jpeg,image/webp';
      const name=node('small',print[id]?.name||'','muted');name.setAttribute('role','status');
      const remove=button(tr('Kaldır'),()=>{delete print[id];printChanged=true;drawPrint();});
      remove.hidden=!print[id];
      input.onchange=async()=>{
        const file=input.files[0];if(!file)return;
        if(!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size>750000){
          name.textContent=tr('PNG, JPEG veya WebP seç. En fazla 750 KB.');return;
        }
        loadingAssets++;refresh();
        try{
          const data=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=reject;reader.readAsDataURL(file);});
          print[id]={name:file.name,data};printChanged=true;
          name.textContent=file.name;remove.hidden=false;
        }catch{ name.textContent=tr('Dosya okunamadı.'); }
        finally{loadingAssets--;refresh();}
      };
      printSection.append(field(label,input),name,remove);
    }
    const sizes=node('div','','print-sizes');
    for(const [id,label,min,max] of [['width',tr('En (mm)'),40,500],['height',tr('Boy (mm)'),40,500],['spine',tr('Sırt (mm)'),0,100],['bleed',tr('Taşma (mm)'),0,20]]){
      const input=node('input');input.type='number';input.min=min;input.max=max;input.step='.1';input.required=true;input.value=print[id];
      input.oninput=()=>{print[id]=input.valueAsNumber;printChanged=true;refresh();};
      sizes.append(field(label,input));
    }
    const proof=button(tr('Baskı provasını indir'),()=>{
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
    warning.textContent=tr('Baskı ölçülerini kontrol et.');return false;
  }
  footer.append(warning,saveButton);
  content.append(printSection);
  form.append(header,content,footer);dialog.replaceChildren(form);
  form.onsubmit=e=>{
    e.preventDefault();
    if(loadingAssets||!validPrint())return;
    if(questions.some(q=>original[q.key]&&!draft[q.key])){
      warning.textContent=tr('Düzenlediğin soruya bir yanıt gir.');return;
    }
    const replan=changed(),previousPrint=state.printCover;
    if(printChanged){
      state.printCover=print;
      try{save();}catch{
        state.printCover=previousPrint;
        warning.textContent=tr('Tarayıcı depolaması dolu. Daha küçük görseller kullan veya baskı provasını indir.');return;
      }
    }
    if(replan){
      revision++;
      productionApproval='';
      setPaused(false);
      if(affects())workflowNotice=tr('Akış durduruldu · Kararlar yeniden değerlendiriliyor');
      state.livePlan=null;delete state.strategyTask;delete state.planningStats;state.analysis=null;state.feedback=null;state.remoteQuestion=null;state.remoteAnswer=null;state.liveChecked=false;
      results=[];resultIndex=0;delete state.roundId;
      for(const q of intakeFields)if(draft[q.key]!==original[q.key]&&draft[q.key]){state.decisions[q.key]={value:draft[q.key],source:'author'};state.skipped=(state.skipped||[]).filter(key=>key!==q.key);}
      state.title=state.decisions.title?.value||state.title;
      reconcile();ask();
      if(state.stage==='approval')workflowNotice=tr('Kararlar güncellendi · Yeni onay bekleniyor');
    }
    dialog.close();update();if(replan)void advanceLive();
  };
  drawPrint();dialog.showModal();
  [...content.children].find(section=>section.dataset.question===target)?.scrollIntoView({block:'start'});
}
function render() { $('work').classList.toggle('is-empty',!state.brief&&!state.messages.length);renderChat(); renderPanel(); renderProjects(); renderTeam(); refreshComposer(); }
function renderProjects(){
  const list=$('project-history');
  if(!list)return;
  $('project').title=state.title||tr('Yeni kitap');
  list.replaceChildren(...projects.map((entry,i)=>{const row=button(entry.title||tr('Yeni kitap'),()=>{
    if(working||reading||runningAgent)return;
    const [picked]=projects.splice(i,1);
    stashCurrent();productionApproval='';revision++;state=picked;results=[];resultIndex=0;update();activate('work');void restoreResults(picked);
  });row.title=entry.title||tr('Yeni kitap');return row;}));
}
function stashCurrent(){
  if(state.brief||state.messages.length){identify(state);archive.enqueue(state);projects=[state,...projects.filter(project=>project.id!==state.id)];}
  localStorage.setItem(key+'-projects',JSON.stringify(projects));
}

$('composer').onsubmit=e=>{
  e.preventDefault();
  if(voice?.busy){toast(tr('Önce sesli girişi durdur.'));return;}
  const value=$('message').value.trim();
  if(!value)return;
  $('message').value='';$('message').style.height='auto';
  if(working){
    add('user',value);
    (state.productionNotes||=[]).push(value);
    update();return;
  }
  if(state.remoteQuestion){answerRemote(value);return;}
  if(/^(?:tum (?:sureci|kararlari) )?(?:ekibe birak(?:iyorum)?|siz karar verin|siz ustlenin|leave (?:it|everything) to (?:the )?team|you decide|handle everything)[.! ]*$/.test(plain(value))){delegateAll(value);return;}
  add('user',value);
  const q=nextQuestion(state);
  const explicit=extractDecisions(value);
  if(state.stage==='questions'&&q?.key==='readalikes'&&!reading&&!runningAgent){shelfSearch=value;state.customAnswer=null;renderChat();openWebSearch(value);return;}
  if(state.stage==='questions'&&q&&!runningAgent&&!reading&&(state.customAnswer===q.key||!Object.keys(explicit).length)){answer(q,value);return;}
  state.brief=[state.brief,value].filter(Boolean).join('\n').slice(0,24000);
  if(state.stage==='new')state.deepIntake=true;
  refreshBrief();
  if(state.stage==='new')add('manager',tr('Metninden anlayabildiğim bilgileri proje kararlarına ekleyeceğim. Eksik kalanları birlikte tamamlayabilir ya da yaratıcı kararları ekibe bırakabilirsin.'));
  for(const [field,choice] of Object.entries(explicit))if(state.stage!=='new')state.decisions[field]={value:choice,source:'author'};
  reconcile();
  if(['complete','approval','conflict'].includes(state.stage)) invalidate();
  else ask();
  update();void advanceLive();
};
$('message').addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();$('composer').requestSubmit();}});
async function addFiles(files){
  if(working||reading||runningAgent) return;
  reading=true;readingPhase=tr('Dosyayı açıyor ve metni okuyor…');render();
  for(const file of files){
    const image=file.type.startsWith('image/');
    if(!image&&!/\.(txt|md)$/i.test(file.name)){add('manager',tr('Bu sürüm metin için TXT ve Markdown açıyor.'));continue;}
    const id=crypto.randomUUID();
    try {
      if(image){
        if(!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size>16*1024*1024)throw new Error('Unsupported image');
        const data=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result.split(',')[1]);reader.onerror=reject;reader.readAsDataURL(file);});
        await archive.call('/api/archive/asset',{id,project:identify(state),mime:file.type,data});attachments.set(id,'/api/archive/asset/'+id);
      }
      else{
        const content=(await file.slice(0,250000).text()).trim();
        if(!content) continue;
        state.brief=[state.brief,content].filter(Boolean).join('\n').slice(0,24000);
        state.deepIntake=true;refreshBrief();
        if(!state.title) state.title=file.name.replace(/\.[^.]+$/,'');
      }
      state.attachments.push({id,name:file.name,image,...(image?{asset:id}:{}),role:'Karakter referansı'});
      add('user',file.name);
    } catch {add('manager',tr('Dosya açılamadı.'));}
  }
  readingPhase=tr('Metindeki işaretleri brief ile eşleştiriyor…');render();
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
  voice?.cancel();
  productionApproval='';
  for(const url of attachments.values()) URL.revokeObjectURL(url);
  attachments.clear();results=[];workflowNotice='';state=fresh();shelfSearch='';shelfMedium='';update();activate('work');
}
$('new').onclick=()=>{if(!working&&!reading&&!runningAgent){stashCurrent();clearProject();}};
$('clear').onclick=async()=>{
  if(working||reading||runningAgent)return;
  const choice=await modalConfirm(tr('Yerel çalışmayı sil'),
    tr('Bu çalışma bu tarayıcıdan silinsin mi?'),tr('Sil'));
  if(choice==='yes'){
    await archive.flush().catch(()=>{});
    if(state.id)await archive.call('/api/archive/delete',{id:state.id,confirmed:true});
    if(state.roundId)await resultStore('readwrite',store=>store.delete(state.roundId)).catch(()=>{});
    clearProject();
  }
};
async function post(path,data,credentials=keys){
  const headers={'Content-Type':'application/json'};
  if(credentials.openai)headers.Authorization='Bearer '+credentials.openai;
  for(const provider of ['google','anthropic','xai','github'])if(credentials[provider]&&(provider!=='github'||data.githubAllowed))
    headers['x-coversay-'+provider]=credentials[provider];
  const response=await fetch(path,{method:'POST',headers,body:JSON.stringify(data)});
  const result=await response.json();
  if(!response.ok) throw new Error(tr(result.error));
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
  const early=state.stage==='questions'&&!state.liveChecked;
  if(!liveMode()||runningAgent||working||reading||(!early&&state.stage!=='planning')||state.remoteQuestion)return;
  if(!textChoices().length)return;
  const attempt=revision;
  const models=Object.fromEntries(roster().map(([id])=>[id,modelSettings(id)]));
  const completed=state.livePlan||{};
  try {
    for(const id of early?['mara']:['mara','nadia','iris']){
      if(completed[id] && !(id==='mara'&&state.remoteAnswer&&!state.liveChecked))continue;
      if(!await waitForWorkflow(attempt))return;
      runningAgent=id;render();
      const previous=Object.fromEntries(Object.entries(completed).filter(([role])=>role!==id).map(([role,value])=>[role,{brief:value.brief}]));

      if(id==='nadia'){
        const answers=intakeFields.flatMap(q=>{
          const item=state.decisions[q.key];
          return item?[tr(q.label)+' · '+item.value+' ('+item.source+')']:[];
        });
        const task=[strategyTask(),completed.mara?.brief?JSON.stringify(completed.mara.brief):'',...answers].filter(Boolean).join('\n');
        state.strategyTask=task;
      }
      const delivery=await post('/api/workspace/agent',{
        id,brief:state.brief,decisions:decisionValues(),
        designerUsage:Object.fromEntries(designers().map(([id])=>[id,stats[id]?.deliveries||0])),previous,...styleContractPayload(),authorAnswer:state.remoteAnswer||'',authorShelfIds:state.authorShelfIds||[],settings:models[id],language:prefs.language,custom:custom(),
      });
      if(!await waitForWorkflow(attempt))return;
      completed[id]=delivery;state.livePlan=completed;recordStat(id,delivery);
      if(id==='mara'){
        for(const [field,value] of Object.entries(delivery.findings||{})){
          if(value&&!state.decisions[field]&&!state.skipped?.includes(field)){state.decisions[field]={value,source:'text'};if(field==='title')state.title=value;}
        }
        if(delivery.summary&&!state.remoteAnswer)add('manager',delivery.summary);
        if(state.delegated)for(const [field,value] of Object.entries(delivery.proposals||{})){if(state.decisions[field]?.source==='assumed'&&value){state.decisions[field].value=value;if(field==='title')state.title=value;}}
        state.liveChecked=true;
        if(early){ask();return;}
      }
      if(id==='nadia'&&delivery.references.length)state.refs=delivery.references.map(value=>catalog.find(item=>item.id===value)).filter(Boolean);
      if(id==='iris'){
        const picked=[...new Set(delivery.designers)].filter(value=>people[value]&&designers().some(x=>x[0]===value));
        if(picked.length===3){state.recommended=picked;if(!state.teamCustomized)state.selected=picked;else state.teamPlanPending=true;}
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
async function generate(confirmed=false){
  if(working||reading||paused||state.stage!=='approval')return;
  if(!state.selected.length)return;
  if(liveMode()&&state.teamPlanPending){await planSelectedTeam();return;}
  const attempt=revision;workflowNotice='';
  const production=productionSettings();
  const dual=Boolean(production.dual);
  const modelCount=dual?2:1;
  const plan=state.selected.map(id=>people[id][1]+': '+imagePlan(production).join(' + ')).join('\n');
  const choice=confirmed===true?'yes':await modalConfirm(tr('Üretim planı'),
    tr('{count} kapak görseli üretilecek. Sağlayıcı her görseli ayrıca ücretlendirir.',{count:state.selected.length*modelCount})+'\n\n'+plan,
    tr('Onayla ve üret'));
  if(choice!=='yes'||attempt!==revision)return;
  state.roundId=crypto.randomUUID();
  lastRound={id:state.roundId,stats:state.planningStats||{}};
  delete state.planningStats;
  localStorage.setItem(key+'-last-round',JSON.stringify(lastRound));
  working=true;results=[];resultIndex=0;state.analysis=null;state.feedback=null;state.stage='running';
  const ids=state.selected.slice();
  update();
  try{
    const {approval}=await post('/api/workspace/approve',{
      projectId:identify(state).id,roundId:state.roundId,title:title(),brief:state.brief,live:Boolean(liveMode()&&state.livePlan?.iris),modelGroups:{management:modelSettings('mara'),design:modelSettings('nell')},
      imageModel:production.imageModel||defaultImageModel,secondImageModel:production.secondImageModel||'',dual,...styleContractPayload(),language:prefs.language,custom:custom(),
      sharedBrief:state.livePlan?.iris?.brief||{},assignments:state.livePlan?.iris?.assignments||[],authorShelfIds:state.authorShelfIds||[],decisions:decisionValues(),
      designers:ids,preferences:styles.filter(s=>prefs.styles.includes(s[0])).map(s=>s[1]),
    });
    productionApproval=approval;
    if(!await waitForWorkflow(attempt))return;
    await runLimited(ids,3,async id=>{
      if(!await waitForWorkflow(attempt))return;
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
    });
    if(!await waitForWorkflow(attempt))return;
    const count=results.filter(r=>r.image).length;
    const expected=ids.length*(dual?2:1);
    const ok=new Set(results.filter(r=>r.image).map(r=>r.id)).size;
    if(liveMode()&&state.livePlan?.iris&&ok){
      runningAgent='analyst';render();
      try{const analysis=await post('/api/workspace/review',{approval});if(!await waitForWorkflow(attempt))return;state.analysis=analysis;recordStat('analyst',analysis);}
      catch(error){if(attempt===revision)add('manager','Analist: '+error.message);}
      finally{runningAgent='';}
    }
    state.stage=count===expected?'complete':'approval';
    add('manager',count===expected?tr('{count} kapak görseli hazır.',{count}):tr('{count}/{expected} kapak görseli tamamlandı. Hazır olanlar kaydedildi; hata ayrıntılarını aşağıda bulabilirsin.',{count,expected}));
  }catch(error){if(attempt===revision){state.stage='approval';add('manager',error.message);}}
  finally{pendingDesigners.clear();working=false;update();if(attempt!==revision)void advanceLive();}
}
async function retryVariant(item){
  if(working||runningAgent||!productionApproval)return;
  const attempt=revision,approval=productionApproval;
  const choice=await modalConfirm(tr('Bir görseli yeniden dene'),
    people[item.id][1]+' · '+item.model+'\n'+tr('Yalnızca başarısız olan bu görsel için yeni sağlayıcı isteği gönderilecek ve ücret doğabilir.'),tr('Onayla ve yeniden dene'));
  if(choice!=='yes'||attempt!==revision)return;
  working=true;pendingDesigners.add(item.id);state.analysis=null;update();
  try{
    const result=await post('/api/workspace/retry',{approval,id:item.id,model:item.model,confirmed:true});
    if(attempt!==revision)return;
    results=results.map(r=>r===item?{id:item.id,...result}:r);recordStat(item.id,result);
    await persistResults(state.roundId,results);
    state.stage=results.some(r=>r.error)?'approval':'complete';
    add('manager',tr('Eksik model varyantı tamamlandı.'));
    if(liveMode()){try{state.analysis=await post('/api/workspace/review',{approval});}catch(error){add('manager','Analist: '+error.message);}}
  }catch(error){if(attempt===revision)item.error=error.message;}
  finally{pendingDesigners.delete(item.id);working=false;update();}
}
if(state.stage==='running')state.stage='approval';
if(state.brief && state.stage!=='complete'){reconcile();if(!state.remoteQuestion)ask();save();}

function libraryBook(book,remote=false){
  const card=node('article','','library-book'),open=button('',()=>{closeLibraryFilter();if(remote)void saveFoundBook(book);openCover(book);},'cover-tile');
  open.setAttribute('aria-label',book.title+' · '+tr('Ayrıntılar'));
  if(book.image){const img=node('img');img.alt=book.title;img.src=book.image;img.loading='lazy';img.referrerPolicy='no-referrer';img.onerror=()=>{img.hidden=true;open.classList.add('missing-cover');};open.append(img);}
  else open.classList.add('missing-cover');
  const fallback=node('span',book.title,'cover-placeholder');open.append(fallback);
  card.append(open,node('h3',book.title),node('small',book.author||book.designer||'','book-author'));return card;
}
function closeLibraryFilter(){
  if(!openFilter)return;
  openFilter='';renderLibraryFilters();
}
function clearLibraryFilters(){
  Object.values(libraryFilters).forEach(set=>set.clear());openFilter='';libraryLimit=72;
  $('search').value='';webSearchRevision++;webBooks=null;renderCatalog();
}
function renderLibraryFilters(){
  const groups=libraryGroups(catalog),labels={genre:tr('Tür'),media:tr('Teknik'),year:tr('Yıl'),collection:tr('Koleksiyon')};
  const group=$('benchmark-chips'),optionRow=$('filter-options'),scroll=optionRow.scrollLeft;
  const active=Object.values(libraryFilters).some(set=>set.size)||Boolean($('search').value.trim())||Boolean(webBooks);
  const all=button('',clearLibraryFilters,'filter-badge filter-all');all.dataset.group='all';
  all.setAttribute('aria-label',active?tr('Tüm filtreleri ve aramayı temizle'):tr('Tümü'));
  all.append(node('span',tr('Tümü')),node('span',$('count').textContent,'filter-result-count'));
  if(active){const cross=node('span','×','filter-reset');cross.setAttribute('aria-hidden','true');all.append(cross);}
  group.replaceChildren(all,...Object.entries(groups).filter(([,options])=>options.length).map(([id])=>{
    const badge=button('',event=>{event.stopPropagation();openFilter=openFilter===id?'':id;renderLibraryFilters();optionRow.scrollLeft=0;},'filter-badge');
    badge.dataset.group=id;badge.setAttribute('aria-expanded',String(openFilter===id));badge.setAttribute('aria-controls','filter-options');
    badge.setAttribute('aria-pressed',String(Boolean(libraryFilters[id].size)));badge.append(node('span',labels[id]),icon('chevron'));return badge;
  }));
  optionRow.replaceChildren();optionRow.setAttribute('aria-label',tr('Filtre seçenekleri ve seçimler'));
  // One reserved horizontal rail: previous selections stay available when groups change.
  const appendChoice=(id,value,label,pinned=false)=>{
    const selected=libraryFilters[id].has(value);
    const choice=button('',event=>{
      event.stopPropagation();const set=libraryFilters[id];set.has(value)?set.delete(value):set.add(value);libraryLimit=72;renderCatalog();
      const replacement=[...optionRow.children].find(child=>child.dataset.group===id&&child.dataset.value===value);replacement?.focus({preventScroll:true});
    },'filter-choice'+(pinned?' filter-pinned':''));
    choice.dataset.group=id;choice.dataset.value=value;choice.setAttribute('aria-pressed',String(selected));
    choice.setAttribute('aria-label',labels[id]+': '+tr(label));choice.append(node('span',tr(label)));
    if(pinned){const cross=node('span','×');cross.setAttribute('aria-hidden','true');choice.append(cross);}
    optionRow.append(choice);
  };
  for(const [id,options] of Object.entries(groups))if(id!==openFilter)for(const [value,label] of options)if(libraryFilters[id].has(value))appendChoice(id,value,label,true);
  if(openFilter)for(const [value,label] of groups[openFilter])appendChoice(openFilter,value,label);
  optionRow.scrollLeft=scroll;
}
function renderCatalog(){
  const query=$('search').value.trim(),rows=filterLibrary(catalog,query,libraryFilters),group=$('benchmark-chips');
  $('clear-search').hidden=!query;$('count').textContent=webBooks?tr('{count} web sonucu',{count:webBooks.length}):tr('{count} kitap',{count:rows.length});
  renderLibraryFilters();
  const grid=$('catalog'),status=$('library-search-state');status.replaceChildren();
  group.hidden=false;
  if(webBooks){
    $('count').textContent=tr('{count} web sonucu',{count:webBooks.length});
    status.append(node('span',tr('Web sonuçları')));if(!webBooks.length)status.append(node('p',tr('Kitap bulunamadı. Özgün başlığı, yazar adını veya ISBN’ini deneyebilirsin.')));
    grid.replaceChildren(...webBooks.map(book=>libraryBook(book,true)));$('more-covers').hidden=true;return;
  }
  grid.replaceChildren(...rows.slice(0,libraryLimit).map(book=>libraryBook(book)));
  $('more-covers').hidden=rows.length<=libraryLimit;
  if(query.length>=2){
    if(!rows.length)status.append(node('p',tr('Kütüphanede eşleşme yok.')));
    status.append(button(tr('“{query}” için web’de ara',{query}),()=>searchLibraryWeb(query),'web-search-link'));
  }
}
async function searchLibraryWeb(query){
  closeLibraryFilter();const attempt=++webSearchRevision,el=$('library-search-state');el.replaceChildren(node('span',tr('Web’de aranıyor…')));
  try{const response=await fetch('/api/library/search?'+new URLSearchParams({q:query,language:prefs.language}));const data=await response.json();if(!response.ok)throw new Error(data.error);if(attempt!==webSearchRevision)return;webBooks=data.books;renderCatalog();
    // A unique exact match is the searched-for book; metadata is saved without another technical action.
    const exact=webBooks.filter(book=>plain(book.title)===plain(query));if(exact.length===1)void saveFoundBook(exact[0]);
  }catch(error){if(attempt===webSearchRevision)el.replaceChildren(node('p',tr(error.message)));}
}
async function saveFoundBook(book){
  if(catalog.some(row=>row.id===book.id))return;
  try{const result=await post('/api/library/add',{id:book.id,settings:modelSettings('nadia'),language:prefs.language});if(!catalog.some(row=>row.id===result.book.id))catalog.push(result.book);Object.assign(book,result.book);}
  catch(error){$('library-search-state').replaceChildren(node('p',tr(error.message)));}
}
function openCover(r){
  const dialog=$('cover-detail'),frame=node('div','','modal-frame'),body=node('div','','modal-body');
  const label=node('h2',r.title);label.id='cover-detail-title';
  const img=node('img');img.src=r.image;img.alt=r.title;img.referrerPolicy='no-referrer';
  const likes=button(state.authorShelfIds?.includes(r.id)?tr('Seçkiden çıkar'):tr('Raf seçkisine ekle'),()=>{
    if(changeShelf(r.id)){likes.textContent=state.authorShelfIds.includes(r.id)?tr('Seçkiden çıkar'):tr('Raf seçkisine ekle');renderShelfSummary();renderCatalog();renderPanel();renderChat();}
  });
  likes.disabled=working||Boolean(runningAgent)||reading;
  const rating=node('label',tr('Kişisel puan '));
  const score=node('select');score.add(new Option(tr('Puanla'),''));
  for(let i=1;i<=5;i++)score.add(new Option(String(i),String(i)));
  score.value=state.scores?.[r.id]||'';
  score.onchange=()=>{state.scores||={};state.scores[r.id]=score.value;save();};
  rating.append(score);
  body.append(node('p',[r.author,r.designer,r.photographer,r.imprint,r.genre].filter(Boolean).join(' · '),'muted'),img,
    node('p',r.observation||tr('Görsel analiz bekliyor.')),
    ...(r.photographic?[node('small',r.reviewed?tr('Covering Photography · Editoryal kontrol'):tr('Covering Photography · Kaynak ve otomatik görsel kontrol'),'muted')]:[]),
    ...(r.needsReview?[node('p',tr('Teknik ayrımı yakın. Editoryal kontrol bekliyor.'),'muted')]:[]),node('p',r.transfer),rating);
  const footer=node('footer',tr(''),'modal-footer');
  footer.append(link(tr('Özgün kaynak'),r.source),likes);
  frame.append(modalHeader(dialog,label),body,footer);dialog.replaceChildren(frame);
  if(!dialog.open)dialog.showModal();

}
$('search-icon').append(icon('search'));
$('filters').onsubmit=e=>{e.preventDefault();if($('search').value.trim().length>=2)void searchLibraryWeb($('search').value.trim());};
$('search').oninput=()=>{webSearchRevision++;webBooks=null;libraryLimit=72;closeLibraryFilter();renderCatalog();};
$('search').onfocus=closeLibraryFilter;
$('clear-search').onclick=()=>{$('search').value='';webSearchRevision++;webBooks=null;libraryLimit=72;renderCatalog();$('search').focus();};
$('more-covers').onclick=()=>{libraryLimit+=72;renderCatalog();};
document.addEventListener('click',event=>{if(openFilter&&!event.target.closest('#benchmark-chips,#filter-options'))closeLibraryFilter();});
document.addEventListener('keydown',event=>{if(event.key==='Escape')closeLibraryFilter();});
function dirty(){
  $('save-settings').disabled=false;$('settings-status').textContent=tr('Kaydedilmemiş değişiklikler');
}
async function loadVersion(){
  try{
    const response=await fetch('/api/version');
    if(!response.ok)throw new Error();
    const local=await response.json();updateInfo={...updateInfo,...local};renderUpdateState();
  }catch{$('version-meta').textContent=tr('Sürüm bilgisi alınamadı. Sunucuyu yeniden başlat.');}
}
function renderUpdateState(){
  $('app-version').textContent=updateInfo?.version?'v'+updateInfo.version:'…';
  const locked=prefs.githubLock!==false||$('github-lock').checked;
  $('version-meta').textContent=[updateInfo?.branch,updateInfo?.commit,updateInfo?.promptVersion||promptVersion,
    updateInfo?.dirty?tr('Yerel değişiklikler var'):null].filter(Boolean).join(' · ');
  $('check-update').disabled=locked||working||Boolean(runningAgent)||Boolean(updateInfo?.busy);
  $('apply-update').hidden=!updateInfo?.available||!updateInfo?.canApply||updateInfo?.restartRequired;
  $('apply-update').disabled=locked||working||Boolean(runningAgent)||Boolean(updateInfo?.busy);
  $('download-update').hidden=!updateInfo?.available||!updateInfo?.downloadURL;if(updateInfo?.downloadURL)$('download-update').href=updateInfo.downloadURL;
  const badge=$('github-status');badge.className='status-badge '+(updateInfo?.error?'error':locked||!updateInfo?.connected||updateInfo?.available?'warning':'success');
  badge.textContent=updateInfo?.error?tr('Bağlantı hatası'):locked?tr('GitHub kapalı'):updateInfo?.available?tr('Güncelleme var'):updateInfo?.connected?tr('Bağlı'):tr('Sorgulanmadı');
  if(locked){$('update-status').textContent=tr('GitHub sorgusu için Genel bölümündeki kilidi kapatıp kaydet. Sorgu yalnızca kod deposuna gider.');$('update-status').dataset.lockNote='true';}
  else if($('update-status').dataset.lockNote){$('update-status').textContent=tr('Hazır. Sorgulamak için GitHub düğmesini kullan; API anahtarı gerekmez.');delete $('update-status').dataset.lockNote;}
}
$('check-update').onclick=async()=>{
  if($('check-update').disabled||prefs.githubLock!==false||$('github-lock').checked)return;
  updateInfo={...updateInfo,busy:true};renderUpdateState();$('update-status').textContent=tr('GitHub kontrol ediliyor…');
  try{
    updateInfo={...await post('/api/updates/check',{githubAllowed:true},{}),promptVersion,connected:true};
    $('update-status').textContent=updateInfo.available?
      tr('GitHub: v{version} · {commit}. {reason}',{version:updateInfo.targetVersion,commit:updateInfo.target,reason:tr(updateInfo.reason||'Değişiklikleri inceleyip güncellemeyi uygulayabilirsin.')}):
      tr(updateInfo.reason)||tr('Yeni commit yok. GitHub: v{version}',{version:updateInfo.targetVersion});
    $('update-changes').textContent=updateInfo.changes||'';$('update-changes').hidden=!updateInfo.changes;
  }catch(error){updateInfo={...updateInfo,available:false,canApply:false,busy:false,error:error.message};$('update-status').textContent=error.message;}
  finally{updateInfo.busy=false;renderUpdateState();}
};
$('apply-update').onclick=async()=>{
  if($('apply-update').disabled||!updateInfo?.token)return;
  const token=updateInfo.token;
  const choice=await modalConfirm(tr('CoverSay’i güncelle'),
    tr('İncelediğin v{version} ({commit}) uygulanacak. Ardından sunucuyu yeniden başlatman gerekir.',{version:updateInfo.targetVersion,commit:updateInfo.target}),tr('Güncellemeyi uygula'));
  if(choice!=='yes'||token!==updateInfo.token||prefs.githubLock!==false)return;
  updateInfo.busy=true;renderUpdateState();
  try{
    updateInfo={...updateInfo,...await post('/api/updates/apply',{githubAllowed:true,token},{}),busy:false};
    $('update-status').textContent=tr('Dosyalar güncellendi. Terminalde Ctrl+C ile durdurup npm start çalıştır; ardından bu sayfayı yenile.');
  }catch(error){$('update-status').textContent=error.message;}
  finally{updateInfo.busy=false;renderUpdateState();}
};
function options(select,rows,value){
  select.replaceChildren(...rows.map(([id,label])=>new Option(tr(label),id)));
  if(rows.some(([id])=>id===value))select.value=value;
}
function renderTags(){
  const groups=[['medium',tr('Görsel dil')],['density',tr('Kompozisyon')],['palette',tr('Renk')],['focus',tr('Vurgu')]];
  $('styles').replaceChildren(...groups.map(([group,title])=>{
    const field=node('fieldset',tr(''),'style-category'),choices=node('div','','style-options');field.append(node('legend',title));
    for(const [id,label] of styles.filter(s=>s[2]===group)){
      const inGroup=styles.filter(s=>s[2]===group).map(s=>s[0]);
      const selected=draftStyles.includes(id),hasGroup=inGroup.some(value=>draftStyles.includes(value));
      const b=button(tr(label),()=>{
        if(selected)draftStyles=draftStyles.filter(v=>v!==id);
        else if(hasGroup||draftStyles.length<3)draftStyles=[...draftStyles.filter(v=>!inGroup.includes(v)),id];
        dirty();renderTags();
      });
      b.setAttribute('aria-pressed',String(selected));b.disabled=draftStyles.length>=3&&!selected&&!hasGroup;choices.append(b);
    }
    field.append(choices);return field;
  }));
  $('style-count').textContent=draftStyles.length+' / 3';
}
function statusBadge(label,status='warning'){
  const badge=node('span',label,'status-badge '+status);badge.setAttribute('role','status');return badge;
}
function connectionRows(){
  const rows=providers.filter(([id])=>serverProviders[id]);
  $('connections').replaceChildren(...rows.map(([id,label])=>{
    const current=verified[id]||{},locked=id==='github'&&$('github-lock').checked;
    const row=node('details','','connection-row'),summary=node('summary');
    const level=locked?'warning':current.status==='verified'?'success':current.status==='error'?'error':'warning';
    const message=locked?tr('Kilitli'):current.status==='verified'?tr('Çalışır'):current.status==='error'?tr('Hata'):tr('Test bekliyor');
    summary.append(node('strong',label),statusBadge(message,level));
    const body=node('div','','connection-details');
    if(current.checkedAt)body.append(node('small',tr('Son test: ')+new Date(current.checkedAt).toLocaleString(prefs.language==='en'?'en-GB':'tr-TR'),'muted'));
    if(current.status==='verified')body.append(node('p',tr('Kimlik doğrulandı ve model listesi alındı. Üretim erişimi/kotası sağlayıcı hesabına bağlıdır.'),'muted'));
    if(current.error)body.append(node('p',current.error,'connection-error'));
    const controls=node('div','','controls');
    const test=button(tr('Tekrar test et'),async()=>{
      test.disabled=true;summary.replaceChildren(node('strong',label),statusBadge(tr('Deneniyor…')));
      try{verified[id]=await post('/api/workspace/provider-test',{provider:id,githubAllowed:!$('github-lock').checked});}
      catch(error){verified[id]={status:'error',error:error.message};}
      connectionRows();renderModelControls();voice?.refresh();
    });
    const replace=button(tr('Anahtarı değiştir'),()=>openConnection(id));
    const remove=button(tr('Bağlantıyı kaldır'),async()=>{
      remove.disabled=true;
      try{await post('/api/connections/remove',{provider:id});delete serverProviders[id];delete verified[id];delete keys[id];delete draftKeys[id];connectionRows();renderModelControls();voice?.refresh();}
      catch(error){toast(error.message);remove.disabled=false;}
    });
    test.disabled=locked||working||Boolean(runningAgent);replace.disabled=test.disabled;remove.disabled=working||Boolean(runningAgent);
    controls.append(test,replace,remove);body.append(controls);row.append(summary,body);return row;
  }));
  if(!rows.length)$('connections').append(node('p',tr('Henüz bağlantı eklenmedi. Bir sağlayıcıyla başlayabilirsin.'),'muted'));
  const count=rows.filter(([id])=>verified[id]?.status==='verified'&&!(id==='github'&&$('github-lock').checked)).length;
  const failed=rows.some(([id])=>verified[id]?.status==='error');
  $('connection-summary').className='status-badge '+(failed?'error':count?'success':'warning');
  $('connection-summary').textContent=failed?tr('Bağlantı hatası'):count?tr('{count} bağlantı hazır',{count}):tr('Bağlantı yok');
  $('add-connection').textContent=rows.length?tr('Başka bağlantı ekle'):tr('Bağlantı ekle');
  $('add-connection').disabled=working||Boolean(runningAgent);
  $('github-info').textContent=$('github-lock').checked?tr('GitHub sorgusu ve paylaşım kapalı. Açıp kaydettiğinde etkinleşir.'):
    tr('Güncelleme sorgusu anahtar istemez. Puan yayımlamak için GitHub bağlantısı ve ayrıca yayın onayı gerekir.');
}
function openConnection(provider=''){
  const dialog=$('key-dialog');$('key-form').dataset.provider=provider;$('key-heading').textContent=provider?tr('Bağlantıyı güncelle'):tr('Bağlantı ekle');
  $('connection-key').value='';$('connection-error').textContent='';
  options($('connection-provider'),[['',tr('Otomatik tanı')],...providers.filter(([id])=>id!=='github'||!$('github-lock').checked)],provider);
  $('connection-detection').textContent=tr('Anahtar biçiminden sağlayıcı önerilir. Eklemeden önce yalnızca seçilen sağlayıcıda test edilir.');
  $('connect-submit').disabled=false;dialog.showModal();$('connection-key').focus();
}
$('add-connection').onclick=()=>openConnection();
$('connection-key').oninput=()=>{
  const detected=detectKeyProvider($('connection-key').value);
  if(detected&&!(detected==='github'&&$('github-lock').checked)){
    $('connection-provider').value=detected;
    $('connection-detection').textContent=(providers.find(([id])=>id===detected)?.[1]||detected)+' · '+tr('Sağlayıcı tanındı. Ekleme sırasında test edilecek.');
  }else $('connection-detection').textContent=detected==='github'?tr('GitHub kilitli. Önce paylaşım kilidini kapatıp kaydet.'):
    tr('Sağlayıcı otomatik tanınmadı; listeden seç.');
};
function renderStyleLock(){
  $('style-lock-note').textContent=$('style-lock').checked?tr('Stil kilitli: notun ve etiketlerin tüm tasarımcılar için bağlayıcıdır; her biri kendi yorumunu geliştirir.'):
    tr('Notun ve etiketlerin öneri olarak kullanılır. Kilitlersen ekip bu görsel sınırları korur.');
}
$('style-note').oninput=dirty;$('style-lock').onchange=()=>{renderStyleLock();dirty();};
function modelDraft(){
  return {modelGroups:Object.fromEntries(['management','design'].map(group=>{
    const model=$(group+'-model'),effort=$(group+'-effort');
    return [group,!model||model.disabled?prefs.modelGroups[group]:{model:model.value,effort:effort.value}];
  })),imageModel:$('image-model').value||prefs.imageModel,secondImageModel:$('second-image-model').value||prefs.secondImageModel,
    dual:$('dual-images').disabled?Boolean(prefs.dual):$('dual-images').checked};
}
function renderModelControls(draft=modelDraft()){
  const available=textChoices();
  const disabledLabel=tr('Kullanılabilir model yok');
  const descriptions={management:[tr('Yönetim ekibi'),tr('Mara, Nadia, Iris ve Analist')],design:[tr('Tasarım ekibi'),tr('Tüm yerleşik ve özel tasarımcıların araştırması ve brief’i')]};
  $('model-settings').replaceChildren(...['management','design'].map(group=>{
    const card=node('section','','model-group-card'),heading=node('div','','model-group-heading');
    heading.append(icon(group==='management'?'briefcase':'palette'),node('h4',descriptions[group][0]));
    const fields=node('div','','model-group-fields'),modelLabel=node('label',tr('Metin modeli')),model=node('select');model.id=group+'-model';
    model.setAttribute('aria-label',descriptions[group][0]+' '+tr('modeli'));
    options(model,available.length?available:[['',disabledLabel]],draft.modelGroups[group].model);model.disabled=!available.length;
    const effortLabel=node('label',tr('Düşünme eforu')),effort=node('select');effort.id=group+'-effort';effort.setAttribute('aria-label',descriptions[group][0]+' '+tr('eforu'));
    const labels={'':tr('Varsayılan'),low:tr('Düşük'),medium:tr('Orta'),high:tr('Yüksek'),xhigh:tr('Çok yüksek')};
    const refresh=value=>{options(effort,effortsFor(model.value).map(id=>[id,labels[id]]),value);effort.disabled=!available.length||effortsFor(model.value).length===1;};
    model.onchange=()=>{refresh('');dirty();};refresh(draft.modelGroups[group].effort);
    modelLabel.append(model);effortLabel.append(effort);fields.append(modelLabel,effortLabel);
    card.append(heading,node('p',descriptions[group][1],'muted'),fields);return card;
  }));
  const images=imageChoices(),pair=compatibleImages(draft,connections(),images);
  options($('image-model'),images.length?images:[['',disabledLabel]],pair.imageModel);$('image-model').disabled=!images.length;
  const other=images.filter(([id])=>id!==pair.imageModel);
  options($('second-image-model'),other.length?other:[['',images.length?tr('İkinci model yok'):disabledLabel]],pair.secondImageModel);
  $('dual-images').checked=pair.dual;$('dual-images').disabled=other.length===0;
  $('second-image-field').hidden=!pair.dual;$('second-image-model').disabled=!pair.dual;
  $('image-model-note').textContent=images.length?tr('Bu seçim tüm tasarımcıların görsel üretiminde kullanılır.'):
    tr('Doğrulanmış bağlantılarda kullanılabilir bir görsel modeli yok.');
  $('live-agents').disabled=!available.length;
  $('live-agents').checked=Boolean(draftLive&&available.length);
  $('model-connection-note').textContent=available.length?tr('Doğrulanmış bağlantılarındaki modeller.'):
    tr('Doğrulanmış model yok; hazır kurallarla plan hazırlanır.');
}
function renderLanguageChoice(){
  for(const control of document.querySelectorAll('[data-language]'))control.setAttribute('aria-pressed',String(control.dataset.language===$('language').value));
}
for(const control of document.querySelectorAll('[data-language]'))control.onclick=()=>{
  if(control.dataset.language===$('language').value)return;
  $('language').value=control.dataset.language;$('language').dispatchEvent(new Event('change',{bubbles:true}));
};
function renderSettings(){
  $('language').value=prefs.language||'tr';renderLanguageChoice();draftLive=Boolean(prefs.live);
  renderRatingStatus();$('github-lock').checked=prefs.githubLock!==false;
  draftStyles=[...(prefs.styles||[])];draftKeys={...keys};
  $('style-note').value=prefs.styleNote||'';$('style-lock').checked=Boolean(prefs.styleLocked);renderStyleLock();
  renderModelControls(prefs);renderUpdateState();renderTags();connectionRows();$('save-settings').disabled=true;
}
$('live-agents').onchange=()=>{draftLive=$('live-agents').checked;dirty();};
$('image-model').onchange=()=>{renderModelControls();dirty();};
$('dual-images').onchange=()=>{renderModelControls();dirty();};
async function loadCapabilities(){
  try{
    const response=await fetch('/api/capabilities');if(!response.ok)throw new Error();
    const data=await response.json();serverProviders=data.providers||{};verified=data.connections||{};
    renderModelControls();connectionRows();voice?.refresh();
  }catch{$('model-connection-note').textContent=tr('Bağlantı bilgisi alınamadı. Sunucuyu yeniden başlat.');}
}
$('key-close').onclick=()=>$('key-dialog').close();
$('key-form').onsubmit=async e=>{
  e.preventDefault();const provider=$('connection-provider').value,value=$('connection-key').value.trim();
  if(!value)return;
  if(!provider){$('connection-error').textContent=tr('Anahtarı göndermeden önce sağlayıcıyı seç.');return;}
  if(provider==='github'&&$('github-lock').checked){$('connection-error').textContent=tr('GitHub kilitli.');return;}
  $('connect-submit').disabled=true;$('connection-error').textContent=tr('Bağlantı test ediliyor…');
  try{
    const result=await post('/api/workspace/provider-test',{provider,connect:true,githubAllowed:provider==='github'},{[provider]:value});
    verified[provider]=result;serverProviders[provider]=true;$('connection-key').value='';$('key-dialog').close();
    connectionRows();renderModelControls();voice?.refresh();toast(tr('Bağlantı doğrulandı.'));
  }catch(error){$('connection-error').textContent=error.message;}
  finally{$('connect-submit').disabled=false;}
};
$('preferences').addEventListener('change',dirty);
$('github-lock').onchange=()=>{if($('github-lock').checked){delete draftKeys.github;delete keys.github;delete verified.github;prefs.githubLock=true;localStorage.setItem(key+'-preferences',JSON.stringify(prefs));}connectionRows();renderUpdateState();};
$('language').onchange=()=>{
  renderLanguageChoice();prefs.language=$('language').value;localStorage.setItem(key+'-preferences',JSON.stringify(prefs));localize();renderTags();renderModelControls();renderStyleLock();connectionRows();renderUpdateState();renderRatingStatus();void loadReleases();voice?.refresh();render();renderCatalog();dirty();
};
$('preferences').onsubmit=e=>{
  e.preventDefault();
  if(working||runningAgent){toast(tr('Devam eden teslimi bekle.'));return;}
  const draft=modelDraft();
  const modelGroups=Object.fromEntries(['management','design'].map(group=>[group,draft.modelGroups[group].model?draft.modelGroups[group]:prefs.modelGroups[group]]));
  prefs={...prefs,modelGroups,live:$('live-agents').checked&&!$('live-agents').disabled,dual:$('dual-images').checked&&!$('dual-images').disabled,
    secondImageModel:draft.secondImageModel||prefs.secondImageModel,githubLock:$('github-lock').checked,imageModel:draft.imageModel||prefs.imageModel,language:$('language').value,styles:[...draftStyles],styleNote:$('style-note').value.trim(),styleLocked:$('style-lock').checked};
  keys={...draftKeys};draftLive=Boolean(prefs.live);
  localStorage.setItem(key+'-preferences',JSON.stringify(prefs));
  void archive.call('/api/archive/preferences',{preferences:prefs}).catch(()=>toast(tr('Ayarlar arşive kaydedilemedi.')));
  if(['planning','approval','conflict'].includes(state.stage)){invalidate();ask();}
  $('save-settings').disabled=true;
  $('settings-status').textContent=tr('Kaydedildi');
  localize();update();renderCatalog();renderUpdateState();voice?.refresh();
};
function localize(){
  for(const [text,original] of staticTextNodes)if(text.isConnected)text.textContent=original.replace(original.trim(),tr(original.trim()));
  for(const [el,attribute,original] of staticAttributes)if(el.isConnected)el.setAttribute(attribute,tr(original));
  for(const close of document.querySelectorAll('.modal-close'))close.setAttribute('aria-label',tr('Kapat'));
  document.documentElement.lang=prefs.language||'tr';
  for(const el of document.querySelectorAll('[data-i]'))el.textContent=tr(el.dataset.i);
  for(const [view,label] of [['work','Çalışma Alanı'],['benchmark','Benchmark'],['market','Çok Satanlar'],['team','Ekip'],['settings','Ayarlar']]){
    const control=document.querySelector('.rail [data-view="'+view+'"]');
    control.title=tr(label);control.setAttribute('aria-label',tr(label));
  }
  $('new').replaceChildren(icon('plus'),document.createTextNode(tr('Yeni çalışma')));
  $('message').placeholder=tr('Kitabından bahset…');
  $('message').setAttribute('aria-label',tr('Mesaj'));
  $('search').placeholder=tr('Kitap, yazar veya tasarımcı ara');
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
    mark.style.color=color;card.append(mark,node('strong',name),node('small',tr(role),'muted'),node('span',personaPortraits[id]?.[english()?1:0]||tr(bio),'persona-preview'));return card;
  });
  const addDesigner=button('',openDesigner,'team-card add-designer');
  addDesigner.append(icon('plus'),node('strong',tr('Tasarımcı oluştur')));
  $('personas').replaceChildren(...cards,addDesigner);
  renderStats();
}
function renderStats(){
  const root=$('team-stats');
  const filters=node('div','','stat-filters');
  for(const [scope,label] of [['latest',tr('Son üretim')],['all',tr('Tüm çalışmalar')]]){
    const tab=button(label,()=>{statScope=scope;renderStats();});
    tab.setAttribute('aria-pressed',String(scope===statScope));filters.append(tab);
  }
  const data=statScope==='latest'?lastRound?.stats||{}:stats;
  const table=node('table',tr(''),'stat-matrix'),header=node('tr');
  for(const title of [tr('Ajan'),tr('Teslim'),tr('Seçilme'),tr('Yazar puanı'),'Token',tr('Tahmini maliyet')])header.append(node('th',title));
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
  if(!selected.length)insight.textContent=tr('Tek ajanı incelemek veya iki ajanı kıyaslamak için isme tıkla.');
  else{
    for(const [name,row] of selected)insight.append(node('p',name+' · '+(row.deliveries||0)+' '+tr('teslim')+' · '+(row.picked||0)+' '+tr('seçim')+' · '+(row.ratings?.length||0)+' '+tr('yazar puanı')));
    if(selected.length===2){
      const [a,b]=selected.map(([,row])=>average(row));
      insight.append(node('p',a!==null&&b!==null?tr('Ortalama puan farkı ')+Math.abs(a-b).toFixed(1)+'/5':tr('Puan farkı için iki ajanın da yazar puanı olmalı.')));
    }
  }
  root.replaceChildren(filters,scroll,insight);
}
const personaDetails={
  mara:'Metni, yazarın yanıtlarını ve belirsizlikleri bir araya getirir. Ekibin önerilerini yazara sunar ve üretim onayını bekler.',
  nadia:'Tür, hedef okur ve raf konumunu değerlendirir. Benchmark kayıtlarından hangi yaklaşımın neden işe yaradığını çıkarıp Iris’e iletir.',
  iris:'Başlangıçta üç tamamlayıcı tasarımcı önerir. Yazarın seçtiği ekibe, sayısını değiştirmeden bağımsız araştırma ve tasarım soruları verir.',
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
  body.append(mark,node('small',tr(role),'muted'),node('p',personaPortraits[id]?.[english()?1:0]||tr(bio)));
  if(practice[id]&&english())for(const [key,label] of [['research','Araştırma'],['taste','Beğeni'],['method','Çalışma yöntemi'],['avoid','Kırmızı çizgiler'],['question','Tasarım sorusu']]){body.append(node('h3',label),node('p',practice[id][key]));}
  else if(personaDetails[id]&&!personaPortraits[id])body.append(node('p',tr(personaDetails[id])));
  frame.append(modalHeader(dialog,heading),body);dialog.replaceChildren(frame);dialog.showModal();
}
function openDesigner(){
  if(custom().length>=12){toast(tr('En fazla 12 özel tasarımcı.'));return;}
  const form=$('new-designer');
  form.reset();
  const professions=['İllüstratör','Grafik tasarımcı','Analog fotoğrafçı','Tipografi tasarımcısı','Baskı tasarımcısı','Kolaj sanatçısı','Sahne tasarımcısı'];
  const notes=['Görsel motifleri ve dokuyu','Biçim, hiyerarşi ve boşluğu','Işık, kadraj ve greni','Harf, ritim ve okunurluğu','Malzeme ve baskı izlerini','Katmanları ve ölçek farklarını','Mekân, perspektif ve atmosferi'];
  options(form.elements.role,professions.map(role=>[role,role]));
  const swatches=$('designer-colors');
  swatches.replaceChildren(...designerColors.map(([color,trName,enName],index)=>{
    const label=node('label',tr(''),'designer-swatch'),radio=node('input');radio.type='radio';radio.name='color';radio.value=color;radio.checked=index===0;
    radio.setAttribute('aria-label',tr(trName));label.title=tr(trName);
    const dot=node('span');dot.style.background=color;label.append(radio,dot);return label;
  }));
  const bio=form.elements.bio, counter=$('designer-count');
  function count(){counter.textContent=bio.value.length+' / 400';}
  bio.oninput=count;count();
  $('designer-generate').onclick=()=>{
    const seed=bio.value.trim().replace(/\s+/g,' ').replace(/[.!?,;:]+$/,'').slice(0,170);
    const roleIndex=form.elements.role.selectedIndex;
    bio.value=(tr('{tools} kitabın tonuna göre kullanır. ',{tools:tr(notes[roleIndex])})+
      (seed?tr('Çalışmalarında şu ilgi alanlarından beslenir: ')+seed+'. ':'')+
      tr('Kapakta tek bir güçlü fikir kurar ve başlığın okunurluğunu gözetir.')).slice(0,400);
    count();
  };
  $('designer-dialog').showModal();
}
$('designer-close').onclick=()=>$('designer-dialog').close();
$('new-designer').onsubmit=e=>{
  e.preventDefault();if(working||runningAgent){toast(tr('Üretim tamamlanınca tekrar dene.'));return;}
  if(custom().length>=12)return;
  const data=new FormData(e.currentTarget),name=String(data.get('name')).trim(),bio=String(data.get('bio')).trim();
  const color=data.get('color');
  if(!name||!bio||!designerColors.some(entry=>entry[0]===color))return;
  const person={id:'custom-'+crypto.randomUUID(),name,bio,role:String(data.get('role')),color};
  prefs.custom=[...custom(),person];people[person.id]=roster().at(-1);
  localStorage.setItem(key+'-preferences',JSON.stringify(prefs));
  $('designer-dialog').close();renderSettings();renderTeam();renderPanel();renderChat();
};
function feedbackCard(item){
  if(state.feedback?.skipped)return node('p',tr('Puanlama atlandı.'),'muted');
  if(state.feedback)return node('p',tr('Kapak puanın kaydedildi.'),'muted');
  const form=node('form',tr(''),'author-feedback');
  form.append(node('h3',tr('Bu kapağı değerlendir')),
    node('p',people[item.id][1]+' · '+tr('İsteğe bağlı'),'muted'));
  const criteria=[
    ['fit',tr('Kapak kitabın havasını ne kadar iyi yansıtıyor?'),tr('Hiç yansıtmıyor'),tr('Tam yansıtıyor')],
    ['legibility',tr('Küçük görselde başlığı ne kadar kolay okuyorsun?'),tr('Çok zor'),tr('Çok kolay')],
    ['interest',tr('Bu kapağı rafta görsen kitabı eline almak ister miydin?'),tr('Kesinlikle hayır'),tr('Kesinlikle evet')],
  ];
  const draft=ratingDrafts.get(item)||{};
  ratingDrafts.set(item,draft);
  const submit=node('button',tr('Puanı kaydet'),'primary');
  const refresh=()=>{submit.disabled=criteria.some(([id])=>!draft[id]);};
  for(const [id,question,low,high] of criteria){
    const field=node('fieldset',tr(''),'rating-field'),scale=node('div','','rating-scale');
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
  feedbackActions.append(button(tr('Atla'),()=>{state.feedback={skipped:true};update();}),submit);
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
    ratingQueue.push({id:crypto.randomUUID(),designer:item.id,model:item.model,promptVersion:item.design?.promptVersion||promptVersion,ratings});
    localStorage.setItem(key+'-rating-queue',JSON.stringify(ratingQueue));update();
  };
  return form;
}
function renderRatingStatus(){
  const root=$('rating-sync-status');if(!root)return;
  $('sharing-preview').textContent=ratingQueue.length?tr('{count} değerlendirme gönderilmeyi bekliyor.',{count:ratingQueue.length}):tr('Değerlendirmeler bu cihazda saklanır.');
  root.replaceChildren(node('p',tr('{count} kapak değerlendirmesi bu tarayıcıda gönderilmeyi bekliyor.',{count:ratingQueue.length})),
    node('small',tr('Benchmark kapaklarına verdiğin kişisel puanlar yereldir. GitHub’a gönderilmez.'),'muted'));
  if(ratingReceipts.length){const latest=ratingReceipts[0];root.append(link(tr('Son yayımlanan puan paketi · ')+latest.count,latest.url));}
  else root.append(node('small',tr('Bu tarayıcıda kayıtlı GitHub yayın makbuzu yok.'),'muted'));
}
function evaluation(){
  return JSON.stringify({analyst:state.analysis?{summary:state.analysis.summary,assessment:state.analysis.handoff}:null,
    author:state.feedback,interaction:results.filter(r=>r.rating).map(r=>({rating:r.rating,model:r.model}))},null,2);
}
function exportMode(){
  const images=$('export-form').elements.scope.value==='images';
  $('export-github').disabled=images||prefs.githubLock!==false||$('github-lock').checked||!serverProviders.github||!ratingQueue.length;
  $('export-note').textContent=images?tr('Görseller yerel HTML dosyasına eklenir.'):tr('{count} değerlendirme toplu gönderim için bekliyor.',{count:ratingQueue.length});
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
  if(control.disabled||prefs.githubLock!==false||$('github-lock').checked||!serverProviders.github)return;
  const batch=ratingQueue.slice(0,75);
  if(!batch.length)return;
  const choice=await modalConfirm(tr('GitHub’a gönder'),
    tr('{count} değerlendirme, herkese açık asilkandemirer/coversay deposunda bir GitHub kaydı olarak yayımlanacak.',{count:batch.length}),
    tr('Yayımla'));
  if(choice!=='yes'||prefs.githubLock!==false||$('github-lock').checked||!serverProviders.github)return;
  control.disabled=true;
  try{
    const published=await post('/api/workspace/export',{githubAllowed:true,summary:JSON.stringify({version:1,ratings:batch},null,2)},{});
    const sent=new Set(batch.map(entry=>entry.id));
    ratingQueue=ratingQueue.filter(entry=>!sent.has(entry.id));
    localStorage.setItem(key+'-rating-queue',JSON.stringify(ratingQueue));
    ratingReceipts.unshift({url:published.url,count:batch.length,publishedAt:new Date().toISOString()});
    ratingReceipts=ratingReceipts.slice(0,30);localStorage.setItem(key+'-rating-receipts',JSON.stringify(ratingReceipts));
    renderRatingStatus();exportMode();
    if(published.url)$('export-note').append(' ',link(tr('Issue’yu aç'),published.url));
  }catch(error){exportMode();$('export-note').textContent=error.message;}
};

localize();renderSettings();render();void initializeArchive();void loadVersion();
$('voice-waveform').replaceChildren(...Array.from({length:24},()=>node('span')));
voice=createVoiceInput({button:$('voice-input'),input:$('message'),status:$('voice-status'),cancel:$('voice-cancel'),hint:$('voice-hint'),waveform:$('voice-waveform'),onState:refreshComposer,language:()=>prefs.language==='en'?'en-US':'tr-TR',openAIConnected:()=>connections().openai,credential:()=>keys.openai,icon,tr,onChange:()=>{$('message').dispatchEvent(new Event('input'));}});
void loadCapabilities();
activate(views.includes(location.hash.slice(1))?location.hash.slice(1):'work');
fetch('/benchmark.json').then(response=>{
  if(!response.ok)throw new Error();
  return response.json();
}).then(rows=>{
  catalog=rows;
  if(state.stage==='approval'&&!state.livePlan)prepare();
  update();renderCatalog();
}).catch(()=>{$('count').textContent=tr('Benchmark yüklenemedi.');});

async function initializeArchive(){
  try{
    const remote=await archive.call('/api/archive');
    const candidates=[state,...projects].filter(project=>project.brief||project.messages?.length);
    for(const project of candidates){
      identify(project);const existing=remote.projects.find(row=>row.id===project.id||row.title===project.title&&row.brief===project.brief);
      if(existing){project.id=existing.id;if(!project.updatedAt||new Date(existing.updatedAt)>new Date(project.updatedAt)){if(project===state)state=existing;Object.assign(project,existing);continue;}}
      await archive.call('/api/archive/project',{project});
    }
    const roundKeys=await resultStore('readonly',store=>store.getAllKeys()).catch(()=>[]),migrated=read(key+'-migrated-rounds',{});
    for(const id of roundKeys){
      const items=await resultStore('readonly',store=>store.get(id));
      if(!items?.length)continue;
      const signature=JSON.stringify(items.map(item=>[item.id,item.model,item.image?.length||0,item.error?1:0]));if(migrated[id]===signature)continue;
      const owner=candidates.find(project=>project.roundId===id);
      for(const item of items)await archive.saveRound({id:String(id),project:owner?identify(owner):undefined,title:owner?.title||tr('Kurtarılan kapaklar'),items:[item]});migrated[id]=signature;localStorage.setItem(key+'-migrated-rounds',JSON.stringify(migrated));
    }
    const synced=await archive.call('/api/archive');
    if(!state.brief&&!state.messages.length&&synced.projects.length)state=synced.projects[0];
    projects=synced.projects.filter(project=>project.id!==state.id);
    if(synced.preferences)prefs=migrateModelSettings(synced.preferences);
    else await archive.call('/api/archive/preferences',{preferences:prefs});
    archiveReady=true;identify(state);save();
    localStorage.setItem(key+'-projects',JSON.stringify(projects));
    for(const person of custom())people[person.id]=roster().find(row=>row[0]===person.id);
    localize();renderSettings();render();await restoreResults(state);
  }catch(error){archiveReady=true;$('archive-status').textContent=tr('Arşiv açılamadı. Tarayıcıdaki kopyan korunuyor.');}
}
async function openRoundHistory(){
  activate('archive');const body=$('archive-gallery');body.replaceChildren();
  try{
    await archive.flush();const data=await archive.call('/api/archive/gallery');
    $('archive-count').textContent=tr('{count} kapak',{count:data.rounds.reduce((sum,round)=>sum+round.images.length,0)});
    if(!data.rounds.length)body.append(node('p',tr('Üretilen kapaklar burada saklanacak.'),'muted'));
    for(const round of data.rounds){
      const section=node('section','','archive-round'),heading=node('header');
      heading.append(node('h3',round.title||tr('Kurtarılan kapaklar')),node('small',tr('Arşiv tarihi: {date}',{date:new Date(round.created_at).toLocaleDateString(prefs.language==='en'?'en-GB':'tr-TR')})));
      if(round.project_id)heading.append(button(tr('Sohbeti aç'),()=>{const owner=[state,...projects].find(project=>project.id===round.project_id);if(owner){if(owner!==state){stashCurrent();projects=projects.filter(project=>project.id!==owner.id);state=owner;results=[];update();void restoreResults(state);}activate('work');}},'quiet-button'));
      const gallery=node('div','','archive-covers');for(const image of round.images){
        const figure=node('figure'),preview=button('',()=>openArchivedImage(image),'archive-cover'),img=node('img');img.loading='lazy';img.src='/api/archive/image/'+image.id;img.alt=(people[image.designer]?.[1]||image.designer)+' · '+image.model;preview.append(img);
        const caption=node('figcaption');caption.append(node('span',people[image.designer]?.[1]||image.designer),node('small',image.model));figure.append(preview,caption);gallery.append(figure);
      }
      section.append(heading,gallery);body.append(section);
    }
  }catch(error){body.append(node('p',tr(error.message)));}
}
function openArchivedImage(image){
  const dialog=node('dialog'),frame=node('div','','modal-frame archive-lightbox'),body=node('div','','modal-body'),footer=node('footer','','modal-footer'),img=node('img');
  const source='/api/archive/image/'+image.id;img.src=source;img.alt=people[image.designer]?.[1]||image.designer;body.append(img);footer.append(node('small',image.model),button(tr('İndir'),()=>download(source,image.designer+'-'+image.model+'.'+(image.mime==='image/jpeg'?'jpg':'png'))));
  frame.append(modalHeader(dialog,node('h2',people[image.designer]?.[1]||image.designer)),body,footer);dialog.append(frame);document.body.append(dialog);dialog.addEventListener('close',()=>dialog.remove(),{once:true});dialog.showModal();
}
$('round-history').onclick=openRoundHistory;
$('archive-status').onclick=()=>{void archive.flush().catch(()=>{});};
$('backup-archive').onclick=()=>download('/api/archive/export','coversay-archive.json');
window.addEventListener('pagehide',()=>{void archive.flush().catch(()=>{});});

function selectSetting(section){
  section=['data','releases'].includes(section)?'general':section;settingSection=section;
  for(const panel of document.querySelectorAll('[data-setting]'))panel.hidden=panel.dataset.setting!==section;
  for(const button of document.querySelectorAll('[data-setting-target]'))button.setAttribute('aria-current',String(button.dataset.settingTarget===section));
}
for(const button of document.querySelectorAll('[data-setting-target]'))button.onclick=()=>selectSetting(button.dataset.settingTarget);
selectSetting(settingSection);
async function loadReleases(){try{const response=await fetch('/api/releases');const data=await response.json();$('release-preview').textContent=data.releases[0]?.notes[prefs.language==='en'?'en':'tr']?.[0]||'';$('release-history').replaceChildren(...data.releases.map(release=>{
 const entry=node('article','','release-note');entry.append(node('h4','v'+release.version),node('time',new Date(release.date+'T12:00:00').toLocaleDateString(prefs.language==='en'?'en-GB':'tr-TR')));
 const list=node('ul');for(const text of release.notes[prefs.language==='en'?'en':'tr'])list.append(node('li',text));entry.append(list);return entry;
}));}catch{$('release-history').textContent=tr('Sürüm notları yüklenemedi.');}}
void loadReleases();

function openAPIGuide(){
  const dialog=node('dialog'),frame=node('div','','modal-frame api-guide'),body=node('div','','modal-body'),footer=node('footer','','modal-footer');
  frame.append(modalHeader(dialog,node('h2',tr('İlk API bağlantın'))),body,footer);dialog.append(frame);document.body.append(dialog);dialog.addEventListener('close',()=>dialog.remove(),{once:true});
  const choices=[['openai','OpenAI','Metin, görsel ve ses','https://platform.openai.com/api-keys'],['google','Google AI Studio','Metin ve görsel','https://aistudio.google.com/api-keys'],['anthropic','Anthropic','Metin','https://platform.claude.com/settings/keys'],['xai','xAI','Metin','https://console.x.ai/']];
  let selected='openai';
  function draw(){
    body.replaceChildren(node('p',tr('Bir sağlayıcı seç. Kendi hesabındaki anahtarı bağladığında CoverSay o hesaptaki modelleri kullanır.'),'setting-description'));
    const tabs=node('div','','provider-guide-tabs');for(const [id,name] of choices){const tab=button(name,()=>{selected=id;draw();});tab.setAttribute('aria-pressed',String(selected===id));tabs.append(tab);}body.append(tabs);
    const [id,name,capabilities,url]=choices.find(row=>row[0]===selected),steps=node('ol','','setup-steps');
    const first=node('li');first.append(node('strong',tr('Sağlayıcı hesabını aç')),node('p',tr('API kullanımı sağlayıcının hesabında ücretlendirilir.')),link(tr('{provider} anahtar sayfasını aç',{provider:name}),url));
    const second=node('li');second.append(node('strong',tr('Yeni bir API anahtarı oluştur')),node('p',tr('Anahtarı kopyala. Bazı sağlayıcılar anahtarı yalnızca oluşturulduğu anda gösterir.')));
    const third=node('li');third.append(node('strong',tr('CoverSay’e bağla')),node('p',tr('Aşağıdaki düğmeden anahtarını ekle. Bağlantı testi yalnızca seçtiğin sağlayıcıya gider.')));
    const fourth=node('li');fourth.append(node('strong',tr('Modellerini seç')),node('p',tr('Bağlantı doğrulandıktan sonra Modeller bölümünden metin ve görsel modellerini seçebilirsin. Kapak üretmeden önce senden ayrıca onay isteriz.')));
    steps.append(first,second,third,fourth);body.append(node('small',name+' · '+tr(capabilities),'muted'),steps);
    footer.replaceChildren(button(tr('Daha sonra'),()=>dialog.close()),button(tr('Anahtarımı ekleyeyim'),()=>{dialog.close();activate('settings');selectSetting('connections');openConnection(id);},'primary'));
  }
  draw();dialog.showModal();
}
$('api-guide').onclick=openAPIGuide;
setInterval(async()=>{if(document.hidden||!catalog.some(book=>['queued','analyzing'].includes(book.analysis?.status)||book.analysis?.status==='waiting-connection'&&Object.values(connections()).some(Boolean)))return;try{const response=await fetch('/benchmark.json');if(response.ok){catalog=await response.json();if(!$('benchmark').hidden)renderCatalog();}}catch{}},4000);
