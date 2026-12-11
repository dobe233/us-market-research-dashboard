'use strict';
if (location.origin==='http://127.0.0.1:8787') {
  const $=id=>document.getElementById(id);
  let busy=false, researching=false;
  const label={positive:'偏强',neutral:'中性',negative:'偏弱',insufficient:'证据不足'};
  async function read(url,method='GET') {
    const r=await fetch(url,{method,cache:'no-store'}), data=await r.json();
    if(!r.ok) throw Error(data.error);
    return data;
  }
  async function research(symbol,id) {
    if(researching)return;
    researching=true;$('ai-result').replaceChildren();$('ai-status').textContent=symbol+' · 模型分析中…';
    try{
      const d=await read('/api/research?'+new URLSearchParams({symbol,id}),'POST');
      $('ai-status').textContent=symbol+' · '+d.model+' · '+d.promptVersion+' · '+d.elapsedMs+' ms';
      for(const [k,v] of [['研究判断',label[d.output.bias]],['观测依据',d.output.evidence],['反面解释',d.output.countercase],
        ['数据局限',d.output.uncertainty],['行情时间（UTC）',d.inputs.observedAt],['输入指纹',d.inputId]]){
        const term=document.createElement('dt'),def=document.createElement('dd');
        term.textContent=k;def.textContent=v;def.style.overflowWrap='anywhere';$('ai-result').append(term,def);
      }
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
