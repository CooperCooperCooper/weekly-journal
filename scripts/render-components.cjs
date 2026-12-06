'use strict';
// Serialise the actual compiled panel into a synthetic, standalone screenshot
// fixture. This does not launch or control Obsidian or load a user's vault.
const fs=require('node:fs'),path=require('node:path'),{load}=require('../test/harness.cjs'),core=require('../src/core');
const project=path.resolve(__dirname,'..'),version=require('../manifest.json').version,out=path.join(project,'work','review-'+version);fs.mkdirSync(out,{recursive:true});
(async()=>{
  const f=load();await f.instance.onload();const period=core.periodFromKey('2026-W45'),dest='Weekly Journal Pilot/Weeks/'+period.filename;
  f.files.set(dest,core.weeklyText(period));
  const source='Weekly Journal Pilot/Weeks/'+core.periodFromKey('2026-W44').filename;
  f.files.set(source,'- [ ] Book car service\n  - Ask about the noise when braking.\n  - [x] Find the phone number\n\n- [ ] Leave this task in last week\n  - Unselected context stays here.\n');
  const view=f.viewFor(dest,{mode:'preview'});const note=view.host;
  note.createEl('h1',{text:core.weeklyLabel(period)});note.createEl('p',{text:'2026 · Week 45'});note.createEl('h2',{text:'Weekend highlights'});note.createEl('p',{text:'Fictional weekend notes for layout review.'});note.createEl('h2',{text:'Goals for the week'});const task=note.createEl('label',{cls:'task-list-item'}),input=task.createEl('input');input.setAttribute('type','checkbox');task.createEl('span',{text:'Try a normal Markdown checkbox'});note.createEl('h2',{text:'Notes'});await f.instance.refreshPanels();
  const css=fs.readFileSync(path.join(project,'styles.css'),'utf8');
  const name='weekly-note';
  const html=`<!doctype html><html><head><meta charset="utf-8"><title>Journal ${version} component preview</title><style>
      :root{color-scheme:dark;--background-modifier-border:#383838;--text-normal:#ddd;--text-muted:#aaa;--text-error:#ffaaaa;--link-color:#b9a0ff;--font-ui-small:14px;--font-ui-smaller:12px;--font-medium:600;--cursor:pointer;--font-interface:Segoe UI,sans-serif;--interactive-accent:#aa88ff;--background-modifier-hover:#303030;}
      *{box-sizing:border-box;}body{margin:0;background:#1e1e1e;color:var(--text-normal);font:15px/1.6 'Segoe UI',sans-serif;}main{max-width:780px;padding:22px 24px;margin:auto;}header{padding:0 4px 12px;color:#aaa;font-size:12px;}.view-content{min-height:300px;}.inline-title{font-size:24px;font-weight:600;margin:24px;}button{background:#363636;color:#eee;border:1px solid #464646;border-radius:5px;padding:4px 10px;font:inherit;}.markdown-source-view{padding:24px;}h1{font-size:25px;margin:24px 0;}label.task-list-item{display:flex;align-items:center;gap:8px;}input[type=checkbox]{accent-color:#a98aff;width:16px;height:16px;margin:0;}
      ${css}</style></head><body><main><header>Synthetic component render · v${version}</header>${view.contentEl.toHTML()}</main></body></html>`;
  fs.writeFileSync(path.join(out,name+'.html'),html);
  console.log(out);
})().catch(error=>{console.error(error);process.exitCode=1;});
