import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openAppDatabase } from '../backend/database';
import { workspaceStore, validWorkspace } from '../backend/workspace';
import { configureAuth, currentUser, login, logout } from '../backend/auth';
import { scryptSync } from 'node:crypto';

const empty = () => ({
  chats:[],activeChatId:null,libraries:[],journals:[],formats:[],levels:[],articleTypes:[],
  skills:[],usageLogs:[],usageSettings:{dailyTokenLimit:0,dailyMessageLimit:0},theme:'light' as const
});
test('workspace persists, isolates owners, rejects stale writes and validates state', () => {
  const dir = mkdtempSync(join(tmpdir(),'workspace-'));
  let db = openAppDatabase(join(dir,'app.sqlite'));
  try {
    let store = workspaceStore(db);
    const state = empty();
    assert.ok(validWorkspace(state));
    assert.equal(validWorkspace({...state,chats:[{id:'bad'}]}),false);
    assert.equal(store.get('one').version,0);
    assert.equal(store.put('one',0,state)?.version,1);
    assert.equal(store.put('one',0,{...state,theme:'dark'}),null);
    assert.equal(store.get('two').state,null);
    assert.equal(store.put('missing',7,state),null);
    db.close(); db = openAppDatabase(join(dir,'app.sqlite')); store = workspaceStore(db);
    assert.equal(store.get('one').version,1);
    assert.deepEqual(store.get('one').state,state);
  } finally { db.close(); rmSync(dir,{recursive:true}); }
});

test('session survives database reopening and password changes revoke it', () => {
  const dir = mkdtempSync(join(tmpdir(),'session-'));
  const original = process.cwd();
  process.chdir(dir);
  const salt = '00112233445566778899001122334455';
  const user = {username:'test',salt,hash:scryptSync('testing123',Buffer.from(salt,'hex'),64).toString('hex')};
  writeFileSync('users',JSON.stringify([user]));
  let db = openAppDatabase(join(dir,'app.sqlite'));
  configureAuth(db);
  let cookie = '';
  const response: any = { setHeader: (_key:string,v:string) => {cookie=v;}, json:()=>{}, status:()=>response };
  try {
    login({body:{username:'test',password:'testing123'},headers:{},ip:'test'} as any,response);
    const req: any = {headers:{cookie:cookie.split(';')[0]}};
    assert.equal(currentUser(req),'test');
    db.close(); db=openAppDatabase(join(dir,'app.sqlite')); configureAuth(db);
    assert.equal(currentUser(req),'test');
    logout(req,response);
    assert.equal(currentUser(req),null);
    login({body:{username:'test',password:'testing123'},headers:{},ip:'test'} as any,response);
    req.headers.cookie=cookie.split(';')[0];
    writeFileSync('users',JSON.stringify([{...user,hash:'changed'}]));
    assert.equal(currentUser(req),null);
  } finally { db.close(); process.chdir(original); rmSync(dir,{recursive:true}); }
});
