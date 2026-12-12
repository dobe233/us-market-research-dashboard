'use strict';
function renderCards(container,results){
  const label={positive:'偏强',neutral:'中性',negative:'偏弱',insufficient:'证据不足'};
  container.replaceChildren();
  for(const r of results){
    const card=document.createElement('section'), name=document.createElement('h4'), meta=document.createElement('small');
    name.textContent=r.name;card.append(name);
    if(r.elapsedMs!==undefined){
      meta.textContent=(r.model||'未配置')+' · '+r.elapsedMs+' ms';card.append(meta);
    }
    if(r.error){
      card.classList.add('missing');
      const reason=document.createElement('p');
      reason.textContent=r.error==='MODEL_TIMEOUT'?'等待超时。没有收到回答，不计为中性。':'未生成：'+r.error;
      card.append(reason);
    }else{
      const dl=document.createElement('dl');
      for(const [k,v] of [['研究判断',label[r.output.bias]],['观测依据',r.output.evidence],
        ['反面解释',r.output.countercase],['数据局限',r.output.uncertainty]]){
        const term=document.createElement('dt'),def=document.createElement('dd');
        term.textContent=k;def.textContent=v;dl.append(term,def);
      }
      card.append(dl);
    }
    container.append(card);
  }
}

function showExample(series){
  const prev=series.at(-2),last=series.at(-1);
  const results=[
    {name:'示例 A · 看变化',output:{
      bias:'negative',evidence:'收盘价低于前一次观测。',
      countercase:'一次回落也可能只是短期波动。',uncertainty:'两个点无法确认趋势。'}},
    {name:'示例 B · 看证据',output:{
      bias:'insufficient',evidence:'只能确认价格下降，无法判断原因。',
      countercase:'若持续回落，短期走弱的解释会更有依据。',uncertainty:'没有更长的走势和事件信息。'}},
    {name:'示例 C · 未返回',error:'MODEL_TIMEOUT'}
  ];
  document.getElementById('example-input').textContent=
    '固定输入：'+last.symbol+' · '+prev.date+' 收盘 '+prev.close+' → '+last.date+' 收盘 '+last.close+
    ' USD · '+results.filter(r=>r.output).length+'/'+results.length+' 份有效回答';
  renderCards(document.getElementById('example-cards'),results);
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
      $('ai-status').textContent=symbol+' · '+ok+'/'+d.results.length+' 个模型返回有效分析 · '+d.promptVersion;
      $('ai-input').textContent='共同输入：'+d.inputs.feed.toUpperCase()+' · '+d.inputs.price+' USD · '+d.inputs.observedAt+' UTC · SHA-256 '+d.inputId;
      renderCards($('ai-result'),d.results);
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
