'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),core=require('../src/core');
const {fixture,ROOT,SOURCE,DEST,FUTURE}=require('./helpers.cjs'),{load}=require('./harness.cjs');
function weekly(f,options={}){return new core.JournalEngine(f.io,{root:ROOT,weeklyOnly:true,weeklyTemplate:core.DEFAULT_WEEKLY_TEMPLATE,destinationHeading:'Goals for the week',offerRecent:true,clock:()=>new Date('2026-11-16T00:00:00Z'),...options});}
test('new weeks use the selected folder and carry forward across the old Weeks layout',async t=>{
  const f=fixture(t),e=weekly(f),week=core.periodFromKey;
  f.put(DEST,'- [ ] Previous task\n');
  assert.equal(await e.openWeek(week('2026-W45')),DEST);
  f.put(ROOT+'/Other/2026-W46.md','- [ ] Unrelated task\n');
  const next=await e.openWeek(week('2026-W46'));
  assert.equal(next,ROOT+'/'+week('2026-W46').filename);
  const move=await e.bringAll(await e.candidates(next),next);
  assert.equal(move.sourcePath,DEST);
  await weekly(f).undo(move.id);
  assert.equal(f.read(DEST),'- [ ] Previous task\n');
  const later=await e.openWeek(week('2026-W48'));
  assert.equal((await e.weeklySource(later)).path,next);
  assert.throws(()=>e.inScope(ROOT+'/Meeting.md'),/outside/);
  f.put(ROOT+'/Weeks/2026-W46.md','Duplicate week\n');
  await assert.rejects(e.openWeek(week('2026-W46')),/Multiple notes/);
});
test('new note header and template are ordinary Markdown; existing notes are not reformatted',async t=>{
  const f=fixture(t),e=weekly(f),p=core.periodFromKey('2026-W47'),file=await e.openWeek(p),text=f.read(file);
  assert.equal(text,'# 16 > 22 November\n\n2026 · Week 47\n\n## Weekend highlights\n\n## Goals for the week\n\n## Notes\n');
  assert.equal(core.weeklyText(core.periodFromKey('2026-W49'),'{{date_range}}'),'30 November > 6 December');
  assert.equal(core.headerEndOffset(text),text.indexOf('## Weekend highlights'));assert.equal(f.read(DEST),'# This week\n\n');
  e.weeklyTemplate='# {{date_range}}\n\n## My tasks\n- [ ] A regular weekly item\n';assert.equal(await e.openWeek(p),file);assert.equal(f.read(file),text);
  const next=await e.openWeek(core.periodFromKey('2026-W48'));assert(f.read(next).includes('## My tasks\n- [ ] A regular weekly item'));
});
test('weekly mode ignores Future Logs and non-weekly notes and chooses only one earlier source',async t=>{
  const f=fixture(t),e=weekly(f);assert((await e.candidates(DEST)).every(c=>c.path===SOURCE));assert(!f.writes.length);assert.equal(f.read(FUTURE).includes('Review the plan'),true);
  const next=await e.openWeek(core.periodFromKey('2026-W47'));const source=await e.weeklySource(next);assert.equal(source.path,DEST);assert(source.skipped);
  e.offerRecent=false;assert.equal(await e.weeklySource(next),null);assert.deepEqual(await e.candidates(next),[]);
  e.offerRecent=true;f.put(ROOT+'/Weeks/2026-W46.md','# An intentionally empty week\n');assert.equal((await e.weeklySource(next)).period.key,'2026-W46');assert.deepEqual(await e.candidates(next),[]);
});
test('ambiguous most-recent weeks stop rather than selecting one',async t=>{
  const f=fixture(t),e=weekly(f),target=await e.openWeek(core.periodFromKey('2026-W47'));f.put(ROOT+'/Weeks/2026-W45.md','# Duplicate\n');await assert.rejects(e.weeklySource(target),/Multiple notes/);
});
test('one batch moves every unchecked parent into the chosen heading; one Undo restores both files',async t=>{
  const source='# Prior\r\n- [ ] Same\r\n  Note\r\n  - [x] Child\r\n\r\n- [ ] Same\r\n  Other context\r\n- [x] Complete\r\n  - [ ] Remains under its completed parent\r\n';
  const dest='# Current\r\n\r\n## Goals for the week\r\n- [ ] Existing\r\n\r\n## Notes\r\nKeep this prose.\r\n',f=fixture(t,{source,dest}),e=weekly(f),items=await e.candidates(DEST);
  const [a,b]=await Promise.all([e.bringAll(items,DEST),e.bringAll(items,DEST)]);assert.equal(a.id,b.id);assert.equal(a.count,2);assert.equal((f.read(DEST).match(/- \[ \] Same/g)||[]).length,2);assert(f.read(DEST).indexOf('Other context')<f.read(DEST).indexOf('## Notes'));
  assert(f.read(DEST).includes('  - [x] Child\r\n'));assert(f.read(SOURCE).includes('- [x] Complete\r\n  - [ ] Remains under'));assert(!f.read(DEST).includes('^wj-'));assert(!f.read(DEST).includes('From [['));
  assert.equal(f.read(SOURCE),source);
  assert(f.read(DEST).includes('  - [x] Child\r\n- [ ] Same\r\n'));
  assert.equal((await weekly(f).bringAll(items,DEST)).id,a.id);await weekly(f).undo(a.id);assert.equal(f.read(SOURCE),source);assert.equal(f.read(DEST),dest);
});
test('new headings are added safely, code-fenced headings ignored, and duplicate headings rejected',()=>{
  const original='# Note\n\n```md\n## Tasks\n```\n\n## Notes\nUnchanged\n';const moved=core.insertUnderHeading(original,'- [ ] Item\n','Tasks');assert(moved.startsWith(original));assert(moved.endsWith('## Tasks\n\n- [ ] Item\n'));
  assert.throws(()=>core.insertUnderHeading('## Tasks\nA\n## Tasks\nB\n','- [ ] Item\n','Tasks'),/More than one/);
  const nested=core.insertUnderHeading('## Tasks\n### Small group\nNotes\n\n## Journal\nText\n','- [ ] Item\n','Tasks');assert(nested.indexOf('- [ ] Item')<nested.indexOf('## Journal'));
});
test('unsupported item or stale all-items list prevents the entire batch before writes or backups',async t=>{
  for(const source of ['# Prior\n- [ ] Safe\n- [ ] Unsafe [link](../x.md)\n','# Prior\n- [ ] Safe\n- [ ] Recurring 🔁 every week\n']){
    const f=fixture(t,{source}),e=weekly(f),items=await e.candidates(DEST),before=f.read(DEST);await assert.rejects(e.bringAll(items,DEST));assert.equal(f.read(SOURCE),source);assert.equal(f.read(DEST),before);assert.equal((await e.records()).length,0);
  }
  const f=fixture(t),e=weekly(f),items=await e.candidates(DEST);await assert.rejects(e.planAll(items.slice(0,1),DEST),/task list changed/);f.put(SOURCE,f.read(SOURCE)+'- [ ] Added later\n');await assert.rejects(e.bringAll(items,DEST),/changed/);assert.equal(f.writes.length,0);
});
test('batch internal block links survive and collisions stop all tasks',async t=>{
  const f=fixture(t,{source:'# Prior\n- [ ] One ^one\n  See [[#^two]]\n- [ ] Two ^two\n',dest:'# Current\n'}),e=weekly(f);const record=await e.bringAll(await e.candidates(DEST),DEST);assert(f.read(DEST).includes(`[[${DEST}#^two]]`));await e.undo(record.id);
  f.put(DEST,'# Current\nExisting ^two\n');await assert.rejects(e.bringAll(await e.candidates(DEST),DEST),/collision/);assert.equal(f.read(SOURCE),record.sourceBefore);
});
test('batch crash resumes without duplicates; later edits block whole-batch Undo',async t=>{
  const f=fixture(t),e=weekly(f),items=await e.candidates(DEST),plan=await e.planAll(items,DEST);f.hooks.afterCas=async p=>{if(p===DEST){delete f.hooks.afterCas;throw new Error('Interrupted batch');}};await assert.rejects(e.apply(plan),/Interrupted/);await weekly(f).recover(plan.id);assert.equal(f.read(DEST),plan.destAfter);assert.equal(f.read(SOURCE),plan.sourceAfter);
  f.put(DEST,f.read(DEST)+'Later writing\n');await assert.rejects(weekly(f).undo(plan.id),/Undo conflict/);assert(f.read(DEST).endsWith('Later writing\n'));
});
test('recorded tasks are skipped after restart even when source offsets change',async t=>{
  const f=fixture(t),e=weekly(f),items=await e.candidates(DEST);
  await e.bringAll(items,DEST);
  assert.deepEqual(await weekly(f).candidates(DEST),[]);
  f.put(SOURCE,'New context\n'+f.read(SOURCE)+'- [ ] Added later\n');
  const fresh=weekly(f),newItems=await fresh.candidates(DEST);
  assert.deepEqual(newItems.map(item=>item.task.title),['Added later']);
  await fresh.bringAll(newItems,DEST);
  assert.equal((f.read(DEST).match(/- \[ \] Book car service/g)||[]).length,1);
});
test('compiled weekly UI has one bulk action, no navigation/settings/Future controls, and a real editor widget',async()=>{
  const f=load();await f.instance.onload();f.files.set(SOURCE,'# Prior\n- [ ] Task one\n  Notes\n- [ ] Task two\n');const text=core.weeklyText(core.periodFromKey('2026-W45'));f.files.set(DEST,text);const view=f.viewFor(DEST);await f.instance.refreshPanels();const state=f.instance.panelStates.get(view.contentEl);
  assert.equal(view.widgetPosition,text.indexOf('## Weekend highlights'));assert.equal(state.panel.parentElement.className,'wj-editor-widget');assert.equal(state.panel.textContent,'populate from previous week');assert.equal(state.panel.querySelectorAll('button').length,1);assert(!state.panel.textContent.includes('Future'));assert.equal(f.files.get(DEST),text);
  await state.action.fire('click');assert.equal(f.modals.length,0);assert(f.files.get(DEST).includes('Task one'));assert(f.files.get(DEST).includes('Task two'));assert.equal(state.action.disabled,true);await f.notices.find(n=>typeof n.content!=='string').content.querySelector('button').fire('click');assert.equal(f.files.get(DEST),text);
});
test('native settings save template and destination without rewriting notes or creating optional periods',async()=>{
  const f=load({period:'monthly'});await f.instance.onload();f.files.set(DEST,'# Preserve exactly\n');f.instance.settingTabs[0].display();const find=name=>f.settings.find(s=>s.name===name);
  assert(!find('Note period'));assert(!find('Animate menus'));assert(!f.instance.commands.some(c=>c.id==='open-future-log'));assert.equal(f.instance.engine.period,'weekly');
  find('Weekly note template').textarea.change('# {{date_range}}\n\n## Custom\n');assert.equal(find('Destination heading').dropdown.options.Custom,'Custom');find('Destination heading').dropdown.change('Custom');find('Use an earlier week if last week is missing').toggle.change(false);await f.instance.preferences.hide();
  assert.equal(f.instance.settings.destinationHeading,'Custom');assert.equal(f.instance.engine.offerRecent,false);assert.equal(f.files.get(DEST),'# Preserve exactly\n');assert(![...f.files.keys()].some(p=>p.includes('/Months/')||p.includes('/Future/')));
});
test('Reading view inserts controls after the real heading and metadata; repeated refresh retains the panel',async()=>{
  const f=load();await f.instance.onload();f.files.set(DEST,core.weeklyText(core.periodFromKey('2026-W45')));const view=f.viewFor(DEST,{mode:'preview'});const heading=view.host.createEl('h1',{text:'2–8 November'}),meta=view.host.createEl('p',{text:'2026 · Week 45'}),body=view.host.createEl('h2',{text:'Weekend highlights'});await f.instance.refreshPanels();const state=f.instance.panelStates.get(view.contentEl);assert.equal(meta.nextElementSibling,state.panel);assert.equal(state.panel.nextElementSibling,body);const original=state.action;await f.instance.refreshPanels();assert.equal(state.action,original);assert.equal(heading.textContent,'2–8 November');
});

test('hidden checkbox blocks are ignored and visible tasks retain literal markers, nested comments and CRLF on Undo',async t=>{
  const source=[
    '---','example: "%%"','---','```md','%%','```',
    '%%','- [ ] Hidden one','```','%%',
    '<!--','- [ ] Hidden two','-->',
    'Literal `%%` and escaped \\%%.',
    '- [ ] Visible %%inline%%','  %%','  - [ ] Hidden child','  %%',
    '- [ ] Visible again','%%','- [ ] Unclosed hidden task',''
  ].join('\r\n');
  const dest='%%\r\n## Goals for the week\r\n%%\r\n## Goals for the week\r\n';
  const f=fixture(t,{source,dest}),e=weekly(f),items=await e.candidates(DEST);
  assert.deepEqual(items.map(c=>c.task.title),['Visible %%inline%%','Visible again']);
  const op=await e.bringAll(items,DEST);
  assert(!/Hidden one|Hidden two|Unclosed hidden task/.test(f.read(DEST)));
  assert(f.read(DEST).includes('  %%\r\n  - [ ] Hidden child\r\n  %%'));
  assert(f.read(SOURCE).includes('%%\r\n- [ ] Hidden one'));
  await weekly(f).undo(op.id);
  assert.equal(f.read(SOURCE),source);assert.equal(f.read(DEST),dest);
});
test('a comment crossing the task boundary or destination insertion point blocks both writes',async t=>{
  for(const [source,dest] of [
    ['- [ ] Visible\n  %% opening comment\n- [ ] Hidden\n%%\n','# Current\n'],
    ['- [ ] Visible\n','## Goals for the week\n%%\n## Hidden heading\n']
  ]){
    const f=fixture(t,{source,dest}),e=weekly(f);
    await assert.rejects(e.bringAll(await e.candidates(DEST),DEST),/manual review|unfinished comment/);
    assert.equal(f.read(SOURCE),source);assert.equal(f.read(DEST),dest);assert.equal((await e.records()).length,0);
  }
});
test('native task index disagreement stops a move before backups or writes',async t=>{
  const f=fixture(t,{source:'%% example %%\n- [ ] Task\n'}),e=weekly(f);
  f.io.verifyTaskLines=(path,tasks)=>{assert.equal(path,SOURCE);assert.equal(tasks[0].lineNumber,1);throw Error('Index mismatch');};
  await assert.rejects(e.bringAll(await e.candidates(DEST),DEST),/Index mismatch/);
  assert.equal(f.writes.length,0);assert.equal((await e.records()).length,0);
});
test('folder and section choices support existing and custom values and survive reload',async()=>{
  const f=load({destinationHeading:'My old heading'});f.folders.add('Journals');
  await f.instance.onload();f.instance.settingTabs[0].display();
  const setting=name=>f.settings.find(row=>row.name===name);
  const folder=setting('Journal folder'),section=setting('Destination heading');
  assert.equal(section.dropdown.value,'My old heading');
  assert(!setting('Apply changes'));
  assert(section.text.inputEl.hidden);
  await folder.button.click();
  let picker=f.modals.at(-1);
  assert.deepEqual([...picker.getSuggestions('JOURNALS')].map(item=>item.path),['Journals']);
  await picker.onChooseSuggestion({path:'Journals'});
  section.dropdown.change('');section.text.change('Follow-ups');
  assert(!section.text.inputEl.hidden);
  await f.instance.preferences.hide();
  const again=load(f.instance.settings);await again.instance.onload();
  assert.equal(again.instance.engine.root,'Journals');assert.equal(again.instance.engine.destinationHeading,'Follow-ups');
  await folder.button.click();picker=f.modals.at(-1);
  const item=picker.getSuggestions('Journals/New')[0];assert(item.isNew);
  await picker.onChooseSuggestion(item);
  assert.equal(f.instance.engine.root,'Journals/New');
});

test('settings group each control and show all six examples using the actual template formatter',async()=>{
  const f=load();await f.instance.onload();
  const tab=f.instance.settingTabs[0];tab.display();
  assert.deepEqual(tab.containerEl.querySelectorAll('h3').map(el=>el.textContent),['Weekly notes','Carry-forward','History and troubleshooting']);
  const keys=tab.containerEl.querySelectorAll('dt').map(el=>el.textContent);
  assert.deepEqual(keys,['{{date_range}}','{{year}}','{{week}}','{{week_key}}','{{start_date}}','{{end_date}}']);
  const period=core.weekForDate(core.calendarDate());
  assert.deepEqual(tab.containerEl.querySelectorAll('dd').map(el=>el.textContent),keys.map(key=>core.weeklyText(period,key)));
});

test('fresh installs use Weekly Journal; folder, custom settings and orphaned history survive upgrades',async()=>{
  for(const [data,legacy,history,expected] of [[null,false,false,'Weekly Journal'],[null,true,false,'Weekly Journal Pilot'],[{},false,true,'Weekly Journal Pilot'],[{root:'Journal/Archive'},true,true,'Journal/Archive']]){
    const f=load(data,{legacyFolder:legacy});
    if(history)f.folders.add('.obsidian/plugins/weekly-journal-pilot/operations');
    await f.instance.onload();assert.equal(f.instance.engine.root,expected);assert.equal(f.writes.length,0);
  }
});
test('autosave coalesces typing, keeps the last valid template and saves other changes independently',async()=>{
  const f=load();await f.instance.onload();const tab=f.instance.preferences;tab.display();
  const find=n=>f.settings.find(s=>s.name===n);
  const area=find('Weekly note template').textarea,toggle=find('Use an earlier week if last week is missing').toggle;
  area.change('First');area.change('Second');
  await new Promise(resolve=>setTimeout(resolve,425));
  await tab.flush();assert.equal(f.instance.engine.weeklyTemplate,'Second');
  const writes=f.writes.filter(([action])=>action==='settings');assert.equal(writes.length,1);
  area.change('');await toggle.change(false);await tab.hide();
  assert.equal(f.instance.settings.weeklyTemplate,'Second');assert.equal(f.instance.settings.offerRecent,false);
});

test('folder picker works after creation and older moves can be undone after switching folders and restarting',async()=>{
  const f=load(null,{legacyFolder:false});
  await f.instance.onload();
  const engine=f.instance.engine, week=key=>core.periodFromKey(key);
  const source=await engine.openWeek(week('2026-W48'));
  const dest=await engine.openWeek(week('2026-W49'));
  // The old install could create notes before settings were ever saved.
  const reload=async(data)=>{
    const next=load(data,{legacyFolder:false});
    for(const [path,value] of f.files) next.files.set(path,value);
    for(const folder of f.folders) next.folders.add(folder);
    await next.instance.onload();
    return next;
  };
  assert.equal((await reload(null)).instance.settings.root,'Weekly Journal');
  f.instance.preferences.display();
  const history=f.settings.find(row=>row.name==='Undo and recovery');
  history.button.click();const modal=f.modals.at(-1);
  await modal.onOpen();assert.match(modal.contentEl.textContent,/No tasks have been carried forward/);
  assert.equal(modal.contentEl.querySelectorAll('button').length,0);
  f.files.set(source,'- [ ] Trial task\n');
  const move=await engine.bringAll(await engine.candidates(dest),dest);
  const pickerRow=f.settings.find(row=>row.name==='Journal folder');
  assert(!pickerRow.disabled);await pickerRow.button.click();
  await f.modals.at(-1).onChooseSuggestion({path:'Journals/New'});
  const next=await reload(f.instance.settings), current=next.instance.engine;
  assert.equal(current.root,'Journals/New');
  const newDest=await current.openWeek(week('2026-W49'));
  assert.equal(newDest,'Journals/New/'+week('2026-W49').filename);assert.equal((await current.candidates(newDest)).length,0);
  assert.equal(next.files.get(dest),move.destAfter);
  next.instance.commands.find(command=>command.id==='operations').callback();
  const moves=next.modals.at(-1);await moves.onOpen();
  assert.match(moves.contentEl.textContent,/Tasks carried forward/);
  assert.equal(moves.contentEl.querySelector('button').textContent,'Undo move');
  await moves.contentEl.querySelector('button').fire('click');
  assert.equal(next.files.get(source),move.sourceBefore);assert.equal(next.files.get(dest),move.destBefore);
  assert.match(moves.contentEl.textContent,/Move undone/);
});

test('an interrupted creation can be finished before switching folders',async()=>{
  const f=load();await f.instance.onload();
  const e=f.instance.engine,dest=ROOT+'/Weeks/2026-W49.md';
  const record=e.makeRecord({type:'create',destPath:dest,destBefore:'',destAfter:'# My week\n'});
  await e.save(record);
  await f.instance.preferences.change('root','New folder');assert.equal(e.root,ROOT);
  f.instance.commands.find(command=>command.id==='operations').callback();
  const modal=f.modals.at(-1);await modal.onOpen();
  assert.match(modal.contentEl.textContent,/Note creation interrupted/);
  await modal.contentEl.querySelector('button').fire('click');
  assert.equal(f.files.get(dest),record.destAfter);
  await f.instance.preferences.change('root','New folder');assert.equal(e.root,'New folder');
});
