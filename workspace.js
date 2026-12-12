'use strict';
const by=id=>document.getElementById(id);
const colors=['#53e1c1','#ffad66','#85adff','#ea92d6','#d9e87c','#c6a1ff'];
const money=new Intl.NumberFormat('en-US',{minimumFractionDigits:2,maximumFractionDigits:4});
const average=by('average');
const fmt=new Intl.NumberFormat('zh-CN',{maximumFractionDigits:2});
const pct=v=>Number.isFinite(v)?(v>0.0000001?'+':'')+fmt.format(Math.abs(v)<1e-8?0:v)+'%':'—';
let rows=[],revision=0,isDemo=false;
function draw(){
  const svg=by('chart'),trace=by('cursor'),key=by('symbols');
  svg.setAttribute('hidden','');svg.replaceChildren();trace.textContent='';
  svg.onpointermove=svg.onpointerleave=svg.onkeydown=null;
  key.querySelector('.avg')?.remove();
  const selected=[...key.querySelectorAll('input:checked')],syms=selected.map(e=>e.value);
  for(const b of key.querySelectorAll('b'))b.textContent='—';
  average.disabled=true;
  by('example').hidden=!isDemo||!syms.includes('DEMOA');
  by('workspace').classList.toggle('solo',by('example').hidden);
  const warn=s=>{by('comparison').textContent=s;};
  if(!syms.length)return warn(rows.length?'选择至少一个标的。':'请导入日线或查看样例。');
  if(syms.length>6)return warn('请最多选择六个标的。');
  let points;
  try{points=Market.compare(rows,syms,Number(by('period').value)||rows.length);}catch(e){return warn(e.message);}
  if(points.length<2)return warn('所选标的不足两个共同日期，无法比较。');
  const first=points[0],last=points.at(-1);
  warn(first.date+' 至 '+last.date+' · '+points.length+' 个共同日期');
  const usedColors=new Set();
  const series=selected.map((input,i)=>{
    const color=usedColors.has(input.dataset.color)?colors.find(c=>!usedColors.has(c)):input.dataset.color;
    usedColors.add(color);input.parentElement.style.setProperty('--c',color);
    input.parentElement.querySelector('b').textContent=pct(last.values[i]-100);
    return {name:input.value,color,values:points.map(p=>p.values[i]-100)};
  });
  average.disabled=series.length<2;
  if(series.length>1&&average.getAttribute('aria-pressed')==='true'){
    const avg=document.createElement('span'),number=document.createElement('b');
    avg.className='avg';avg.textContent='期初等权';number.textContent=pct(last.mean-100);avg.append(number);key.append(avg);
    series.push({name:'等权',color:'#98a6bd',mean:true,values:points.map(p=>p.mean-100)});
  }
  svg.removeAttribute('hidden');
  const width=Math.max(230,Math.round(svg.parentElement.clientWidth)),height=width<500?221:Math.min(348,Math.round(width*.38)+20);
  svg.setAttribute('viewBox','0 0 '+width+' '+height);
  let lo=-1,hi=1;
  for(const s of series)for(const v of s.values){lo=Math.min(lo,v);hi=Math.max(hi,v);}
  if(!Number.isFinite(hi*2)||hi>1e8){
    svg.setAttribute('hidden','');return warn('数值超出图表刻度，请核对价格。');
  }
  const stepBase=(hi-lo)/4,power=10**Math.floor(Math.log10(stepBase));
  const step=[1,2,2.5,5,10].find(n=>n*power>=stepBase)*power;
  // A return such as 110 / 100 - 1 may be just above a tick due to rounding.
  const floor=Math.floor(lo/step+1e-10)*step,ceil=Math.ceil(hi/step-1e-10)*step;
  const left=width<500?43:54,right=width-12,top=19,bottom=height-34;
  const x=i=>left+(right-left)*i/(points.length-1),y=v=>bottom-(bottom-top)*(v-floor)/(ceil-floor);
  function el(tag,attrs,text){
    const e=document.createElementNS('http://www.w3.org/2000/svg',tag);
    for(const [k,v] of Object.entries(attrs))e.setAttribute(k,v);
    if(text!==undefined)e.textContent=text;svg.append(e);return e;
  }
  const axis={'font-size':12,fill:'#9daac0'};
  for(let j=0;j<=Math.round((ceil-floor)/step);j++){
    const v=floor+j*step;
    el('line',{x1:left,x2:right,y1:y(v),y2:y(v),stroke:v===0?'#546175':'#2a3341'});
    el('text',{...axis,x:left-10,y:y(v)+4,'text-anchor':'end'},fmt.format(v)+'%');
  }
  const ticks=Math.min(points.length,width<480?3:width<740?5:7);
  for(let j=0;j<ticks;j++){
    const i=Math.round(j*(points.length-1)/(ticks-1));
    el('line',{x1:x(i),x2:x(i),y1:top,y2:bottom,stroke:'#242c39'});
    el('text',{...axis,x:x(i),y:height-9,'text-anchor':j===ticks-1?'end':j===0?'start':'middle'},
      first.date.slice(0,4)===last.date.slice(0,4)?points[i].date.slice(5).replace('-','/'):points[i].date.slice(2).replaceAll('-','/'));
  }
  for(const [k,s] of series.entries()){
    const path=s.values.map((v,i)=>x(i)+','+y(v)).join(' ');
    // Shade towards the zero baseline only for the first two comparisons.
    if(!s.mean && series.filter(t=>!t.mean).length<=2){
      const low=s.values.at(-1)<0, id='area'+k;
      const gradient=el('linearGradient',{id,x1:'0%',x2:'0%',y1:low?'100%':'0%',y2:low?'0%':'100%'});
      for(const [offset,opacity] of [[0,.19],[1,.012]]){
        gradient.append(el('stop',{offset,'stop-color':s.color,'stop-opacity':opacity}));
      }
      el('polygon',{points:left+','+y(0)+' '+path+' '+right+','+y(0),fill:'url(#'+id+')'});
    }
    el('polyline',{points:path,fill:'none',stroke:s.color,'stroke-width':s.mean?1.5:2.5,
      'stroke-linejoin':'round','stroke-linecap':'round','stroke-dasharray':s.mean?'5 6':'none'});
  }
  const rule=el('line',{y1:top,y2:bottom,stroke:'#72849b','stroke-dasharray':'3 4'});
  const dots=series.map(s=>el('circle',{r:4.6,fill:s.color,stroke:'#161b22','stroke-width':2}));
  let pos=points.length-1;
  const time=part(trace,'time','');
  const metrics=series.map(s=>{
    const span=part(trace,'span','');
    span.style.setProperty('--c',s.color);
    return span;
  });
  function highlight(i){
    pos=Math.max(0,Math.min(points.length-1,i));
    rule.setAttribute('x1',x(pos));rule.setAttribute('x2',x(pos));
    time.textContent=points[pos].date;
    dots.forEach((dot,k)=>{
      const s=series[k];
      dot.setAttribute('cx',x(pos));dot.setAttribute('cy',y(s.values[pos]));
      metrics[k].textContent=s.name+' '+pct(s.values[pos]);
    });
  }
  svg.onpointermove=e=>highlight(Math.round(((e.clientX-svg.getBoundingClientRect().left)*width/svg.clientWidth-left)/(right-left)*(points.length-1)));
  svg.onpointerleave=()=>highlight(points.length-1);
  svg.onkeydown=e=>{
    if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();highlight(pos+(e.key==='ArrowLeft'?-1:1));}
  };
  highlight(pos);
}
function spark(cell,group){
  const data=group.slice(-20).map(r=>r.close);
  if(data.length<2){cell.textContent='—';return;}
  const lo=Math.min(...data),hi=Math.max(...data);
  const ns='http://www.w3.org/2000/svg';
  const svg=document.createElementNS(ns,'svg'),line=document.createElementNS(ns,'polyline');
  svg.setAttribute('viewBox','0 0 84 30');
  svg.setAttribute('class','spark');
  svg.setAttribute('role','img');
  svg.setAttribute('aria-label','最近 '+data.length+' 次收盘：'+data[0]+' 到 '+data.at(-1)+' 美元');
  line.setAttribute('points',data.map((v,i)=>(2+i*80/(data.length-1))+','+(hi===lo?15:26-22*(v-lo)/(hi-lo))).join(' '));
  line.setAttribute('fill','none');
  line.setAttribute('stroke',data.at(-1)===data[0]?'#9daac0':data.at(-1)>data[0]?'#53e1c1':'#ff8d95');
  line.setAttribute('stroke-width','1.6');
  line.setAttribute('stroke-linejoin','round');
  svg.append(line);cell.append(svg);
}
function populate(parsed,example){
  const groups=new Map();
  for(const row of parsed){
    if(!groups.has(row.symbol))groups.set(row.symbol,[]);
    groups.get(row.symbol).push(row);
  }
  const headers=by('daily').querySelectorAll('th');
  [...groups.keys()].sort().forEach((s,i)=>{
    const group=groups.get(s),a=group.at(-1),b=group.at(-2),tr=by('rows').insertRow();
    [s,money.format(a.close),b?pct((a.close/b.close-1)*100):'—',a.date,b?.date??'—',fmt.format(a.volume)].forEach((v,j)=>{
      const cell=tr.insertCell();cell.dataset.name=headers[j].textContent;cell.textContent=v;
      if(j===2&&b&&a.close!==b.close)cell.className=a.close>b.close?'up':'down';
    });
    spark(tr.insertCell(),group);
    const l=document.createElement('label'),input=document.createElement('input'),name=document.createElement('span');
    input.type='checkbox';input.checked=i<4;input.value=s;name.textContent=s;
    input.dataset.color=colors[i%colors.length];l.style.setProperty('--c',input.dataset.color);
    l.append(input,name,document.createElement('b'));by('symbols').append(l);
  });
  if(example){
    showExample(groups.get('DEMOA'));
    by('workspace').classList.remove('solo');
  }
}
async function loadDaily(file,example=false){
  const id=++revision;
  isDemo=false;rows=[];
  setWorkspace(false);
  by('rows').replaceChildren();by('symbols').replaceChildren();
  by('example').hidden=true;by('example-cards').replaceChildren();by('example-input').textContent='';
  by('workspace').classList.add('solo');
  by('notice').classList.remove('error');
  by('try').querySelector('span').textContent=example?'重置样例':'载入样例';
  by('mode').textContent=example?'虚构样例 · 非真实行情':'本地日线';
  draw();
  if(!file&&!example){by('notice').textContent='请选择文件或查看虚构样例。';return;}
  by('notice').textContent='正在读取日线…';
  try{
    if(file?.size>4_000_000)throw Error('文件上限为 4 MB');
    const parsed=Market.parse(example?Market.exampleCsv:await file.text());
    if(id!==revision)return;
    populate(parsed,example);rows=parsed;isDemo=example;
    by('notice').textContent=(example?'':file.name+' · ')+rows.length+' 条记录 · 截至 '+rows.at(-1).date+'（纽约）';
    draw();
  }catch(err){
    if(id===revision){by('notice').textContent='未加载：'+err.message;by('notice').classList.add('error');}
  }
}
function setWorkspace(online){
  by('history').hidden=online;by('live').hidden=!online;
  by('online-view').setAttribute('aria-pressed',String(online));
  by('history-view').setAttribute('aria-pressed',String(!online));
  if(!online&&rows.length)draw();
}
average.onclick=()=>{
  average.setAttribute('aria-pressed',String(average.getAttribute('aria-pressed')!=='true'));
  draw();
};
by('online-view').onclick=()=>{setWorkspace(true);document.dispatchEvent(new Event('quote-view'));};
by('history-view').onclick=()=>setWorkspace(false);
by('period').onchange=draw;
by('symbols').onchange=draw;
window.addEventListener('resize',()=>{if(rows.length)draw();});
by('file').onchange=e=>{
  const file=e.target.files[0];
  e.target.value='';
  if(file)loadDaily(file);
};
by('try').onclick=()=>{by('period').value='0';average.setAttribute('aria-pressed','true');by('file').value='';loadDaily(null,true);};
if(by('live').hidden)loadDaily(null,true);
else {by('views').hidden=false;setWorkspace(true);}
