import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {readFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';

const execute=promisify(execFile);
export class UpdateError extends Error {}

export function createUpdater({directory=new URL('.',import.meta.url),expectedRemote='https://github.com/asilkandemirer/coversay.git',desktop=process.env.COVERSAY_DESKTOP==='1',request=fetch}={}){
  const cwd=directory instanceof URL?fileURLToPath(directory):directory;
  const git=async(...args)=>(await execute('git',args,{cwd,timeout:45000,maxBuffer:1024*1024,
    env:{...process.env,GIT_TERMINAL_PROMPT:'0',GIT_OPTIONAL_LOCKS:'0'}})).stdout.trim();
  let pending=null,busy=false,restartRequired=false;
  // The running version is captured before updating files on disk.
  const packageAtStart=readFile(resolve(cwd,'package.json'),'utf8').then(JSON.parse);
  const local=async()=>{
    const pkg=await packageAtStart;
    if(desktop){let build={};try{build=JSON.parse(await readFile(resolve(cwd,'build-info.json'),'utf8'));}catch{}return {version:pkg.version,commit:build.commit||null,desktop:true,gitAvailable:false,dirty:false,restartRequired};}
    try{
      const [head,branch,changes]=await Promise.all([git('rev-parse','HEAD'),git('branch','--show-current'),git('status','--porcelain')]);
      return {version:pkg.version,commit:head.slice(0,8),branch,dirty:Boolean(changes),restartRequired};
    }catch{return {version:pkg.version,commit:null,branch:null,dirty:false,gitAvailable:false,restartRequired};}
  };
  const assertOrigin=async()=>{
    const origin=await git('remote','get-url','origin');
    const accepted=expectedRemote==='https://github.com/asilkandemirer/coversay.git'
      ?[expectedRemote,'https://github.com/asilkandemirer/coversay','git@github.com:asilkandemirer/coversay.git']:[expectedRemote];
    if(!accepted.includes(origin))throw new UpdateError('Güncelleme kaynağı asilkandemirer/coversay olmalı.');
  };
  const assertCheckout=async()=>{
    await assertOrigin();
    if(await git('branch','--show-current')!=='main')throw new UpdateError('Otomatik güncelleme yalnızca main dalında çalışır. Geliştirme dalını korumak için durduruldu.');
    if(await git('status','--porcelain'))throw new UpdateError('Yerel değişiklikler var. Güncellemeden önce bunları kaydet veya commit et.');
    return git('rev-parse','HEAD');
  };
  const exclusive=async work=>{
    if(busy)throw new UpdateError('Bir güncelleme işlemi zaten sürüyor.');
    busy=true;
    try{return await work();}finally{busy=false;}
  };
  return {
    local,
    check:()=>exclusive(async()=>{
      pending=null;
      if(desktop){const response=await request('https://api.github.com/repos/asilkandemirer/coversay/releases/latest',{headers:{Accept:'application/vnd.github+json'},signal:AbortSignal.timeout(15000)});if(response.status===404)return {...await local(),available:false,reason:'Yayımlanmış Mac sürümü yok.'};if(!response.ok)throw new UpdateError('GitHub sorgusu tamamlanamadı.');const release=await response.json(),asset=release.assets?.find(asset=>asset.name.endsWith('-universal.dmg')),current=(await packageAtStart).version,target=String(release.tag_name).replace(/^v/,'');const newer=target.split('.').reduce((value,part,index)=>value||Math.sign(Number(part)-Number(current.split('.')[index]||0)),0)>0;return {...await local(),available:newer&&Boolean(asset),canApply:false,targetVersion:target,releaseURL:release.html_url,downloadURL:asset?.browser_download_url};}
      await assertOrigin();
      const head=await git('rev-parse','HEAD');
      await git('fetch','--no-tags','origin','main');
      const target=await git('rev-parse','FETCH_HEAD');
      const status=await local();
      const pkg=JSON.parse(await git('show',target+':package.json'));
      if(target===head)return {...status,available:false,targetVersion:pkg.version,
        reason:status.dirty?'GitHub commit’i aynı; yerel değişikliklerin henüz yayımlanmadı.':''};
      try{
        await git('merge-base','--is-ancestor',target,head);
        return {...status,available:false,targetVersion:pkg.version,reason:'Yerel commit GitHub’dan ileride. Yüklenecek yeni commit yok.'};
      }catch{ /* An upstream descendant or divergent history is evaluated below. */ }
      let forward=true;
      try{await git('merge-base','--is-ancestor',head,target);}catch{forward=false;}
      const changes=await git('log','--format=%h %s','--max-count=12',head+'..'+target);
      const canApply=status.branch==='main'&&!status.dirty&&forward;
      if(canApply)pending={head,target,token:randomUUID(),expires:Date.now()+600000};
      const reason=status.dirty?'Yerel değişiklikler var. Önce bunları kaydet veya commit et.':status.branch!=='main'?'Geliştirme dalındasın. Otomatik güncelleme yalnızca main dalında uygulanır.':!forward?'Geçmiş ayrışmış. Otomatik birleştirme yapılmaz.':'';
      return {...status,available:true,canApply,reason,targetVersion:pkg.version,target:target.slice(0,8),changes,token:pending?.token};
    }),
    apply:token=>exclusive(async()=>{
      if(!pending||pending.token!==token||pending.expires<Date.now())throw new UpdateError('Önce güncellemeyi yeniden sorgula.');
      const head=await assertCheckout();
      if(head!==pending.head)throw new UpdateError('Çalışma kopyası değişti. Güncellemeyi yeniden sorgula.');
      const target=pending.target;
      // Only the commit reviewed by the user is applied. Never reset, stash or force.
      await git('-c','core.hooksPath=/dev/null','merge','--ff-only','--no-edit',target);
      pending=null;restartRequired=true;
      return {...await local(),updated:true,restartRequired:true};
    }),
  };
}
