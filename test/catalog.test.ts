import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_CATALOG, restoreCatalog } from '../src/data/catalog';
import type { StoredAppState } from '../src/types';
import { validWorkspace } from '../backend/workspace';
const empty = (): StoredAppState => ({chats:[],activeChatId:null,libraries:[],journals:[],formats:[],levels:[],articleTypes:[],skills:[],usageLogs:[],usageSettings:{dailyTokenLimit:0,dailyMessageLimit:0},theme:'light'});
test('catalog migration restores valid choices once and preserves user edits and deletions', () => {
  const original = empty();
  const state = restoreCatalog(original);
  assert.ok(validWorkspace(state));
  assert.equal(original.journals.length,0);
  assert.equal(state.journals.length,12);
  assert.ok(state.formats.length >= 8 && state.levels.length >= 5 && state.articleTypes.length >= 10);
  state.journals[0].name='نام ویرایش‌شده';
  state.formats=[];
  assert.equal(restoreCatalog(state),state);
  assert.equal(state.formats.length,0);
  assert.equal(DEFAULT_CATALOG.journals[0].name,'PLOS ONE');
});
test('existing matching profiles and personal records survive migration', () => {
 const state=empty();
 state.journals=[{...DEFAULT_CATALOG.journals[0],id:'personal',wordLimit:1234}];
 const migrated=restoreCatalog(state);
 assert.equal(migrated.journals.filter(j=>j.name==='PLOS ONE').length,1);
 assert.equal(migrated.journals[0].wordLimit,1234);
 assert.equal(migrated.journals[0].id,'personal');
});

test('skills migrate independently without restoring previously removed catalog entries', () => {
 const state={...empty(),catalogVersion:1};
 const migrated=restoreCatalog(state);
 assert.equal(migrated.journals.length,0);
 assert.equal(migrated.skills.length,9);
 assert.ok(migrated.skills.every(s=>!s.enabled && s.content.trim() && s.filename.endsWith('.md')));
 assert.ok(validWorkspace(migrated));
 migrated.skills=[];
 assert.equal(restoreCatalog(migrated).skills.length,0);
});
