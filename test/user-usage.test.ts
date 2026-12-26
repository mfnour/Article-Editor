import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { scryptSync } from 'node:crypto';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:net';
import { openQuotaLedger } from '../backend/quota';
import { effectiveLimits } from '../backend/usage-policy';

test('reservations are atomic, idempotent and report each user independently', () => {
  const ledger = openQuotaLedger(':memory:');
  try {
    const a = ledger.reserve('2026-12-21','user:a',5,20,30,2,100,'model-a')!;
    assert.equal(ledger.reserve('2026-12-21','user:a',5,20,30,2,100,'model-a'),null);
    const b = ledger.reserve('2026-12-21','user:b',5,20,30,2,100,'model-b')!;
    a.settle(8,true,{inputTokens:5,outputTokens:3,estimated:false});
    a.settle(8);
    assert.equal(ledger.report('2026-12-21','user:a').tokens,8);
    b.settle(0,false);
    assert.equal(ledger.report('2026-12-21','user:b').requests,0);
    const uncertain = ledger.reserve('2026-12-21','user:b',5,20,30,2,100,'model-b')!;
    uncertain.uncertain();
    assert.equal(ledger.report('2026-12-21','user:b').tokens,25);
    assert.equal(ledger.report('2026-12-21','user:b').recent[0].status,'uncertain');
    assert.equal(ledger.report('2026-12-22','user:a').tokens,0);
    assert.deepEqual(effectiveLimits({dailyTokenLimit:30,dailyMessageLimit:2},
      {dailyTokenLimit:999999,dailyMessageLimit:999}),{dailyTokenLimit:30,dailyMessageLimit:2});
    assert.equal(effectiveLimits({dailyTokenLimit:0,dailyMessageLimit:0},{dailyTokenLimit:999}).dailyTokenLimit,0);
  } finally { ledger.close(); }
});

test('HTTP quota uses the authenticated account and survives process restart', {timeout:30000}, async () => {
  const dir = mkdtempSync(join(tmpdir(),'article-usage-'));
  const serverFile = resolve('server.ts');
  const salt = '00112233445566778899001122334455';
  const hash = scryptSync('testing123',Buffer.from(salt,'hex'),64).toString('hex');
  writeFileSync(join(dir,'users'),JSON.stringify(['a','b'].map(username=>({
    username,salt,hash,limits:{dailyTokenLimit:30,dailyMessageLimit:2}
  }))));
  const mock = join(dir,'provider.mjs');
  writeFileSync(mock,`
    import {appendFileSync} from 'node:fs';
    globalThis.fetch=async (url,options)=>{
      const body=JSON.parse(options.body);
      appendFileSync('calls',JSON.stringify(body.max_tokens)+'\\n');
      if(body.messages.some(m=>m.content==='reject'))return new Response('{}',{status:400});
      return new Response('data: {"choices":[{"delta":{"content":"پاسخ"}}]}\\n\\ndata: {"usage":{"prompt_tokens":2,"completion_tokens":3}}\\n\\ndata: [DONE]\\n\\n');
    };
  `);
  const listener = createServer();
  listener.listen(0,'127.0.0.1');
  await once(listener,'listening');
  const port = (listener.address() as {port:number}).port;
  await new Promise<void>(r=>listener.close(()=>r()));
  let child: ReturnType<typeof spawn> | undefined;
  async function start() {
    child=spawn(process.execPath,['--import',import.meta.resolve('tsx'),'--import',mock,serverFile],{
      cwd:dir,env:{...process.env,PORT:String(port),APP_DB_PATH:join(dir,'app.sqlite'),QUOTA_DB_PATH:join(dir,'usage.sqlite'),
        GAPGPT_API_KEY:'fake',GLOBAL_DAILY_TOKEN_LIMIT:'1000',NODE_ENV:'production'},stdio:['ignore','pipe','pipe']
    });
    let logs='';
    child.stderr!.on('data',d=>{logs+=d;});
    await new Promise<void>((ok,fail)=>{
      const timer=setTimeout(()=>fail(Error(logs || 'server startup timed out')),10000);
      child!.once('exit',()=>{clearTimeout(timer);fail(Error(logs));});
      child!.stdout!.on('data',d=>{if(String(d).includes('Chat Article server running')){clearTimeout(timer);ok();}});
    });
  }
  async function stop() {
    if(child && child.exitCode===null){child.kill('SIGTERM');await once(child,'exit');}
  }
  const base='http://127.0.0.1:'+port;
  const api=(path:string,cookie?:string,body?:unknown)=>fetch(base+path,{
    method:body===undefined?'GET':'POST',headers:{'Content-Type':'application/json',...(cookie?{Cookie:cookie}:{})},
    ...(body===undefined?{}:{body:JSON.stringify(body)})
  });
  const chat=(cookie:string,content='x')=>api('/api/article/chat',cookie,{
    username:'b',model:'gpt-6-luna',usageSettings:{dailyTokenLimit:999999,dailyMessageLimit:999999},
    messages:[{role:'user',content}]
  });
  try {
    await start();
    assert.equal((await api('/api/usage')).status,401);
    async function login(username:string) {
      const challenge=await api('/api/auth/captcha').then(r=>r.json());
      const parts=challenge.question.match(/\d+/g);
      const response=await api('/api/auth/login',undefined,{username,password:'testing123',captchaId:challenge.id,captchaAnswer:String(Number(parts[0])+Number(parts[1]))});
      assert.equal(response.status,200);
      return response.headers.get('set-cookie')!.split(';')[0];
    }
    const a=await login('a'),b=await login('b');
    assert.equal((await chat(a,'reject')).status,502);
    assert.equal((await (await api('/api/usage',a)).json()).requests,0);
    for(let i=0;i<2;i++){const r=await chat(a);assert.equal(r.status,200);await r.text();}
    assert.equal((await chat(a)).status,429);
    assert.equal((await api('/api/usage',b).then(r=>r.json())).tokens,0);
    const rb=await chat(b);assert.equal(rb.status,200);await rb.text();
    const report=await api('/api/usage',a).then(r=>r.json());
    assert.equal(report.tokens,10);
    assert.equal(report.requests,2);
    assert.equal(report.models[0].tokens,10);
    assert.equal(report.recent.length,3);
    const state = {chats:[],activeChatId:null,libraries:[],journals:[],formats:[],levels:[],articleTypes:[],
      skills:[],usageLogs:[],usageSettings:{dailyTokenLimit:0,dailyMessageLimit:1},theme:'light'};
    const saved = await fetch(base+'/api/workspace',{method:'PUT',headers:{Cookie:b,'Content-Type':'application/json'},
      body:JSON.stringify({state,version:0})});
    assert.equal(saved.status,200);
    assert.equal((await chat(b)).status,429); // request preferences cannot bypass saved personal cap
    assert.equal((await api('/api/usage',b).then(r=>r.json())).tokens,5);
    assert.equal((await api('/api/usage',b).then(r=>r.json())).limits.dailyMessageLimit,1);
    const calls=readFileSync(join(dir,'calls'),'utf8').trim().split('\n').map(Number);
    assert.ok(calls.every(tokens=>tokens<=29));
    assert.equal(calls.length,4); // denied request never reaches provider
    await stop();await start();
    assert.equal((await api('/api/usage',a).then(r=>r.json())).tokens,10);
    assert.equal((await chat(a)).status,429);
  } finally {await stop();rmSync(dir,{recursive:true});}
});
