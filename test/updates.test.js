import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {createUpdater} from '../updates.js';
const execute=promisify(execFile);
const git=async(cwd,...args)=>(await execute('git',args,{cwd})).stdout.trim();
async function fixture(t){
  const dir=await mkdtemp(join(tmpdir(),'coversay-update-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const origin=join(dir,'origin.git'),seed=join(dir,'seed'),local=join(dir,'local');
  await git(dir,'init','--bare',origin);
  await git(dir,'init','-b','main',seed);
  await git(seed,'config','user.name','Update Test');await git(seed,'config','user.email','update@example.invalid');
  const commit=async version=>{
    await writeFile(join(seed,'package.json'),JSON.stringify({version}));
    await git(seed,'add','package.json');await git(seed,'commit','-m','Version '+version);
  };
  await commit('0.2.0');await git(seed,'remote','add','origin',origin);await git(seed,'push','origin','main');
  await git(dir,'clone','-b','main',origin,local);
  const updater=createUpdater({directory:local,expectedRemote:origin});
  const publish=async version=>{await commit(version);await git(seed,'push','origin','main');};
  return {local,seed,origin,publish,updater};
}
test('güncelleme sorgusu salt okur; yalnızca incelenen commit uygulanır ve yeniden başlatma istenir',async t=>{
  const f=await fixture(t);
  assert.equal((await f.updater.check()).available,false);
  await f.publish('0.3.0');
  const checked=await f.updater.check();
  assert.equal(checked.canApply,true);assert.equal(checked.targetVersion,'0.3.0');
  assert.equal(JSON.parse(await readFile(join(f.local,'package.json'),'utf8')).version,'0.2.0');
  await assert.rejects(f.updater.apply('wrong-token'));
  // A later upstream release cannot replace what was reviewed.
  await f.publish('0.4.0');
  const applied=await f.updater.apply(checked.token);
  assert.equal(applied.restartRequired,true);assert.equal(applied.version,'0.2.0');
  assert.equal(JSON.parse(await readFile(join(f.local,'package.json'),'utf8')).version,'0.3.0');
  await assert.rejects(f.updater.apply(checked.token));
});
test('sorgudan sonra oluşan yerel değişiklikler korunur',async t=>{
  const f=await fixture(t);await f.publish('0.3.0');const checked=await f.updater.check();
  await writeFile(join(f.local,'notes.txt'),'keep my work');
  await assert.rejects(f.updater.apply(checked.token),/Yerel değişiklikler/);
  assert.equal(await readFile(join(f.local,'notes.txt'),'utf8'),'keep my work');
  assert.equal(JSON.parse(await readFile(join(f.local,'package.json'),'utf8')).version,'0.2.0');
  const dirty=await f.updater.check();assert.equal(dirty.canApply,false);assert.equal(dirty.token,undefined);
});
test('geliştirme dalı ve ayrışmış geçmiş otomatik güncellenmez; farklı uzak kaynak reddedilir',async t=>{
  const f=await fixture(t);await f.publish('0.3.0');
  await git(f.local,'switch','-c','codex/work');
  assert.equal((await f.updater.check()).canApply,false);
  await git(f.local,'switch','main');
  await git(f.local,'config','user.name','Update Test');await git(f.local,'config','user.email','update@example.invalid');
  await writeFile(join(f.local,'local.txt'),'local commit');await git(f.local,'add','local.txt');await git(f.local,'commit','-m','Local work');
  const diverged=await f.updater.check();assert.equal(diverged.canApply,false);assert.match(diverged.reason,/ayrışmış/);
  await git(f.local,'remote','set-url','origin','https://example.invalid/other.git');
  await assert.rejects(f.updater.check(),/Güncelleme kaynağı/);
});
