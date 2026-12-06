'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path'),{load}=require('./harness.cjs');
const source='Weekly Journal Pilot/Weeks/2026-W44.md',dest='Weekly Journal Pilot/Weeks/2026-W45.md';
test('archived v0.4.1 retains its historical toolbar behaviour',async()=>{
  const f=load({collapsed:false},{bundlePath:path.join(__dirname,'../dist/weekly-journal-pilot-0.4.1/weekly-journal-pilot/main.js')});await f.instance.onload();f.files.set(source,'# Prior\n- [ ] Task\n  Context\n');f.files.set(dest,'# Current\n');const view=f.viewFor(dest);await f.instance.refreshPanels();
  assert.equal(view.contentEl.querySelector('.wj-more'),null);assert.deepEqual(view.contentEl.querySelector('.wj-actions').querySelectorAll('button').map(b=>b.textContent),['Future Log']);
  await view.contentEl.querySelector('.wj-bring').fire('click');assert(f.files.get(dest).includes('- [ ] Task\n  Context\n'));
  const actions=view.contentEl.querySelector('.wj-actions');assert.deepEqual(actions.querySelectorAll('button').map(b=>b.textContent),['Future Log','Undo last move']);assert.equal(actions.querySelector('details'),null);
  await actions.querySelectorAll('button')[1].fire('click');assert.equal(f.files.get(dest),'# Current\n');assert(f.files.get(source).includes('- [ ] Task'));
  await view.contentEl.querySelector('.wj-actions').querySelector('button').fire('click');assert(f.app.workspace.opened.endsWith('Future Log.md'));assert(f.files.get(f.app.workspace.opened).includes('## December'));
});
test('both former More actions work from settings and existing command shortcuts remain',async()=>{
  const f=load();await f.instance.onload();f.files.set(dest,'# Current\n');f.viewFor(dest);await f.instance.refreshPanels();f.instance.settingTabs[0].display();let refreshes=0;f.instance.refreshPanels=async()=>{refreshes++;};
  await f.settings.find(s=>s.name==='Recheck previous week').button.click();assert.equal(refreshes,1);f.settings.find(s=>s.name==='Undo and recovery').button.click();assert.equal(f.modals.length,1);
  await f.instance.commands.find(c=>c.id==='refresh-setup').callback();assert.equal(refreshes,2);f.instance.commands.find(c=>c.id==='operations').callback();assert.equal(f.modals.length,2);assert.equal(f.writes.length,0);assert.equal(f.files.get(dest),'# Current\n');
});
