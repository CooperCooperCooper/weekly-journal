'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {load}=require('./harness.cjs'),core=require('../src/core'),{fixture,ROOT,DEST,SOURCE}=require('./helpers.cjs');
const period=key=>core.periodFromKey(key);
test('archived v0.4.1 period and yearly-log title presentation remains documented',async()=>{
  const f=load({period:'monthly'},{bundlePath:path.join(__dirname,'../dist/weekly-journal-pilot-0.4.1/weekly-journal-pilot/main.js')});await f.instance.onload();
  const paths=[ROOT+'/Weeks/2026 W44 - 26 October to 1 November.md',ROOT+'/Weeks/2025/2025-W01.md',ROOT+'/Fortnights/2026-F21.md',ROOT+'/Months/2026 M10 - October.md',ROOT+'/Months/2026-10/2026-F22.md',ROOT+'/Future/2025 Future Log.md'];
  const snapshots=new Map();for(const p of paths){const text='# '+(core.keyFromPeriodFilename(p)?period(core.keyFromPeriodFilename(p)).title:'2025 Future Log')+'\n\nUser content\n';f.files.set(p,text);snapshots.set(p,text);const view=f.viewFor(p);view.getViewData=()=>'- stale prior editor contents';}
  await f.instance.refreshPanels();for(const {view} of f.app.workspace.leaves){assert(view.contentEl.classList.contains('wj-own-heading'),view.file.path);assert.equal(f.files.get(view.file.path),snapshots.get(view.file.path));}assert.equal(f.writes.length,0);
});
test('custom leading H1 stays intact; body-only heading keeps native title; navigation and unload clean up',async()=>{
  const f=load();await f.instance.onload();const p=ROOT+'/Weeks/2026-W40.md';f.files.set(p,'---\naliases: []\n---\n\n# My custom title\n\n# My section\n');const view=f.viewFor(p);await f.instance.refreshPanels();assert(view.contentEl.classList.contains('wj-own-heading'));const before=f.files.get(p);assert.equal(f.writes.length,0);
  f.files.set(p,'Intro\n\n# A section\n');await f.instance.refreshPanels();assert(!view.contentEl.classList.contains('wj-own-heading'));
  f.files.set(p,before);await f.instance.refreshPanels();view.file=new f.TFile('Other.md');f.files.set('Other.md','# Custom\n');await f.instance.refreshPanels();assert(!view.contentEl.classList.contains('wj-own-heading'));assert.equal(view.contentEl.querySelector('.wj-setup'),null);
  view.file=new f.TFile(p);await f.instance.refreshPanels();f.instance.removePanels();assert(!view.contentEl.classList.contains('wj-own-heading'));assert.equal(view.contentEl.querySelector('.wj-setup'),null);assert.equal(f.writes.length,0);
});
test('past title presentation does not depend on candidates loading successfully',async()=>{
  const f=load();await f.instance.onload();const p=ROOT+'/Weeks/2026-W41.md';f.files.set(p,'# A preserved custom title\n');const view=f.viewFor(p);f.instance.engine.candidates=async()=>{throw new Error('Synthetic candidate failure');};await assert.rejects(f.instance.refreshPanels(),/candidate failure/);assert(view.contentEl.classList.contains('wj-own-heading'));assert.equal(f.writes.length,0);
});
test('panel shares source/reading document flow, reparents intact on mode switch, and retains its button',async()=>{
  const f=load({collapsed:false});await f.instance.onload();f.files.set(DEST,'# Current\n');f.files.set(SOURCE,'- [ ] Task\n  Notes\n');const view=f.viewFor(DEST);await f.instance.refreshPanels();const state=f.instance.panelStates.get(view.contentEl);assert.equal(state.panel.parentElement,f.instance.documentHost(view));assert.notEqual(state.panel.parentElement,view.contentEl);
  const button=state.action;f.files.set(SOURCE,f.files.get(SOURCE)+'- [ ] Second\n');await f.instance.refreshPanels();assert.equal(state.action,button);
  view.contentEl.querySelector('.markdown-source-view').remove();view.mode='preview';view.mountHost();await f.instance.refreshPanels();assert.equal(state.panel.parentElement,f.instance.documentHost(view));assert.equal(state.action,button);
  const css=fs.readFileSync(path.join(__dirname,'../styles.css'),'utf8');assert(!/max-height|overflow\s*:\s*(auto|scroll|hidden)/.test(css));assert(!css.includes('wj-has-setup'));assert(css.includes('.wj-bring-all'));assert(css.includes('pointer:coarse'));
});
test('weekly flat paths and optional month-of-start paths are exact, including cross-year fortnights',async t=>{
  const f=fixture(t);for(const [key,folder] of [['2027-W01','Weeks'],['2026-F22','Months/2026-10'],['2026-F26','Months/2026-12'],['2018-F27','Months/2018-12'],['2024-M02','Months/2024-02'],['2027-M01','Months/2027-01']]){const p=period(key),target=await f.engine.openPeriod(p);assert.equal(target,ROOT+'/'+folder+'/'+p.filename);assert.equal(f.engine.periodForPath(target).key,key);assert.equal(f.read(target),'# '+p.title+'\n\n');}
});
test('legacy flat and nested notes reopen in place without creating, moving or rewriting anything',async t=>{
  const f=fixture(t);for(const [key,relative] of [['2026-F22','Fortnights/2026-F22.md'],['2026-M11','Months/2026-M11.md'],['2025-W01','Weeks/2025/2025-W01.md']]){const target=ROOT+'/'+relative;f.put(target,'# Custom\nPreserve me\n');const writes=f.writes.length;assert.equal(await f.engine.openPeriod(period(key)),target);assert.equal(f.writes.length,writes);assert.equal(f.read(target),'# Custom\nPreserve me\n');}
});
test('duplicates across legacy and month folders stop creation instead of choosing or overwriting',async t=>{
  const f=fixture(t);f.put(ROOT+'/Fortnights/2026-F22.md','Legacy');f.put(ROOT+'/Months/2026-10/2026-F22.md','Nested');await assert.rejects(f.engine.openPeriod(period('2026-F22')),/Multiple notes/);assert.equal(f.writes.length,0);
});
test('clean install exposes only weekly settings and never creates notes at startup',async()=>{const f=load({period:'monthly'},{legacyFolder:false});await f.instance.onload();assert.equal(f.instance.settings.period,'weekly');assert.equal(f.files.size,0);assert.equal(f.folders.size,0);f.instance.settingTabs[0].display();assert(!f.settings.some(s=>s.name==='Note period'));const created=await f.instance.engine.openWeek();assert.equal(created.slice(0,created.lastIndexOf('/')),'Weekly Journal');assert(![...f.files.keys()].some(p=>p.startsWith('Weekly Journal/Months/')));});

test('interrupted v0.2 legacy fortnight transfer remains recoverable after folder-policy upgrade',async()=>{
  const old=load(null,{bundlePath:path.join(__dirname,'../dist/weekly-journal-pilot-0.2.0/weekly-journal-pilot/main.js')});await old.instance.onload();const prior=period('2026-F21'),current=period('2026-F22'),source=ROOT+'/Fortnights/'+prior.filename,dest=ROOT+'/Fortnights/'+current.filename;old.files.set(source,'# Prior\n- [ ] Legacy fortnight task\n  Full context\n');old.files.set(dest,'# Current\n');const candidate=(await old.instance.engine.candidates(dest))[0],plan=await old.instance.engine.plan(candidate,dest),cas=old.instance.engine.io.cas;old.instance.engine.io.cas=async(...args)=>{await cas(...args);if(args[0]===dest)throw new Error('Crash after destination');};await assert.rejects(old.instance.engine.apply(plan));const fresh=load();for(const [p,text] of old.files)fresh.files.set(p,text);for(const p of old.folders)fresh.folders.add(p);await fresh.instance.onload();await fresh.instance.engine.recover(plan.id);assert.equal(fresh.files.get(source),plan.sourceAfter);assert.equal(fresh.files.get(dest),plan.destAfter);assert.equal(await fresh.instance.engine.openPeriod(current),dest);assert(![...fresh.files.keys()].some(p=>p.startsWith(ROOT+'/Months/')));
});
