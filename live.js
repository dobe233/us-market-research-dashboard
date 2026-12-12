'use strict';
function part(parent,tag,value){
  const child=document.createElement(tag);
  child.textContent=value;
  parent.append(child);
  return child;
}

// Keep provider identifiers in the transport; display familiar names only in the UI.
const identities=new Map([
  ['DeepSeek',['大肥鱼','#84afff','#203458','M3 10C7 10 10 13 13 12C15 11 16 9 16 7C18 9 21 8 22 6C22 12 19 14 17 14C14 21 5 19 3 10ZM7 8L5 5M10 7V3']],
  ['通义千问',['千问','#b5a3ff','#332a58','M12 2L20 16H4ZM12 22L4 8H20Z']],
  ['智谱 GLM',['智谱','#6cded8','#153c44','M3 7L12 3L21 7L12 11ZM3 12L12 16L21 12M3 17L12 21L21 17']]
]);
function modelName(parent,name){
  const title=part(parent,'h4',''),identity=identities.get(name);
  if(!identity){title.textContent=name;return;}
  const [alias,color,bg,d]=identity;
  title.title=name;
  const mark=part(title,'span','');mark.className='mark';
  mark.style.setProperty('--mark',color);mark.style.setProperty('--mark-bg',bg);
  const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg');
  svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');
  const p=document.createElementNS(ns,'path');
  p.setAttribute('d',d);p.setAttribute('stroke','currentColor');p.setAttribute('fill','none');
  p.setAttribute('stroke-width','1.7');p.setAttribute('stroke-linejoin','round');p.setAttribute('stroke-linecap','round');
  svg.append(p);mark.append(svg);title.append(alias);
}
function renderAnalysis(container,results){
  const label={positive:'偏强',neutral:'中性',negative:'偏弱',insufficient:'证据不足'};
  container.replaceChildren();
  for(const r of results){
    const row=document.createElement('section');
    const title=part(row,'div','');title.className='line';
    modelName(title,r.name);
    const badge=part(title,'strong',r.error?(r.error==='MODEL_TIMEOUT'?'超时':'未返回'):label[r.output.bias]);
    if(!r.error)badge.className={positive:'up',negative:'down',insufficient:'insufficient'}[r.output.bias]||'';
    if(r.elapsedMs!==undefined)part(row,'small',(r.model||'未配置')+' · '+r.elapsedMs+' ms');
    if(r.error){
      row.className='missing';
      part(row,'p',r.error==='MODEL_TIMEOUT'?'没有收到回答，不算作中性意见。':'未生成：'+r.error).className='note';
    }else{
      part(row,'p',r.output.evidence);
      const details=part(row,'details','');
      part(details,'summary','其他解释与局限');
      const dl=part(details,'dl','');
      for(const [k,v] of [['其他解释',r.output.countercase],['数据局限',r.output.uncertainty]]){
        part(dl,'dt',k);part(dl,'dd',v);
      }
    }
    container.append(row);
  }
}

function showExample(series){
  const prev=series.at(-2),last=series.at(-1);
  const results=[
    {name:'DeepSeek',output:{
      bias:'negative',evidence:'比上次收盘低了 5 美元。只看这两个交易日，股价在回落。',
      countercase:'也可能只是短期回落。',uncertainty:'两个价格不足以说明走势会延续。'}},
    {name:'通义千问',output:{
      bias:'insufficient',evidence:'跌了多少算得出来，但只凭两次收盘价，还看不出为什么跌。',
      countercase:'若连续多天回落，短期走弱的解释会更有依据。',uncertainty:'输入中没有更长的走势或公司消息。'}},
    {name:'智谱 GLM',error:'MODEL_TIMEOUT'}
  ];
  const input=document.getElementById('example-input');
  input.textContent=last.symbol+' · '+prev.date.slice(5).replace('-','/')+' 至 '+last.date.slice(5).replace('-','/')+' 收盘价（美元）';
  const price=part(input,'b',prev.close.toFixed(2));
  part(price,'i','→');price.append(last.close.toFixed(2));
  part(price,'em',((last.close/prev.close-1)*100).toFixed(2)+'%');
  document.getElementById('coverage').textContent=results.filter(r=>r.output).length+'/'+results.length+' 份有效回答';
  renderAnalysis(document.getElementById('example-cards'),results);
  document.getElementById('example').hidden=false;
}

if (location.origin==='http://127.0.0.1:8787') {
  const $=id=>document.getElementById(id);
  let busy=false, researching=false;
  async function read(url,method='GET') {
    const r=await fetch(url,{method,cache:'no-store'}), data=await r.json();
    if(!r.ok) throw Error(data.error);
    return data;
  }
  async function research(symbol,id) {
    if(researching)return;
    researching=true;$('ai-result').replaceChildren();$('ai-input').textContent='';$('ai-status').textContent=symbol+' · 三模型分析中…';
    try{
      const d=await read('/api/research?'+new URLSearchParams({symbol,id}),'POST');
      const ok=d.results.filter(r=>r.output).length;
      $('ai-status').textContent=symbol+' · '+ok+'/'+d.results.length+' 个模型返回有效分析';
      const quote=$('ai-input'), prior=d.inputs.previousBarClose;
      const priorText=prior==null?'上次收盘价缺失':'上次收盘 '+prior+' 美元';
      part(quote,'p','分析时价格 '+d.inputs.price+' 美元 · '+priorText);
      part(quote,'small',d.inputs.feed.toUpperCase()+' · '+d.inputs.observedAt+' UTC');
      const source=part(quote,'details','');
      part(source,'summary','核对数据来源');
      part(source,'div','提示词版本 '+d.promptVersion+' · SHA-256 '+d.inputId);
      renderAnalysis($('ai-result'),d.results);
    }catch(e){$('ai-status').textContent='研究未生成：'+e.message;}
    finally{researching=false;}
  }
  async function refresh(){
    if(busy || document.hidden || $('live').hidden)return;
    busy=true;
    try{
      const d=await read('/api/snapshot');$('live-rows').replaceChildren();
      $('live-status').textContent='Alpaca · '+d.feed.toUpperCase()+' · 拉取时间 '+d.fetchedAt+'（UTC）';
      for(const row of d.rows){
        const tr=$('live-rows').insertRow();
        for(const v of [row.symbol,row.price,row.previousBarClose,row.observedAt,
          {unavailable:'缺失',aged:'非近期',recent:'近期'}[row.status]]){
          const cell=tr.insertCell();
          cell.dataset.name=tr.closest('table').rows[0].cells[cell.cellIndex].textContent;
          cell.textContent=v??'—';
        }
        const cell=tr.insertCell();cell.dataset.name='操作';
        if(row.status!=='unavailable'){
          const b=document.createElement('button');b.textContent='分析 '+row.symbol;
          b.onclick=()=>research(row.symbol,d.snapshotId);cell.append(b);
        }else cell.textContent='—';
      }
    }catch(e){$('live-rows').replaceChildren();$('live-status').textContent='行情未加载：'+e.message;}
    finally{busy=false;}
  }
  $('live').hidden=false;$('refresh').onclick=refresh;
  document.addEventListener('visibilitychange',refresh);
  document.addEventListener('quote-view',refresh);
  setInterval(refresh,15000);refresh();
}
