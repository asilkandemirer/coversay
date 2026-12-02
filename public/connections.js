export function detectKeyProvider(value){
  const key=String(value||'').trim();
  if(/^sk-ant-/.test(key))return 'anthropic';
  if(/^xai-/.test(key))return 'xai';
  if(/^AIza/.test(key))return 'google';
  if(/^(github_pat_|ghp_|gho_)/.test(key))return 'github';
  if(/^sk-/.test(key))return 'openai';
  return '';
}
export function connectionModels(rows,connections,statuses){
  return rows.filter(([id,,provider])=>connections[provider]&&statuses[provider]?.status==='verified'&&
    (!Array.isArray(statuses[provider].models)||statuses[provider].models.includes(id)));
}
