import {DatabaseSync} from 'node:sqlite';
import {mkdirSync,chmodSync} from 'node:fs';
import {homedir} from 'node:os';
import {join,dirname} from 'node:path';
import {randomUUID,createHash} from 'node:crypto';

export const dataDirectory=()=>process.env.COVERSAY_DATA_DIR||join(homedir(),'Library','Application Support','CoverSay');
const safeId=value=>typeof value==='string'&&/^[a-zA-Z0-9_-]{1,100}$/.test(value);
export class ArchiveError extends Error{}
export function createArchiveStore(file=join(dataDirectory(),'archive.sqlite')){
  if(file!==':memory:'){mkdirSync(dirname(file),{recursive:true,mode:0o700});}
  const db=new DatabaseSync(file);if(file!==':memory:')chmodSync(file,0o600);
  db.exec(`PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;
    CREATE TABLE IF NOT EXISTS projects(id TEXT PRIMARY KEY,title TEXT NOT NULL,state TEXT NOT NULL,updated_at TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS rounds(id TEXT PRIMARY KEY,project_id TEXT,title TEXT NOT NULL DEFAULT '',created_at TEXT NOT NULL, FOREIGN KEY(project_id) REFERENCES projects(id) ON DELETE SET NULL);
    CREATE TABLE IF NOT EXISTS outputs(id TEXT PRIMARY KEY,round_id TEXT NOT NULL,designer TEXT NOT NULL,model TEXT NOT NULL,mime TEXT,image BLOB,details TEXT NOT NULL,created_at TEXT NOT NULL,FOREIGN KEY(round_id) REFERENCES rounds(id) ON DELETE CASCADE);
    CREATE TABLE IF NOT EXISTS metadata(key TEXT PRIMARY KEY,value TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS assets(id TEXT PRIMARY KEY,project_id TEXT NOT NULL,mime TEXT NOT NULL,bytes BLOB NOT NULL,FOREIGN KEY(project_id) REFERENCES projects(id) ON DELETE CASCADE);
    CREATE INDEX IF NOT EXISTS round_project ON rounds(project_id);`);
  const transaction=work=>{db.exec('BEGIN IMMEDIATE');try{const result=work();db.exec('COMMIT');return result;}catch(error){db.exec('ROLLBACK');throw error;}};
  const ensureProject=project=>{
    if(!project||!safeId(project.id)||!Array.isArray(project.messages)||typeof project.brief!=='string')throw new ArchiveError('Geçerli bir çalışma gerekli.');
    // Only the project object is accepted; credentials never belong in workspace state.
    const {apiKey,keys,credentials,...state}=project;
    db.prepare('INSERT INTO projects VALUES(?,?,?,?) ON CONFLICT(id) DO UPDATE SET title=excluded.title,state=excluded.state,updated_at=excluded.updated_at')
      .run(project.id,String(project.title||'Yeni kitap').slice(0,200),JSON.stringify(state),new Date().toISOString());
    return state;
  };
  const ensureRound=(id,projectId,title='')=>{
    if(!safeId(id)||projectId&&!safeId(projectId))throw new ArchiveError('Geçerli bir üretim turu gerekli.');
    if(projectId&&!db.prepare('SELECT id FROM projects WHERE id=?').get(projectId))ensureProject({id:projectId,title,brief:'',messages:[],decisions:{},attachments:[],selected:[],stage:'complete'});
    db.prepare('INSERT INTO rounds VALUES(?,?,?,?) ON CONFLICT(id) DO UPDATE SET project_id=COALESCE(rounds.project_id,excluded.project_id),title=CASE WHEN rounds.title=\'\' THEN excluded.title ELSE rounds.title END')
      .run(id,projectId||null,String(title).slice(0,200),new Date().toISOString());
  };
  const putOutput=(round,item)=>{
    if(!item||typeof item.id!=='string'||item.id.length>100||typeof (item.model||'')!=='string')throw new ArchiveError('Geçerli bir çıktı gerekli.');
    if(item.image&&(typeof item.image!=='string'||item.image.length>48*1024*1024||!/^[a-zA-Z0-9+/=\r\n]+$/.test(item.image)))throw new ArchiveError('Görsel verisi okunamadı.');
    const {image,...details}=item;
    const model=item.model||'',identity=createHash('sha256').update(round+'|'+item.id+'|'+model).digest('hex');
    const previous=db.prepare('SELECT image FROM outputs WHERE id=?').get(identity);
    // A later failure or stale browser never replaces an image that was already saved.
    if(previous?.image&&!image)return;
    db.prepare('INSERT INTO outputs VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET image=COALESCE(excluded.image,outputs.image),mime=COALESCE(excluded.mime,outputs.mime),details=excluded.details')
      .run(identity,round,item.id,model,item.mime||'image/png',image?Buffer.from(image,'base64'):null,JSON.stringify(details),new Date().toISOString());
  };
  return {
    close:()=>db.close(),
    saveAsset:({id,project,mime,data})=>transaction(()=>{if(!safeId(id)||!['image/png','image/jpeg','image/webp'].includes(mime)||typeof data!=='string'||data.length>24*1024*1024||!/^[a-zA-Z0-9+/=]+$/.test(data))throw new ArchiveError('Görsel dosyası desteklenmiyor.');ensureProject(project);db.prepare('INSERT INTO assets VALUES(?,?,?,?) ON CONFLICT(id) DO NOTHING').run(id,project.id,mime,Buffer.from(data,'base64'));return {id};}),
    gallery:()=>db.prepare('SELECT * FROM rounds ORDER BY created_at DESC').all().map(round=>({...round,images:db.prepare('SELECT id,designer,model,mime FROM outputs WHERE round_id=? AND image IS NOT NULL ORDER BY created_at').all(round.id)})),
    image:id=>db.prepare('SELECT mime,image bytes FROM outputs WHERE id=? AND image IS NOT NULL').get(id),
    asset:id=>db.prepare('SELECT mime,bytes FROM assets WHERE id=?').get(id),
    info:()=>({projects:db.prepare('SELECT COUNT(*) n FROM projects').get().n,rounds:db.prepare('SELECT COUNT(*) n FROM rounds').get().n,images:db.prepare('SELECT COUNT(*) n FROM outputs WHERE image IS NOT NULL').get().n}),
    projects:()=>db.prepare('SELECT state FROM projects ORDER BY updated_at DESC').all().map(row=>JSON.parse(row.state)),
    saveProject:project=>transaction(()=>ensureProject(project)),
    saveRound:({id,project,projectId,title,items=[]})=>transaction(()=>{if(project)ensureProject(project);ensureRound(id,project?.id||projectId,title||project?.title);for(const item of items)putOutput(id,item);return {saved:true};}),
    saveOutput:({roundId,projectId,title,item})=>transaction(()=>{ensureRound(roundId,projectId,title);putOutput(roundId,item);}),
    rounds:projectId=>db.prepare('SELECT r.*,COUNT(o.image) image_count FROM rounds r LEFT JOIN outputs o ON o.round_id=r.id WHERE (? IS NULL OR r.project_id=?) GROUP BY r.id ORDER BY r.created_at DESC').all(projectId||null,projectId||null),
    outputs:round=>db.prepare('SELECT * FROM outputs WHERE round_id=? ORDER BY created_at').all(round).map(row=>({...JSON.parse(row.details),...(row.image?{image:Buffer.from(row.image).toString('base64'),mime:row.mime}:{})})),
    settings:()=>{const row=db.prepare("SELECT value FROM metadata WHERE key='preferences'").get();return row?JSON.parse(row.value):null;},
    saveSettings:value=>{const {keys,credentials,apiKey,...settings}=value;db.prepare("INSERT INTO metadata VALUES('preferences',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").run(JSON.stringify(settings));},
    removeProject:id=>transaction(()=>{db.prepare('DELETE FROM outputs WHERE round_id IN(SELECT id FROM rounds WHERE project_id=?)').run(id);db.prepare('DELETE FROM rounds WHERE project_id=?').run(id);db.prepare('DELETE FROM projects WHERE id=?').run(id);}),
    export:()=>({version:1,exportedAt:new Date().toISOString(),assets:db.prepare('SELECT * FROM assets').all().map(row=>({id:row.id,projectId:row.project_id,mime:row.mime,data:Buffer.from(row.bytes).toString('base64')})),projects:db.prepare('SELECT state FROM projects').all().map(row=>JSON.parse(row.state)),rounds:db.prepare('SELECT * FROM rounds').all().map(round=>({...round,items:db.prepare('SELECT * FROM outputs WHERE round_id=?').all(round.id).map(row=>({...JSON.parse(row.details),...(row.image?{image:Buffer.from(row.image).toString('base64'),mime:row.mime}:{})}))})),preferences:(()=>{const row=db.prepare("SELECT value FROM metadata WHERE key='preferences'").get();return row?JSON.parse(row.value):null;})()}),
    id:()=>randomUUID(),
  };
}
