import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';

const port = 8787, host = '127.0.0.1:' + port;
const symbols = ['AAPL','MSFT','NVDA','MU','SNDK','SPY'];
const feed = process.env.MARKET_DATA_FEED || 'iex';
const providers = [
  {name:'DeepSeek', id:'DEEPSEEK', url:'https://api.deepseek.com/chat/completions'},
  {name:'通义千问', id:'QWEN', url:'https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions'},
  {name:'智谱 GLM', id:'GLM', url:'https://open.bigmodel.cn/api/paas/v4/chat/completions'},
];
const promptVersion = 'scenario-cards-v3';
const fields = ['bias','evidence','countercase','uncertainty'];
const schema = {type:'object',additionalProperties:false,required:fields,properties:{
  bias:{enum:['positive','neutral','negative','insufficient']},
  evidence:{type:'string'}, countercase:{type:'string'}, uncertainty:{type:'string'}
}};
const assets = {'/':'index.html','/index.html':'index.html','/market.js':'market.js','/live.js':'live.js',
  '/workspace.css':'workspace.css','/workspace.js':'workspace.js'};
const hash = obj => createHash('sha256').update(JSON.stringify(obj)).digest('hex');
const allowedText = s => typeof s === 'string' && s.trim().length > 0 && s.length <= 600;
export function validateAnalysis(value) {
  if (!value || Object.keys(value).length !== 4 ||
      !schema.properties.bias.enum.includes(value.bias) || !fields.slice(1).every(k=>allowedText(value[k]))) {
    throw Error('AI_OUTPUT_INVALID');
  }
  return value;
}
export function normalize(raw, now = Date.now()) {
  return symbols.map(symbol => {
    const t=raw?.[symbol]?.latestTrade;
    const prev=raw?.[symbol]?.prevDailyBar?.c;
    const stamp=Date.parse(t?.t);
    if (!Number.isFinite(t?.p) || t.p<=0 || !Number.isFinite(stamp) || stamp>now+5000) return {symbol,status:'unavailable'};
    return {symbol,status:now-stamp>120000?'aged':'recent', price:t.p,
      observedAt:new Date(stamp).toISOString(),
      previousBarClose:Number.isFinite(prev)&&prev>0?prev:null};
  });
}
async function jsonFetch(url, options, timeout) {
  const r = await fetch(url,{...options, redirect:'error', signal:AbortSignal.timeout(timeout)});
  if (!r.ok) throw Error('UPSTREAM_HTTP_'+r.status);
  return r.json();
}
let shared, expires=0, inflight, analyzing=false;
async function snapshot() {
  if (Date.now()<expires && shared) return shared;
  if (!inflight) inflight=(async()=>{
    const id=process.env.APCA_API_KEY_ID, secret=process.env.APCA_API_SECRET_KEY;
    if (!id || !secret) throw Error('MARKET_DATA_NOT_CONFIGURED');
    if (!['iex','sip','delayed_sip'].includes(feed)) throw Error('MARKET_FEED_INVALID');
    const url=new URL('https://data.alpaca.markets/v2/stocks/snapshots');
    url.search=new URLSearchParams({symbols:symbols.join(','),feed,currency:'USD'});
    const raw=await jsonFetch(url,{headers:{'APCA-API-KEY-ID':id,'APCA-API-SECRET-KEY':secret}},8000);
    const fetchedAt=new Date().toISOString();
    const next={feed,fetchedAt,rows:normalize(raw)};
    shared={...next,snapshotId:hash(next)}; expires=Date.now()+12000;
    return shared;
  })().finally(()=>{inflight=null;});
  return inflight;
}
async function research(symbol, requestedId) {
  const s=shared;
  if (!s || requestedId!==s.snapshotId || Date.now()-Date.parse(s.fetchedAt)>90000) throw Error('REFRESH_SNAPSHOT_FIRST');
  const row=s.rows.find(r=>r.symbol===symbol);
  if (!row || row.status==='unavailable') throw Error('NO_OBSERVATION');
  const inputs={feed:s.feed,fetchedAt:s.fetchedAt,...row};
  return {promptVersion,inputId:hash(inputs),snapshotId:s.snapshotId,inputs,
    results:await runPanel(inputs)};
}
export async function runPanel(inputs, generate=jsonFetch, env=process.env) {
  const prompt=JSON.stringify(inputs);
  return Promise.all(providers.map(async ({name,id,url})=>{
    const started=Date.now();
    const model=env['RESEARCH_MODEL_'+id]?.trim() || '';
    const key=env['RESEARCH_API_KEY_'+id]?.trim();
    try {
      if (!model || !key) throw Error('CLOUD_MODEL_NOT_CONFIGURED');
      const output=await runModel(url,key,model,prompt,generate);
      return {name,model,elapsedMs:Date.now()-started,output};
    } catch(e) {
      const code=/^(UPSTREAM_HTTP_\d+|AI_OUTPUT_INVALID|AI_OUTPUT_INCOMPLETE|CLOUD_MODEL_NOT_CONFIGURED)$/.test(e.message)
        ? e.message : ['TimeoutError','AbortError'].includes(e.name)?'MODEL_TIMEOUT':'MODEL_UNAVAILABLE';
      return {name,model,elapsedMs:Date.now()-started,error:code};
    }
  }));
}
async function runModel(url,key,model,prompt,generate) {
  const data=await generate(url,{
    method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+key},
    body:JSON.stringify({model,stream:false,max_tokens:1200,messages:[
      {role:'system',content:'你是市场研究员。只用给定观测；不编造新闻、历史或预测，不给行动指令。延迟、样本不足或陈旧时偏向 insufficient。用简体中文，只输出 JSON，四个键为 bias、evidence、countercase、uncertainty。bias 只能是 positive、neutral、negative、insufficient；其余各为简短非空字符串。'},
      {role:'user',content:prompt}
    ]})
  },60000);
  const choice=data?.choices?.[0];
  if (choice?.finish_reason!=='stop' || choice.message?.tool_calls?.length) throw Error('AI_OUTPUT_INCOMPLETE');
  let output;
  try{output=validateAnalysis(JSON.parse(choice.message?.content));}catch{throw Error('AI_OUTPUT_INVALID');}
  return output;
}
export function buildServer(expectedHost=host) {
  return createServer(async (req,res)=>{
    res.setHeader('Cache-Control','no-store');
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'");
    function reply(status,obj){res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'});res.end(JSON.stringify(obj));}
    if ((expectedHost && req.headers.host!==expectedHost) ||
        req.headers.host!=='127.0.0.1:'+req.socket.localPort ||
        (req.headers.origin && req.headers.origin!=='http://'+req.headers.host) ||
        req.headers['sec-fetch-site']==='cross-site') return reply(403,{error:'LOCAL_ORIGIN_REQUIRED'});
    const url=new URL(req.url,'http://'+host);
    try{
      if (req.method==='GET' && Object.hasOwn(assets,url.pathname)){
        const f=assets[url.pathname], body=await readFile(new URL(f,import.meta.url));
        res.writeHead(200,{'Content-Type':f.endsWith('.js')?'text/javascript; charset=utf-8':
          f.endsWith('.css')?'text/css; charset=utf-8':'text/html; charset=utf-8'});
        return res.end(body);
      }
      if (req.method==='GET' && url.pathname==='/api/snapshot') return reply(200,await snapshot());
      if (req.method==='POST' && url.pathname==='/api/research'){
        if(req.headers.origin!=='http://'+req.headers.host) return reply(403,{error:'LOCAL_ORIGIN_REQUIRED'});
        if(analyzing) return reply(409,{error:'RESEARCH_BUSY'});
        analyzing=true;
        try{return reply(200,await research(url.searchParams.get('symbol'),url.searchParams.get('id')));}
        finally{analyzing=false;}
      }
      return reply(404,{error:'NOT_FOUND'});
    }catch(e){
      const code=/^[A-Z][A-Z0-9_]+$/.test(e.message)?e.message:'SOURCE_UNAVAILABLE';
      reply(503,{error:code});
    }
  });
}
if (process.argv[1]?.endsWith('server.mjs')) buildServer().listen(port,'127.0.0.1',()=>console.log('http://'+host));
