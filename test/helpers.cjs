'use strict';
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {JournalEngine,weekFromKey}=require('../src/core');
const ROOT='Weekly Journal Pilot',SOURCE=`${ROOT}/Weeks/2026 W44 - 26 October to 1 November.md`,DEST=`${ROOT}/Weeks/2026 W45 - 2 to 8 November.md`,FUTURE=`${ROOT}/Future/2026 Future Log.md`;
function fixture(t,{source='# Last week\n\n- [ ] Book car service\n  - Ask about braking.\n  - [x] Find the phone number\n\n- [ ] Keep this task here\n',dest='# This week\n\n',future='# Future Log\n\n## 2026-11-04\n- [ ] Review the plan\n\n## 2026-11-20\n- [ ] Leave this for later\n'}={}){
  const tempRoot=fs.realpathSync(os.tmpdir());
  const directory=fs.mkdtempSync(path.join(tempRoot,'weekly-journal-test-'));
  const file=p=>path.join(directory,...p.split('/'));
  const put=(p,text)=>{fs.mkdirSync(path.dirname(file(p)),{recursive:true});fs.writeFileSync(file(p),text);};
  const read=p=>fs.readFileSync(file(p),'utf8');
  const list=folder=>fs.existsSync(file(folder))?fs.readdirSync(file(folder)).filter(name=>fs.statSync(file(folder+'/'+name)).isFile()).map(name=>folder+'/'+name):[];
  put(SOURCE,source);put(DEST,dest);put(FUTURE,future);put('Daily Notes/02-Nov-26.md','# Existing daily note\nDo not touch.\n');put('.obsidian/core-plugins.json','{"daily-notes":true}\n');put('Reference.md','# Reference\n');put('attachment.png','synthetic attachment');
  const writes=[],hooks={};
  const io={
    async read(p){return read(p);},async exists(p){return fs.existsSync(file(p));},async listMarkdown(folder,recursive=false){const walk=dir=>fs.existsSync(file(dir))?fs.readdirSync(file(dir)).flatMap(name=>fs.statSync(file(dir+'/'+name)).isDirectory()?(recursive?walk(dir+'/'+name):[]):[dir+'/'+name]):[];return walk(folder).filter(p=>p.endsWith('.md'));},
    async create(p,text){if(hooks.beforeCreate)await hooks.beforeCreate(p);fs.mkdirSync(path.dirname(file(p)),{recursive:true});fs.writeFileSync(file(p),text,{flag:'wx'});writes.push(p);if(hooks.afterCreate)await hooks.afterCreate(p);},
    async cas(p,before,after){if(hooks.beforeCas)await hooks.beforeCas(p);if(read(p)!==before)throw new Error('Concurrent edit: nothing overwritten.');put(p,after);writes.push(p);if(hooks.afterCas)await hooks.afterCas(p);},
    async listRecords(folder){return list(folder).filter(p=>p.endsWith('.backup.json'));},async readRecord(p){return read(p);},async recordExists(p){return fs.existsSync(file(p));},
    async writeRecord(p,text){if(hooks.beforeProgress)await hooks.beforeProgress(p,text);put(p,text);},
    async writeBackup(p,text){if(fs.existsSync(file(p))){if(read(p)!==text)throw new Error('Immutable backup differs.');return;}fs.mkdirSync(path.dirname(file(p)),{recursive:true});fs.writeFileSync(file(p),text,{flag:'wx'});},
    resolveLink(link,source){const candidates=[link,path.posix.normalize(path.posix.join(path.posix.dirname(source),link))];for(const p of candidates)for(const ext of ['', '.md'])if(fs.existsSync(file(p+ext)))return p+ext;return null;}
  };
  const engine=()=>new JournalEngine(io,{root:ROOT,clock:()=>new Date('2026-11-02T00:00:00Z')});
  t.after(()=>{if(!fs.existsSync(directory))return;const resolved=fs.realpathSync(directory);if(path.dirname(resolved)!==tempRoot || !path.basename(resolved).startsWith('weekly-journal-test-'))throw new Error('Refusing cleanup outside the explicitly created temporary test vault.');fs.rmSync(resolved,{recursive:true,force:true});});
  return {directory,file,put,read,list,io,hooks,writes,engine:engine(),restart:engine,week:weekFromKey('2026-W45')};
}
module.exports={fixture,ROOT,SOURCE,DEST,FUTURE};
