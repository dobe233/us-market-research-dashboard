import assert from 'node:assert/strict';
import test from 'node:test';
import {buildServer,normalize,validateAnalysis,runPanel} from './server.mjs';

test('preserves observation time, missing and aged labels',()=>{
  const now=Date.parse('2026-01-05T15:00:00Z');
  const data={AAPL:{latestTrade:{t:'2026-01-05T14:57:00Z',p:9},prevDailyBar:{c:8}},
    MSFT:{latestTrade:{t:'2026-01-05T15:00:00Z',p:40}}};
  const rows=normalize(data,now);
  assert.equal(rows[0].status,'aged');
  assert.equal(rows[0].previousBarClose,8);
  assert.equal(rows[1].status,'recent');
  assert.equal(rows[2].status,'unavailable');
});
test('validates structured research only',()=>{
  const value={bias:'insufficient',evidence:'观测有限',countercase:'尚未证实',uncertainty:'单市场'};
  assert.deepEqual(validateAnalysis(value),value);
  assert.throws(()=>validateAnalysis({...value,unexpected:'extra'}));
  assert.throws(()=>validateAnalysis({...value,evidence:''}));
});
test('three independent models receive identical evidence; partial failure stays local',async ()=>{
  const input={symbol:'AAPL',price:9};
  const requests=[];
  const value={bias:'insufficient',evidence:'观测有限',countercase:'尚未证实',uncertainty:'单市场'};
  const rows=await runPanel(input,async (url,opts)=>{
    const body=JSON.parse(opts.body);
    requests.push({url,body,authorization:opts.headers.Authorization});
    if(requests.length===2)throw new Error('UPSTREAM_HTTP_404');
    return {choices:[{finish_reason:'stop',message:{content:JSON.stringify(value)}}]};
  },{
    RESEARCH_MODEL_DEEPSEEK:'fixture-ds',RESEARCH_API_KEY_DEEPSEEK:'fixture-a',
    RESEARCH_MODEL_QWEN:'fixture-qwen',RESEARCH_API_KEY_QWEN:'fixture-b',
    RESEARCH_MODEL_GLM:'fixture-glm',RESEARCH_API_KEY_GLM:'fixture-c'
  });
  assert.deepEqual(rows.map(r=>r.name),['DeepSeek','通义千问','智谱 GLM']);
  assert.deepEqual(requests.map(r=>new URL(r.url).hostname),['api.deepseek.com','dashscope.aliyuncs.com','open.bigmodel.cn']);
  assert.deepEqual(requests.map(r=>r.authorization),['Bearer fixture-a','Bearer fixture-b','Bearer fixture-c']);
  assert.ok(requests.every(r=>r.body.messages[1].content===JSON.stringify(input)));
  assert.doesNotMatch(JSON.stringify(rows),/fixture-[abc]"/);
  assert.deepEqual(rows[0].output,value);
  assert.equal(rows[1].error,'UPSTREAM_HTTP_404');
  assert.deepEqual(rows[2].output,value);
});
test('missing provider configuration makes no outbound request',async ()=>{
  let calls=0;
  const rows=await runPanel({},async()=>{calls++;},{});
  assert.equal(calls,0);
  assert.ok(rows.every(r=>r.error==='CLOUD_MODEL_NOT_CONFIGURED'));
});
test('local routes reject foreign origin and expose static files by allowlist',async ()=>{
  const server=buildServer(null);
  await new Promise(ok=>server.listen(0,'127.0.0.1',ok));
  const addr='http://127.0.0.1:'+server.address().port;
  const headers={};
  try {
    const page=await fetch(addr+'/',{headers});
    assert.equal(page.status,200);
    const html=await page.text();
    for(const [file,type] of [['workspace.css','text/css'],['workspace.js','text/javascript'],
                               ['market.js','text/javascript'],['live.js','text/javascript']]){
      assert.ok(html.includes('"'+file+'"'));
      const asset=await fetch(addr+'/'+file,{headers});
      assert.equal(asset.status,200);
      assert.equal(asset.headers.get('content-type').split(';')[0],type);
      assert.ok((await asset.text()).length>0);
    }
    assert.equal((await fetch(addr+'/server.mjs',{headers})).status,404);
    assert.equal((await fetch(addr+'/api/research',{method:'POST',headers})).status,403);
    assert.equal((await fetch(addr+'/api/snapshot',{headers:{...headers,Origin:'https://example.com'}})).status,403);
  } finally {server.closeAllConnections();server.close();}
});
