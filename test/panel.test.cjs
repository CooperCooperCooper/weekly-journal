'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path');
const {load}=require('./harness.cjs'),core=require('../src/core');
const DEST='Weekly Journal Pilot/Weeks/2026 W45 - 2 to 8 November.md',SOURCE='Weekly Journal Pilot/Weeks/2026-W44.md';
async function setup(options={}){const f=load(options);await f.instance.onload();f.files.set(DEST,core.weeklyText(core.periodFromKey('2026-W45')));f.files.set(SOURCE,'# Earlier\n- [ ] Selected parent\n  - Context\n  - [x] Child\n- [ ] Another parent\n');const view=f.viewFor(DEST);await f.instance.refreshPanels();return {...f,view};}
test('unchanged refresh keeps the editor widget and the button intact',async()=>{const f=await setup(),state=f.instance.panelStates.get(f.view.contentEl),body=state.action,panel=state.panel;await f.instance.refreshPanels();assert.equal(state.panel,panel);assert.equal(state.action,body);assert.equal(panel.parentElement.className,'wj-editor-widget');});
test('reopening the already-current note neither navigates nor replaces its controls',async()=>{const f=await setup(),state=f.instance.panelStates.get(f.view.contentEl);await f.instance.showFile(DEST);await f.instance.showFile(DEST);assert.equal(f.app.workspace.opens||0,0);assert.equal(f.app.workspace.reveals||0,0);assert.equal(f.instance.panelStates.get(f.view.contentEl),state);});
test('native title hiding is scoped; existing Markdown and global settings are never rewritten',async()=>{const f=await setup(),text=f.files.get(DEST);assert(f.view.contentEl.classList.contains('wj-own-heading'));assert(f.view.contentEl.querySelector('.inline-title'));assert.equal(f.writes.length,0);f.files.set(DEST,'# My own heading\n\n'+text);await f.instance.refreshPanels();assert.equal(f.files.get(DEST),'# My own heading\n\n'+text);assert.equal(f.writes.length,0);});
test('the panel has one visible action and no extra content',async()=>{
  const f=await setup(),state=f.instance.panelStates.get(f.view.contentEl);
  assert.equal(state.panel.hidden,false);
  assert.deepEqual(state.panel.children,[state.action]);
  assert.equal(state.panel.textContent,'populate from previous week');
});
test('the bulk action has no modal and its receipt can Undo the whole group',async()=>{const f=await setup(),before=f.files.get(DEST),source=f.files.get(SOURCE),state=f.instance.panelStates.get(f.view.contentEl);await state.action.fire('click');assert.equal(f.modals.length,0);assert(f.files.get(DEST).includes('  - Context\n  - [x] Child\n'));assert(f.files.get(DEST).includes('Another parent'));const receipt=f.notices.find(n=>typeof n.content!=='string');assert(receipt);await receipt.content.querySelector('button').fire('click');assert.equal(f.files.get(DEST),before);assert.equal(f.files.get(SOURCE),source);});
test('old controls stay visible during asynchronous refresh, without a remove/reinsert flash',async()=>{const f=await setup(),state=f.instance.panelStates.get(f.view.contentEl),body=state.action;let release;const wait=new Promise(resolve=>release=resolve),original=f.instance.engine.candidates.bind(f.instance.engine);f.instance.engine.candidates=async p=>{await wait;return original(p);};const work=f.instance.refreshPanels();await Promise.resolve();assert.equal(state.action,body);assert.equal(state.panel.parentElement.className,'wj-editor-widget');release();await work;assert.equal(state.action,body);});
test('empty and already-moved weeks have no visible panel; Undo brings the button back',async()=>{
  const f=await setup(),state=f.instance.panelStates.get(f.view.contentEl);
  await state.action.fire('click');
  assert(state.panel.hidden);
  await f.notices.find(n=>typeof n.content!=='string').content.querySelector('button').fire('click');
  assert(!state.panel.hidden);
  f.files.delete(SOURCE);
  await f.instance.refreshPanels();
  assert(state.panel.hidden);
});
test('retry is available after correcting a duplicate destination heading',async()=>{
  const f=await setup(),state=f.instance.panelStates.get(f.view.contentEl),before=f.files.get(DEST);
  f.files.set(DEST,before+'\n## Goals for the week\n');
  await assert.rejects(f.instance.bringAll(await f.instance.engine.candidates(DEST),DEST),/More than one/);
  f.files.set(DEST,before);
  await f.instance.refreshPanels();
  assert(!state.action.disabled);
  await state.action.fire('click');
  assert(state.panel.hidden);
});
test('navigation during a pending refresh cannot attach controls to an unrelated note',async()=>{const f=await setup();let entered,release;const started=new Promise(resolve=>entered=resolve),wait=new Promise(resolve=>release=resolve),original=f.instance.engine.candidates.bind(f.instance.engine);f.instance.engine.candidates=async p=>{entered();await wait;return original(p);};const work=f.instance.refreshPanels();await started;f.files.set('Other.md','# User heading\n');f.view.file=new f.TFile('Other.md');release();await work;await f.instance.refreshPanels();assert(!f.view.contentEl.classList.contains('wj-own-heading'));assert.equal(f.view.contentEl.querySelector('.wj-setup'),null);assert.equal(f.files.get('Other.md'),'# User heading\n');});
test('new plugin recovers a historical interrupted weekly move without a duplicate',async()=>{const old=load(null,{bundlePath:path.join(__dirname,'../dist/weekly-journal-pilot/main.js')});await old.instance.onload();old.files.set(SOURCE,'# Prior\n- [ ] Legacy task\n  Retain context\n');old.files.set(DEST,'# Current\n');const candidate=(await old.instance.engine.candidates(DEST))[0],plan=await old.instance.engine.plan(candidate,DEST),cas=old.instance.engine.io.cas;old.instance.engine.io.cas=async(...args)=>{await cas(...args);if(args[0]===DEST)throw new Error('Interruption');};await assert.rejects(old.instance.engine.apply(plan));const fresh=load();for(const [p,text] of old.files)fresh.files.set(p,text);for(const p of old.folders)fresh.folders.add(p);await fresh.instance.onload();await fresh.instance.engine.recover(plan.id);assert.equal(fresh.files.get(SOURCE),plan.sourceAfter);assert.equal(fresh.files.get(DEST),plan.destAfter);});
