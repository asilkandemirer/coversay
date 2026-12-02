export function createArchiveClient({request=fetch,onStatus=()=>{}}={}){
  let queue=Promise.resolve();
  const pending=new Map();let timer;
  const call=async(path,data)=>{const response=await request(path,data===undefined?{}:{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});const result=await response.json();if(!response.ok)throw new Error(result.error||'Arşiv kaydedilemedi.');return result;};
  const flush=()=>{
    clearTimeout(timer);const entries=[...pending.values()];pending.clear();
    if(!entries.length)return queue;
    onStatus('saving');
    queue=queue.catch(()=>{}).then(async()=>{
      for(const project of entries)await call('/api/archive/project',{project});onStatus('saved');
    }).catch(error=>{for(const project of entries)if(!pending.has(project.id))pending.set(project.id,project);onStatus('error',error);throw error;});
    queue.catch(()=>{});return queue;
  };
  return {
    call,flush,
    enqueue(project){if(!project.brief&&!project.messages?.length&&!project.attachments?.length)return;pending.set(project.id,structuredClone(project));clearTimeout(timer);timer=setTimeout(()=>{void flush().catch(()=>{});},250);},
    round:round=>call('/api/archive/round/'+encodeURIComponent(round)),
    saveRound:round=>call('/api/archive/round',round),
  };
}
