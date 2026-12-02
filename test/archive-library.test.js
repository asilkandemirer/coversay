import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {once} from 'node:events';
import {spawn} from 'node:child_process';
import {DatabaseSync} from 'node:sqlite';
import {createArchiveStore} from '../storage.js';
import {createApp} from '../server.js';
import {createLibraryStore} from '../library.js';
import {filterLibrary,genreOf,libraryGroups} from '../public/library-view.js';

test('arşiv açılışı başka süreçteki kısa yazma kilidini bekler',async t=>{
 const directory=await mkdtemp(join(tmpdir(),'coversay-open-lock-')),file=join(directory,'archive.sqlite');
 t.after(()=>rm(directory,{recursive:true,force:true}));
 const blocker=new DatabaseSync(file);t.after(()=>blocker.close());blocker.exec('BEGIN EXCLUSIVE');
 const child=spawn(process.execPath,['--input-type=module','-e',`import {createArchiveStore} from ${JSON.stringify(new URL('../storage.js',import.meta.url).href)};console.log('opening');const store=createArchiveStore(process.argv[1]);store.saveProject({id:'waited',title:'Book',brief:'Story',messages:[]});store.close();`,file]);
 t.after(()=>{if(child.exitCode===null)child.kill();});let errors='';child.stderr.on('data',chunk=>{errors+=chunk;});
 const finished=once(child,'exit');await once(child.stdout,'data');
 await new Promise(resolve=>setTimeout(resolve,100));blocker.exec('COMMIT');
 const [status]=await finished;assert.equal(status,0,errors);
 const store=createArchiveStore(file);try{assert.equal(store.projects()[0].id,'waited');}finally{store.close();}
});

test('konuşmalar, birden fazla tur ve bütün görseller uygulama yeniden açıldığında korunur',async t=>{
 const directory=await mkdtemp(join(tmpdir(),'coversay-archive-'));t.after(()=>rm(directory,{recursive:true,force:true}));const file=join(directory,'archive.sqlite');
 let store=createArchiveStore(file);const project={id:'book-one',title:'Book',brief:'A private manuscript',messages:[{role:'user',text:'Private note'}],decisions:{},attachments:[],selected:[]};
 store.saveProject(project);store.saveRound({id:'first',projectId:project.id,items:[{id:'nell',model:'one',image:'b25l'},{id:'nell',model:'two',image:'dHdv'}]});
 store.saveRound({id:'second',projectId:project.id,items:[{id:'june',model:'one',image:'dGhyZWU='}]});
 store.saveRound({id:'first',projectId:project.id,items:[{id:'nell',model:'one',error:'stale response'}]});store.close();
 store=createArchiveStore(file);t.after(()=>store.close());assert.equal(store.projects()[0].messages[0].text,'Private note');assert.equal(store.rounds(project.id).length,2);assert.equal(store.info().images,3);assert.equal(store.outputs('first')[0].image,'b25l');
 const backup=store.export();assert.equal(backup.rounds.length,2);assert.ok(backup.rounds.every(round=>round.items.length));
});
test('arşiv aynı projeye ait ekleri saklar; silme ve özel veriler GitHub dışındadır',()=>{
 const store=createArchiveStore(':memory:');const project={id:'test',brief:'Secret story',title:'Test',messages:[]};store.saveProject(project);store.saveSettings({language:'tr',keys:{openai:'secret'},apiKey:'secret'});
 store.saveAsset({id:'asset1',project,mime:'image/png',data:'aW1n'});assert.equal(Buffer.from(store.asset('asset1').bytes).toString(),'img');assert.ok(!JSON.stringify(store.settings()).includes('secret'));
 assert.throws(()=>store.saveAsset({id:'bad',project,mime:'text/html',data:'aW1n'}));store.removeProject(project.id);assert.equal(store.asset('asset1'),undefined);store.close();
});
test('tür, teknik, yıl ve arama birlikte filtrelenir; eski kategori kodları kullanıcıya sızmaz',()=>{
 const catalog=[{id:'a',title:'Kıyı',author:'Ada',genre:'childrens-0-5',medium:'illustration',year:2025},{id:'b',title:'Gece',author:'Ada',genre:'poetry',medium:'type',year:2024}];
 assert.equal(genreOf(catalog[0]),'children-0-5');assert.equal(filterLibrary(catalog,'ada',{year:new Set(['2025']),media:new Set(['illustration'])})[0].id,'a');assert.equal(filterLibrary(catalog,'gece',{year:new Set(['2025'])}).length,0);assert.deepEqual(libraryGroups(catalog).year,[['2025','2025'],['2024','2024']]);
});
test('ilk kez bağlanan kullanıcıda kitap metadata olarak kaydedilir; anahtar yokken indirme veya model çağrısı yapılmaz',async t=>{
 const directory=await mkdtemp(join(tmpdir(),'coversay-queue-'));t.after(()=>rm(directory,{recursive:true,force:true}));const library=createLibraryStore(join(directory,'library.json'));const urls=[];
 const app=createApp({library,request:async url=>{urls.push(url);if(!url.startsWith('https://openlibrary.org/search.json'))throw new Error('Unexpected paid/download call');return Response.json({docs:[{key:'OL42W',title:'A Book',author_name:['A Writer'],cover_i:42}]});}});
 t.after(()=>app.close());app.listen(0,'127.0.0.1');await once(app,'listening');const base='http://127.0.0.1:'+app.address().port;
 await fetch(base+'/api/library/search?q=book');const response=await fetch(base+'/api/library/add',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:'ol-OL42W'})});assert.equal(response.status,201);
 for(let i=0;i<30;i++){if((await library.list())[0].analysis.status==='waiting-connection')break;await new Promise(resolve=>setTimeout(resolve,5));}
 assert.equal((await library.list())[0].analysis.status,'waiting-connection');assert.equal(urls.length,1);
});
test('sunucu tamamlanan görseli tarayıcıya yanıt vermeden kalıcı arşive yazar',async t=>{
 const store=createArchiveStore(':memory:');t.after(()=>store.close());const app=createApp({store,apiKey:'fixture',request:async()=>Response.json({data:[{b64_json:'aW1n'}]})});t.after(()=>app.close());
 app.listen(0,'127.0.0.1');await once(app,'listening');const base='http://127.0.0.1:'+app.address().port;
 const post=(path,input)=>fetch(base+'/api/workspace/'+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(input)});
 const {approval}=await (await post('approve',{projectId:'book',roundId:'round',title:'Book',brief:'A book story',decisions:{audience:'Adult',genre:'Fiction',tone:'Hope'},designers:['nell'],preferences:[]})).json();
 const response=await post('render',{approval,id:'nell'});assert.equal(response.status,200);assert.equal(store.info().images,1);assert.equal(store.outputs('round')[0].image,'aW1n');
 const archive=await (await fetch(base+'/api/archive')).json();assert.ok(Array.isArray(archive.projects));assert.equal(archive.counts.images,1);
});

test('Mac uygulamasının dinamik portunda aynı kaynaktan arşiv kaydı kabul edilir',async t=>{
 const store=createArchiveStore(':memory:');t.after(()=>store.close());const app=createApp({port:0,store});t.after(()=>app.close());app.listen(0,'127.0.0.1');await once(app,'listening');const base='http://127.0.0.1:'+app.address().port;
 const response=await fetch(base+'/api/archive/project',{method:'POST',headers:{Origin:base,'Content-Type':'application/json'},body:JSON.stringify({project:{id:'mac-book',title:'Mac book',brief:'Story',messages:[]}})});assert.equal(response.status,200);assert.equal(store.info().projects,1);
});
