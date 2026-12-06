'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {load}=require('./harness.cjs');
test('compiled plugin loads with Obsidian, its CodeMirror modules and Node crypto; startup never writes vault notes or settings',async()=>{
  const f=load();await f.instance.onload();assert.equal(f.writes.length,0);assert.equal(f.instance.ribbons[0].icon,'notebook-pen');assert.equal(f.instance.commands.length,3);assert.equal(f.instance.settings.root,'Weekly Journal Pilot');f.instance.cleanups.forEach(cleanup=>cleanup());
});
test('compiled plugin creates ordinary weekly Markdown from the default template and reuses it',async()=>{
  const f=load();await f.instance.onload();await f.instance.openWeek();const opened=f.app.workspace.opened;assert.equal(opened.slice(0,opened.lastIndexOf('/')),'Weekly Journal Pilot');assert.match(f.files.get(opened),/^# [^\n]+\n\n\d{4} · Week \d{1,2}\n/);assert(f.files.get(opened).includes('## Weekend highlights'));assert(f.files.get(opened).includes('## Goals for the week'));assert(f.files.get(opened).includes('## Notes'));assert.equal([...f.files.keys()].filter(p=>p.endsWith('.md')).length,1);await f.instance.openWeek();assert.equal([...f.files.keys()].filter(p=>p.endsWith('.md')).length,1);
});
test('Vault.process adapter refuses a dirty editor buffer before writing',async()=>{
  const f=load();await f.instance.onload();const p='Weekly Journal Pilot/Weeks/2026-W45.md';f.files.set(p,'# Saved\n');const view=new f.MarkdownView();view.file=new f.TFile(p);view.getMode=()=> 'source';view.editor={getValue:()=> '# Unsaved user work\n'};f.app.workspace.leaves=[{view}];await assert.rejects(f.instance.engine.io.cas(p,'# Saved\n','# Replacement\n'),/Unsaved editor/);assert.equal(f.files.get(p),'# Saved\n');assert(!f.writes.some(write=>write[0]==='process'));
});
test('Vault.process adapter rejects disk changes even if the editor is clean',async()=>{
  const f=load();await f.instance.onload();const p='Weekly Journal Pilot/Weeks/2026-W45.md';f.files.set(p,'Newer disk text');await assert.rejects(f.instance.engine.io.cas(p,'Old text','Replacement'),/Concurrent edit/);assert.equal(f.files.get(p),'Newer disk text');
});
test('unsafe persisted folder prevents startup before any writes',async()=>{const f=load({root:'../outside'});await assert.rejects(f.instance.onload(),/Unsafe/);assert.equal(f.writes.length,0);});
test('dirty source editor appearing after preview stops the whole transfer before destination or backup writes',async()=>{
  const f=load();await f.instance.onload();const source='Weekly Journal Pilot/Weeks/2026-W44.md',dest='Weekly Journal Pilot/Weeks/2026-W45.md';f.files.set(source,'# Prior\n- [ ] Selected\n');f.files.set(dest,'# Current\n');const candidate=(await f.instance.engine.candidates(dest))[0],plan=await f.instance.engine.plan(candidate,dest);const view=new f.MarkdownView();view.file=new f.TFile(source);view.getMode=()=> 'source';view.editor={getValue:()=> '# Prior\n- [ ] Selected and edited\n'};f.app.workspace.leaves=[{view}];await assert.rejects(f.instance.engine.apply(plan),/Unsaved editor/);assert.equal(f.files.get(dest),'# Current\n');assert.equal(f.writes.length,0);
});
