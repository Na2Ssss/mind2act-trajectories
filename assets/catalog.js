window.isOriginal = new URLSearchParams(location.search).get('scores') === 'original';
if (window.isOriginal) window.M2A_CATALOG = window.M2A_BASELINE;
// Both the archive and results page link to the same per-condition datasets.
window.trajectoryIndex = (base, current = '') => {
  const original = window.isOriginal;
  const mode = original ? '?scores=original' : '';
  const switchTo = (asOriginal, text) => `<a href="${location.pathname}${asOriginal?'?scores=original':''}#catalog"${original===asOriginal?' aria-current="true"':''}>${text}</a>`;
  const scores = window.M2A_CATALOG;
  const otherArchive = 'https://mind2act-protocol-trajectories-20261117.na2ss.chatgpt.site/results/';
  const cameras = ['纯 RGB','RGB + 内外参','RGB-D + 内外参'];
  const models = [
    ['6 Astra',       '6-rgb', 'astra6-cal', 'astra6-rgbd'],
    ['6.2 Astra',     '62-rgb', 'astra62-cal', 'validation'],
    ['6.3 Astra',     'astra63-nocal', 'astra63', 'astra63-rgbd']
  ];
  const selected = id => current === id ? ' aria-current="page"' : '';
  // A shared 0–100 scale keeps the colors comparable across all three models.
  const palette = ['#f0f8f6','#c8eae3','#80cbbd','#16766b','#083d42'];
  function scoreTint(score) {
    const t = Math.max(0, Math.min(100,score)) / 25;
    const i = Math.min(palette.length - 2, Math.floor(t));
    const fraction = t - i;
    const rgb = [1,3,5].map(offset => {
      const channel = color => parseInt(color.slice(offset,offset+2),16);
      return Math.round(channel(palette[i]) * (1 - fraction) + channel(palette[i+1]) * fraction);
    });
    return 'rgb('+rgb.join(',')+')';
  }
  function cell(id, name, camera) {
    if (!id) return '<td><span class="catalog-empty">未评测</span></td>';
    const r = scores[id], pending = r.weighted == null;
    const top = pending ? r.total + '/90' : r.weighted.toFixed(2);
    const bottom = pending ? '已出分 · '+r.full+' 满分' : '满分 '+r.full+'/'+r.total;
    const mixed = id==='validation' && r.harbor>0 && r.harbor<r.total;
    const diff = pending || original ? 0 : +(r.weighted - window.M2A_BASELINE[id].weighted).toFixed(2);
    const change = diff ? (diff>0?'+':'') + diff.toFixed(2) : '';
    const label = name+' '+camera+' '+top+(pending?' 已出分，'+r.full+' 满分':' 分，'+bottom)+(change?'，较原成绩 '+change:'')+(mixed?'，原版与 Harbor 混合计分':'');
    const tone = pending ? ' catalog-active' : r.weighted >= 68 ? ' catalog-deep' : '';
    const tint = pending ? '' : ` style="--cell:${scoreTint(r.weighted)}"`;
    return `<td><a class="catalog-hit${tone}"${tint} href="${base}${mode}#${id}" aria-label="${label}"${selected(id)}>
      <b>${pending?'<i></i>':''}${top}</b><small>${bottom}${mixed?' *':''}</small>${change?`<em>${change}</em>`:''}<span aria-hidden="true">↗</span></a></td>`;
  }
  const rows=models.map(([name,...ids])=>
    `<tr><th scope="row">${name}</th>${ids.map((id,i)=>cell(id,name,cameras[i])).join('')}</tr>`
  ).join('');
  const others=[
    ['DeepSeek · Codex','官方 API · 70/90','#deepseek-official'],
    ['DeepSeek · dsh','54/90 已出分 · 30 满分','#deepseek-dsh'],
    ['DeepSeek · HexaShell','54/90 已出分 · 29 满分','#deepseek-hexashell'],
    ['DeepSeek · 首批','9.40 分 · 55/90','#deepseek1214'],
    ['Kimi · HexaShell','34.20 分 · 90/90 · 35 满分','#kimi-hexashell'],
    ['Kimi · Codex','15.33 分 · 53/90','#kimi32'],
    ['Qwen3.8-27B','90 条本地回放','#qwen38'],
    ['Gemini Neon','验证集回放','#neon'],
    ['DeepSeek','M2 Easy · API',otherArchive+'deepseek/m2-easy.html'],
    ['Qwen3.8-27B','M2 Easy · API',otherArchive+'qwen/m2-easy.html'],
    ['Gemini Argon','官方参照','#official']
  ];
  const links = [
    ['CP04 · 三种模式回放','cp04/'],['换实例复测 · 19 题','#astra63-alt19'],
    ['三代自主标定','calibration/success/#runs'],['标定精度','calibration/'],['腕部测深提示','#strict'],
    ['历史复评','#legacy'],['跨布局对照','#compare'],['协议试跑','#pilots']
  ];
  const batches = [['astra6-rgbd','6 RGB-D'],['astra6-cal','6 RGB 加标定'],['astra62-cal','6.2 RGB 加标定'],['astra63-rgbd','6.3 RGB-D']];
  const updating = batches.filter(([id])=>scores[id].total<90);
  return `<div class="catalog-group">
    <figure class="catalog-figure">
    <div class="catalog-head"><div class="catalog-title"><h2>GPT 系列</h2>
      <div class="view-choice" role="group" aria-label="切换计分版本">${switchTo(false,'复测后')}${switchTo(true,'原成绩')}</div></div>
      <span class="catalog-key">加权总分 <span>0</span><i style="background:linear-gradient(90deg,${palette.join(',')})"></i>100</span>
    </div>
    <table class="catalog-matrix" aria-label="三代 Astra 在三种相机输入下的加权总分与满分题数" aria-describedby="catalog-note">
      <thead><tr><th scope="col">模型</th>${cameras.map(t=>'<th scope="col">'+t.replace(' + 内外参','<span> + 内外参</span>')+'</th>').join('')}</tr></thead>
      <tbody>${rows}</tbody>
    </table>
    <figcaption id="catalog-note" class="catalog-help">
      ${original?'':`<span class="retest-note">24 条同实例复测已计入，新增 4 条满分。复测放宽了原有的 150 次请求或 30 分钟上限，升降分均保留。其余 786 条沿用原分。</span>`}
      <span>总分按 Mind、Act、Mind2Act 的 1∶1∶2 加权。小字为满分题数 / 已出分题数。${original?'':'带正负号的数字为与原总分的差值。'}</span>
      <span>6 和 6.2 的纯 RGB 组各有 84 题来自历史批次。CP06、CP10 按新版 Harbor 验证实例计分，各组实例和预算可能不同。</span>
      ${scores.validation.harbor>0 && scores.validation.harbor<scores.validation.total ? `<span>* 6.2 Astra · RGB-D 合并两种协议的成绩。保留首轮满分的 ${scores.validation.total-scores.validation.harbor} 题，其余 ${scores.validation.harbor} 题按新版 Harbor 结果计分。</span>` : ''}
    </figcaption>
    ${updating.length ? `<div class="catalog-update">进行中 · 已出分 / 90　｜　最近出分（北京）　${updating.map(([id,label])=>label+' '+scores[id].stamp).join('　·　')}</div>`:''}
    </figure>
    <div class="catalog-actions"><a class="compare-ret" href="${base}#retests">24 条复测前后对照 ↗</a><a href="${base}data/astra-matrix${original?'-original':''}.png?v=harness-20261226c" download="Mind2Act-Astra.png">下载九宫格图 ↓</a></div>
    <div class="catalog-extras">${links.map(([text,path])=>`<a href="${base+path}"${selected(path.slice(1))}>${text}</a>`).join('')}</div>
  </div>
  <div class="catalog-group catalog-others" id="others">
    <div class="catalog-head"><h2>其他模型</h2></div>
    <div class="catalog-models">${others.map(([title,desc,path])=>`<a href="${path.startsWith('#')?base+path:path}"${selected(path.slice(1))}><b>${title}</b><small>${desc}</small><span aria-hidden="true">↗</span></a>`).join('')}</div>
  </div>`;
};
