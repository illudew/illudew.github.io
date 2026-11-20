import { period, fitCSV } from './physics.mjs';
import { createStore, validateState, LESSONS } from './store.mjs';

document.documentElement.classList.add('js');
const $ = selector => document.querySelector(selector);
const $$ = selector => [...document.querySelectorAll(selector)];
const message = (selector,text) => { const node=$(selector); if(node) node.textContent=text; };
const warn = text => { const node=$('#storage-warning'); if(node) {node.hidden=false;node.textContent=text;} };
let storage;
try { storage=window.localStorage; }
catch { storage={getItem(){throw Error();},setItem(){throw Error();},removeItem(){throw Error();}}; }
const store=createStore(storage,warn);
const day=86400000;
const when = date => date ? new Date(date).toLocaleString('zh-CN',{dateStyle:'medium',timeStyle:'short'}) : '尚未安排';
const node = (tag,text,className) => { const el=document.createElement(tag); if(text!==undefined)el.textContent=text; if(className)el.className=className; return el; };

if ($('#resume-link')) {
  const records=store.get().lessons;
  const completed=Object.keys(LESSONS).filter(id=>records[id]?.complete).length;
  const next=Object.keys(LESSONS).find(id=>!records[id]?.complete);
  if (completed || Object.values(records).some(v=>v.note)) {
    $('#resume-link').href=next?`learn.html#${next}`:'journal.html';
    $('#resume-link').textContent=next?`继续：${LESSONS[next]} →`:'整理记录与重返 →';
    message('#resume-status',`${completed} / 6 个环节自评完成 · 记录保存在当前浏览器`);
  }
}

$('#diagnostic')?.addEventListener('submit',event=>{
  event.preventDefault();
  const data=new FormData(event.currentTarget);
  const feedback=[];
  feedback.push(data.get('cycle')==='full'?'周期判断正确。':'周期需要完整往返；先读“观察”的定义。');
  feedback.push(data.get('ratio')==='two'?'比例判断正确，可以继续建模与推导。':'y² 随 x 增大 4 倍时，正值 y 增大 2 倍；先补平方根与比例。');
  message('#diagnostic-result',feedback.join(' '));
});

for (const section of $$('[data-lesson]')) {
  const id=section.dataset.lesson, input=section.querySelector('textarea'), button=section.querySelector('[data-complete]');
  const saved=section.querySelector('[data-save]'), status=section.querySelector('[data-state]');
  input.value=store.get().lessons[id]?.note || '';
  const show=()=>{
    const complete=store.get().lessons[id]?.complete || false;
    button.textContent=complete?'取消自评完成':'保存并标记自评完成';
    status.textContent=complete?'已自评完成；建议隔一段时间再独立解释。':'未自评完成';
  };
  input.addEventListener('input',()=>{
    const state=store.get();
    state.lessons[id]={note:input.value,complete:false,updated:new Date().toISOString(),due:null};
    if(store.update(state)){saved.textContent='草稿已保存到当前浏览器；修改后需重新自评。';show();}
    else saved.textContent='未保存，请复制当前文字备份。';
  });
  button.addEventListener('click',()=>{
    if(!input.value.trim()){saved.textContent='请先留下自己的解释，再标记自评完成。';input.focus();return;}
    const state=store.get(), complete=!state.lessons[id]?.complete;
    state.lessons[id]={note:input.value,complete,updated:new Date().toISOString(),due:complete?new Date(Date.now()+day).toISOString():null};
    if(store.update(state)){saved.textContent=complete?'已保存；明天重返本记录。可在问题簿调整日期。':'已取消完成标记，文字保留。';show();}
    else saved.textContent='未保存，完成状态没有更改。';
  });
  show();
}

if($('#length')){
  let running=false,frame=null,start=0;
  const length=$('#length'),angle=$('#angle'),button=$('#animate');
  function draw(t=0){
    const l=Number(length.value),a=Number(angle.value),T=period(l),size=85+77*l;
    $('#pendulum-string').setAttribute('y2',28+size);
    $('#pendulum-bob').setAttribute('cy',28+size);
    $('#pendulum-arm').setAttribute('transform',`rotate(${a*Math.cos(2*Math.PI*t/T)} 150 28)`);
    message('#length-value',l.toFixed(2));message('#angle-value',a.toFixed(0));message('#period',`${T.toFixed(3)} s`);
  }
  function tick(now){if(!running)return;draw((now-start)/1000);frame=requestAnimationFrame(tick);}
  function stop(){running=false;cancelAnimationFrame(frame);button.textContent='播放模型';button.setAttribute('aria-pressed','false');draw();}
  button.addEventListener('click',()=>{if(running){stop();return;}running=true;start=performance.now();button.textContent='暂停模型';button.setAttribute('aria-pressed','true');frame=requestAnimationFrame(tick);});
  [length,angle].forEach(input=>input.addEventListener('input',()=>{start=performance.now();draw();}));
  document.addEventListener('visibilitychange',()=>{if(document.hidden)stop();});
  draw();
}

if($('#csv')){
  const input=$('#csv'),results=$('#fit-results');
  function invalidate(){results.hidden=true;message('#fit-status','输入或来源已改变，请重新计算。');}
  input.addEventListener('input',invalidate);$('#data-kind').addEventListener('change',invalidate);
  function svg(tag,attrs,text){const el=document.createElementNS('http://www.w3.org/2000/svg',tag);for(const [k,v]of Object.entries(attrs))el.setAttribute(k,v);if(text!==undefined)el.textContent=text;return el;}
  function plot(points){
    const graph=$('#residual-plot');graph.replaceChildren(svg('title',{id:'residual-title'},'残差图：横轴摆长，纵轴残差，具体数值见表格'));
    const min=points[0].x,max=points.at(-1).x,span=Math.max(...points.map(p=>Math.abs(p.residual)),1e-10);
    graph.append(svg('line',{x1:65,y1:110,x2:570,y2:110,stroke:'#95a69d','stroke-dasharray':'4 5'}),svg('line',{x1:65,y1:25,x2:65,y2:200,stroke:'#526268'}));
    graph.append(svg('text',{x:5,y:20,fill:'#172d34','font-size':12},'残差 / s²'),svg('text',{x:510,y:232,fill:'#172d34','font-size':12},'摆长 L / m'));
    graph.append(svg('text',{x:5,y:55,fill:'#526268','font-size':11},span.toExponential(1)),svg('text',{x:45,y:114,fill:'#526268','font-size':11},'0'));
    points.forEach(p=>{const x=75+(p.x-min)/(max-min)*480,y=110-p.residual/span*65;graph.append(svg('circle',{cx:x,cy:y,r:4,fill:'#146c57'}),svg('text',{x,y:212,fill:'#526268','text-anchor':'middle','font-size':11},p.x.toFixed(2)));});
  }
  function calculate(){
    results.hidden=true;
    try{
      const fit=fitCSV(input.value);
      const kind=$('#data-kind').value==='synthetic'?'教学合成数据':'用户声明的测量数据（来源未独立核验）';
      message('#fit-summary',`${kind} · ${fit.observations} 条记录 / ${fit.n} 组长度。斜率 ${fit.slope.toFixed(9)} s²/m；截距 ${fit.intercept.toFixed(9)} s²；g = ${fit.gravity.toFixed(9)} m/s²；条件 OLS 标准不确定度 ${fit.uncertainty.toFixed(9)} m/s²。`);
      const table=$('#fit-table');table.replaceChildren();
      fit.points.forEach(p=>{const row=node('tr');[p.x.toFixed(2),p.y.toFixed(9),p.fitted.toFixed(9),p.residual.toFixed(9)].forEach(x=>row.append(node('td',x)));table.append(row);});
      plot(fit.points);results.hidden=false;message('#fit-status','拟合完成。请同时检查残差与适用条件。');
    }catch(error){message('#fit-status',error.message);}
  }
  async function load(reset=false){
    if(reset && input.value.trim() && !confirm('用默认合成数据替换当前输入？请先自行保存改动。'))return;
    message('#fit-status','正在载入合成数据……');
    try{
      const response=await fetch('data/pendulum.csv');if(!response.ok)throw Error();
      const text=await response.text();
      if(!reset && input.value.trim()){message('#fit-status','已保留你输入的数据；请选择来源后计算。');return;}
      input.value=text;$('#data-kind').value='synthetic';calculate();
    }catch{message('#fit-status','未能载入样例。可通过上方下载链接获取 CSV，或粘贴自己的数据后计算。');}
  }
  $('#fit').addEventListener('click',calculate);$('#reset-data').addEventListener('click',()=>load(true));load();
}

if($('#resource-list')){
  const cards=$$('#resource-list .resource');
  function filter(){const query=$('#resource-query').value.trim().toLocaleLowerCase(),category=$('#resource-category').value;let count=0;
    cards.forEach(card=>{card.hidden=!(card.textContent.toLocaleLowerCase().includes(query)&&(category==='all'||card.dataset.category.split(' ').includes(category)));if(!card.hidden)count++;});
    message('#resource-count',`显示 ${count} / ${cards.length} 个子站入口`);$('#resource-empty').hidden=count!==0;
  }
  $('#resource-query').addEventListener('input',filter);$('#resource-category').addEventListener('change',filter);filter();
}

if($('#entries')){
  let editing=null;
  const form=$('#entry-form');
  function resetForm(){editing=null;form.reset();form.querySelector('button').textContent='保存一则记录';}
  function render(){
    const state=store.get(),reviews=$('#review-list'),entries=$('#entries');reviews.replaceChildren();entries.replaceChildren();
    for(const [id,title] of Object.entries(LESSONS)){
      const record=state.lessons[id],row=node('div',undefined,'review-row'),info=node('div'),link=node('a',title);link.href=`learn.html#${id}`;info.append(link);
      const due=record?.due;
      const status=record?.complete?'自评完成':record?.note?'已有草稿':'未开始';
      info.append(node('span',`${status} · ${due?(Date.parse(due)<=Date.now()?'已到重返日期：':'下次重返：')+when(due):'尚未安排重返'}`));
      row.append(info);
      if(record?.note){const control=node('div'),label=node('label','下次重返'),select=node('select');select.id=`schedule-${id}`;label.htmlFor=select.id;
        [['','选择日期'],['1','1 天后'],['3','3 天后'],['7','7 天后'],['0','取消提醒']].forEach(([v,t])=>{const option=node('option',t);option.value=v;select.append(option);});
        select.addEventListener('change',()=>{if(select.value==='')return;const next=store.get();next.lessons[id].due=select.value==='0'?null:new Date(Date.now()+Number(select.value)*day).toISOString();if(store.update(next)){message('#data-status','重返日期已保存。');render();}});
        control.append(label,select);row.append(control);
      }
      reviews.append(row);
    }
    if(!state.entries.length)entries.append(node('p','还没有问题记录。可以先写下一句不确定的判断。','muted'));
    [...state.entries].reverse().forEach(entry=>{
      const article=node('article',undefined,'entry'),time=node('time',when(entry.created));time.dateTime=entry.created;
      const edit=node('button','编辑','secondary'),remove=node('button','删除','danger');edit.type=remove.type='button';
      edit.setAttribute('aria-label',`编辑：${entry.title}`);remove.setAttribute('aria-label',`删除：${entry.title}`);
      edit.addEventListener('click',()=>{editing=entry.id;$('#entry-title').value=entry.title;$('#entry-body').value=entry.body;form.querySelector('button').textContent='保存修改';$('#entry-title').focus();message('#entry-status','正在编辑已有记录；保存后更新原记录。');});
      remove.addEventListener('click',()=>{if(!confirm(`删除“${entry.title}”？此操作不可撤销，请先导出需要的记录。`))return;const next=store.get();next.entries=next.entries.filter(e=>e.id!==entry.id);if(store.update(next)){if(editing===entry.id)resetForm();render();message('#entry-status','记录已删除。');}});
      const actions=node('div',undefined,'actions');actions.append(edit,remove);article.append(node('h3',entry.title),time,node('p',entry.body),actions);entries.append(article);
    });
  }
  form.addEventListener('submit',event=>{
    event.preventDefault();const title=$('#entry-title').value.trim(),body=$('#entry-body').value.trim();
    if(!title||!body){message('#entry-status','标题与正文都需要实际文字。');return;}
    const state=store.get();
    if(editing){const entry=state.entries.find(e=>e.id===editing);if(!entry){message('#entry-status','记录已不存在，请刷新后重试。');return;}entry.title=title;entry.body=body;}
    else {if(state.entries.length>=500){message('#entry-status','当前已达 500 则记录，请先导出并整理。');return;}state.entries.push({id:crypto.randomUUID(),title,body,created:new Date().toISOString()});}
    if(store.update(state)){resetForm();render();message('#entry-status','记录已保存到当前浏览器。');}else message('#entry-status','保存失败，请复制文字备份。');
  });
  function download(content,name,type){const url=URL.createObjectURL(new Blob([content],{type})),a=node('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);}
  $('#export-json').addEventListener('click',()=>{try{const raw=store.raw();download(raw||JSON.stringify(store.get(),null,2),'life-physics-backup.json','application/json');message('#data-status','已请求下载当前本地数据；请检查下载文件。读取异常时会保留原始数据供恢复。');}catch{message('#data-status','无法读取本地存储，请复制页面上尚未保存的文字。');}});
  $('#export-md').addEventListener('click',()=>{
    try { const raw=store.raw();if(raw)validateState(JSON.parse(raw)); } catch { message('#data-status','原始记录无法解析，请用 JSON 导出保留原始数据，不生成空白 Markdown。'); return; }
    const state=store.get();const lines=['# 一生的物理 · 学习记录','',`导出：${new Date().toISOString()}`,''];
    for(const [id,v] of Object.entries(state.lessons))lines.push(`## ${LESSONS[id]}`,`自评状态：${v.complete?'完成':'草稿'}；重返：${when(v.due)}`,'',v.note,'');
    for(const v of state.entries)lines.push(`## ${v.title}`,when(v.created),'',v.body,'');
    download(lines.join('\n'),'life-physics-notes.md','text/markdown;charset=utf-8');message('#data-status','已请求下载 Markdown 记录。');
  });
  $('#import-file').addEventListener('change',async event=>{
    const file=event.target.files[0];if(!file)return;
    try{if(file.size>2*1024*1024)throw Error('备份超过 2 MB。');const next=validateState(JSON.parse(await file.text()));
      if(!confirm(`将恢复 ${Object.keys(next.lessons).length} 个路线记录和 ${next.entries.length} 则问题，并替换当前本站记录。是否已备份并确认恢复？`)){message('#data-status','已取消，当前记录未改变。');return;}
      if(store.update(next,true)){resetForm();render();$('#storage-warning').hidden=true;message('#data-status','备份已恢复。');}else message('#data-status','恢复失败，当前记录未替换。');
    }catch(error){message('#data-status',`未导入：${error.message}`);}finally{event.target.value='';}
  });
  $('#clear-data').addEventListener('click',()=>{if(!confirm('清除本站全部学习与问题记录？不影响其他子站数据。请先导出备份。'))return;if(store.clear()){resetForm();render();$('#storage-warning').hidden=true;message('#data-status','本站记录已清除；如有 JSON 备份可重新导入。');}});
  render();
}
