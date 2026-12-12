'use strict';
function part(parent,tag,value){
  const child=document.createElement(tag);
  child.textContent=value;
  parent.append(child);
  return child;
}

function renderAnalysis(container,results){
  const label={positive:'偏强',neutral:'中性',negative:'偏弱',insufficient:'证据不足'};
  container.replaceChildren();
  for(const r of results){
    const row=document.createElement('section');
    const title=part(row,'div','');title.className='line';
    part(title,'h4',r.name);
    part(title,'strong',r.error?(r.error==='MODEL_TIMEOUT'?'超时':'未返回'):label[r.output.bias]);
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
    {name:'示例 A',output:{
      bias:'negative',evidence:'收盘价比前一天低了 5 美元。只看这两天，价格走弱。',
      countercase:'也可能只是短期回落。',uncertainty:'两个价格不足以说明走势会延续。'}},
    {name:'示例 B',output:{
      bias:'insufficient',evidence:'下跌可以核实，但这两天的数据解释不了下跌原因。',
      countercase:'若连续多天回落，短期走弱的解释会更有依据。',uncertainty:'输入中没有更长的走势或公司消息。'}},
    {name:'示例 C',error:'MODEL_TIMEOUT'}
  ];
  const input=document.getElementById('example-input');
  input.textContent=last.symbol+' · '+prev.date.slice(5).replace('-','/')+' 至 '+last.date.slice(5).replace('-','/')+' 收盘价（美元）';
  const price=part(input,'b',prev.close+' → '+last.close);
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
    if(busy || document.hidden)return;
    busy=true;
    try{
      const d=await read('/api/snapshot');$('live-rows').replaceChildren();
      $('live-status').textContent='Alpaca · '+d.feed.toUpperCase()+' · 拉取时间 '+d.fetchedAt+'（UTC）';
      for(const row of d.rows){
        const tr=$('live-rows').insertRow();
        for(const v of [row.symbol,row.price,row.previousBarClose,row.observedAt,
          {unavailable:'缺失',aged:'非近期',recent:'近期'}[row.status]])tr.insertCell().textContent=v??'—';
        const cell=tr.insertCell();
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
  setInterval(refresh,15000);refresh();
}
