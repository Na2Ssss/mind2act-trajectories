// Map the recorded validation session into the archive's shared run format.
async function read(url, compressed = false, signal) {
  let response = await fetch(url, {signal});
  // The GitHub media CDN occasionally returns a transient upstream error.
  if (signal && !signal.aborted && [502,503,504].includes(response.status)) {
    await new Promise(resolve => setTimeout(resolve, 1100));
    response = await fetch(url, {signal, cache:'reload'});
  }
  if (!response.ok) throw new Error('无法读取轨迹文件');
  if (!compressed) return response.json();
  // A static host can send .gz as either raw bytes or Content-Encoding: gzip.
  const payload = await response.blob();
  const header = new Uint8Array(await payload.slice(0, 2).arrayBuffer());
  if (header[0] === 0x1f && header[1] === 0x8b) {
    return new Response(payload.stream().pipeThrough(new DecompressionStream('gzip'))).json();
  }
  return JSON.parse(await payload.text());
}

function frameURL(encoded) {
  const bytes = Uint8Array.from(atob(encoded), character => character.charCodeAt(0));
  return URL.createObjectURL(new Blob([bytes], {type:'image/webp'}));
}

export async function loadValidationRun(key, taskList) {
  const index = await read(new URL('./data/replays.json?v=harness-20261226-1', import.meta.url));
  if (!Object.hasOwn(index,key)) throw new Error('未知轨迹');
  const harbor=/^(kimi-hexashell\/|kimi32\/|deepseek1214\/|deepseek-official\/|deepseek-dsh\/|deepseek-hexashell\/|a63\/|a62?\/cal\/|a62?\/rgbd\/|a62?\/nocal\/)/.test(key);
  const related=[];
  const entry=index[key];
  const add=(other,label)=>{
    if((entry.baselineKey || entry.baselineRun) && other!==entry.baselineKey){
      const retest=other.replace(/\/([^/]+)$/, '/retest/$1');
      if(Object.hasOwn(index,retest))other=retest;
    }
    if(other!==key && Object.hasOwn(index,other) && !related.some(r=>r.key===other)) related.push({key:other,label,score:index[other].score});
  };
  if(entry.baselineKey)add(entry.baselineKey,'复测前');
  if(entry.retestKey)add(entry.retestKey,'放宽限制复测');
  if (harbor) {
    const slug=key.split('/').pop();
    if (/^(kimi-hexashell|kimi32|deepseek1214|deepseek-official|deepseek-dsh|deepseek-hexashell)\//.test(key)) {
      add('deepseek-dsh/'+slug,'DeepSeek · dsh');
      add('deepseek-hexashell/'+slug,'DeepSeek · HexaShell');
      add('kimi-hexashell/'+slug,'Kimi · HexaShell');
      add('kimi32/'+slug,'Kimi · Codex');
      const official='deepseek-official/'+slug;
      const first='deepseek1214/'+slug;
      if(!index[official]?.retained || key!==first) add(official,'DeepSeek · Codex');
      if(!index[official]?.retained) add(first,'DeepSeek · 首批');
      add('a63/'+slug,'6.3 · RGB 加标定');
    } else if (!key.includes('/alt19/')) {
      add('a6/nocal/'+slug,'6 · 纯 RGB');
      add('a62/nocal/'+slug,'6.2 · 纯 RGB');
      if(!key.startsWith('a63/'))add('a63/nocal/'+slug,'6.3 · 纯 RGB');
      add('a6/cal/'+slug,'6 · RGB 加标定');
      add('a62/cal/'+slug,'6.2 · RGB 加标定');
    }
    if (!/^(kimi-hexashell|kimi32|deepseek1214|deepseek-official|deepseek-dsh|deepseek-hexashell)\//.test(key) && !key.includes('/alt19/')) add('a62/rgbd/'+slug,'6.2 · RGB-D');
    if (key.startsWith('a6/') || key.startsWith('a63/rgbd/') || key.startsWith('a62/rgbd/')) add('a6/rgbd/'+slug,'6 · RGB-D');
    if (key.startsWith('a6/rgbd/') || key.startsWith('a62/rgbd/')) add('a63/rgbd/'+slug,'6.3 · RGB-D');
    add('a63/'+slug,'6.3 · RGB 加标定');
    if (key.startsWith('a63/')) {
      add('a63/nocal/'+slug,'6.3 · 纯 RGB');
      add('a63/rgbd/'+slug,'6.3 · RGB-D');
      add('a63/alt19/'+slug,'6.3 · 换实例复测');
    }
  } else if (key.startsWith('strict/rgb-wrist-')) {
    const hint=key.startsWith('strict/rgb-wrist-hint-');
    add(hint?key.replace('-hint-','-control-'):key.replace('-control-','-hint-'),hint?'无提示回放':'有提示回放');
  }
  const item = index[key], root = new URL('./motion/', import.meta.url).href, verifier = new URL('./reports/'+key+'.json', import.meta.url).href;
  // Older recordings are on Pages. Larger releases pin their media to a Git commit.
  const media = item.media ? 'https://raw.githubusercontent.com/Na2Ssss/mind2act-trajectories/'+item.media+'/results/motion/' : root;
  const observations = media+'replay/'+key+'.json.gz';
  let preview = false;
  async function loadTrace() {
    if (!item.media) return read(observations,true);
    const controller = new AbortController();
    const timeout = setTimeout(()=>controller.abort(),8000);
    try {
      return await read(observations,true,controller.signal);
    } catch {
      preview = true;
      return read(root+'preview/'+key+'.json.gz',true);
    } finally {
      clearTimeout(timeout);
    }
  }
  const [trace, detail, report] = await Promise.all([
    loadTrace(), read(root+'detail/'+key+'.json.gz',true), read(verifier)
  ]);
  const task = taskList.find(t => t.task===item.task);
  const frames = trace.frames.map(frameURL);
  const cleanup = () => frames.forEach(URL.revokeObjectURL);
  try {
    const logs = new Map(detail.steps.map(step => [step.id,step]));
    const steps = trace.steps.map(([id,ms,source,names,images]) => {
      const step = logs.get(id);
      if (!step || names.length!==step.calls.length) throw new Error('逐步记录不匹配');
      const kinds = new Set(step.kinds);
      if (images.length && !item.reference) kinds.add('observe');
      return {...step,source,t:ms/1000,images:item.reference?[]:images.map(i=>frames[i]),references:item.reference?images.map(i=>frames[i]):[],kinds:[...kinds],error:kinds.has('error')};
    });
    const attempts = Object.entries(detail.attempts).map(([n,clip])=>({
      number:Number(n),clock:{hz:120,ticks:clip.ticks,videoHz:clip.video_hz,batches:clip.batches,presses:clip.presses},
      videos:(clip.cameras||['head','left_wrist','right_wrist']).map(camera=>({camera,src:media+'camera/'+key+'/'+n+'/'+camera+'.mp4'}))
    }));
    const selected = attempts.find(a=>a.number===detail.selected);
    if (!selected) throw new Error('找不到计分尝试');
    return {id:'validation-log/'+key,trial:report.case_id,task:item.task,title:task?.title||item.task,suite:task?.suite||'',
      difficulty:item.level,model:item.model||'6.2 Astra',condition:item.condition,requests:item.requests,archiveTab:item.tab,
      instruction:steps.find(s=>s.source==='user')?.message||'',started_at:detail.started_at,wall_s:detail.wall_s,
      physics_s:report.ticks==null?null:report.ticks/120,physics_budget_s:detail.physics_limit_ticks==null?null:detail.physics_limit_ticks/120,
      score:item.score,status:item.score>=100?'success':item.score>0?'partial':'unsolved',primary:true,termination:report.termination,
      related,preview,reference:item.reference,readImage:item.read_image,baselineRun:item.baselineRun,baselineScore:item.baselineScore,
      endLabel:harbor ? ((report.padded_idle_step?'达到 30 分钟时限 · 未发运动指令':report.timeout?'达到 30 分钟时限':({completed:item.score===100?'任务完成':'环境结束',policy_stop:'Agent 主动结束',task_failure:'任务失败',physics_budget:'物理时限结束'}[report.termination]||report.termination))+' · SDK '+report.sdk) : null,
      step_count:steps.length,tool_calls:steps.reduce((n,s)=>n+s.calls.length,0),image_count:steps.reduce((n,s)=>n+s.images.length,0),
      error_steps:steps.filter(s=>s.error).map(s=>s.id),components:report.score_components,steps,
      attempts,selectedAttempt:detail.selected,videos:selected.videos,clock:selected.clock,cleanup,
      downloads:{trajectory:root+'detail/'+key+'.json.gz',observations,verifier,...(harbor?{events:root+'events/'+key+'.jsonl.gz'}:{actions:root+key+'.jsonl.gz'})}};
  } catch (error) {cleanup();throw error;}
}
