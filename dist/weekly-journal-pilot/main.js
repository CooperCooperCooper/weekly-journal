// Generated local desktop pilot. Edit src/, then run npm run build.
'use strict';
const {Plugin,PluginSettingTab,Setting,MarkdownView,TFile,TFolder,Modal,Notice,normalizePath} = require('obsidian');
const core = (() => { const module = {exports:{}}; const exports = module.exports;
'use strict';

const {createHash, randomUUID} = require('crypto');
const MAX_NOTE = 1_000_000;
const sha = text => createHash('sha256').update(text, 'utf8').digest('hex');
const copy = object => JSON.parse(JSON.stringify(object));
const fail = message => { throw new Error(message); };
function safePath(path) {
  if (typeof path !== 'string' || !path || path.length > 220 || /[\\:\x00-\x1f<>"|?*#\[\]]/.test(path) || path.startsWith('/') || path.endsWith('/')) fail('Unsafe vault-relative path.');
  const parts = path.split('/');
  if (parts.some(part => !part || part.startsWith('.') || /[. ]$/.test(part) || /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)/i.test(part))) fail('Unsafe path segment.');
  return path;
}
const iso = date => date.toISOString().slice(0, 10);
function calendarDate(now = new Date()) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-NZ', {timeZone:'Pacific/Auckland',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(now).map(part => [part.type, part.value]));
  return new Date(Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day)));
}
function weekForDate(date) {
  const monday = new Date(date); monday.setUTCDate(monday.getUTCDate() - (monday.getUTCDay() + 6) % 7);
  const sunday = new Date(monday); sunday.setUTCDate(sunday.getUTCDate() + 6);
  const thursday = new Date(monday); thursday.setUTCDate(thursday.getUTCDate() + 3);
  const year = thursday.getUTCFullYear();
  const jan4 = new Date(Date.UTC(year, 0, 4)); jan4.setUTCDate(jan4.getUTCDate() - (jan4.getUTCDay() + 6) % 7);
  const number = Math.round((monday - jan4) / 604800000) + 1;
  const key = `${year}-W${String(number).padStart(2, '0')}`;
  const month = d => new Intl.DateTimeFormat('en-NZ', {month:'long', timeZone:'UTC'}).format(d);
  const range = monday.getUTCMonth() === sunday.getUTCMonth() && monday.getUTCFullYear() === sunday.getUTCFullYear()
    ? `${monday.getUTCDate()} to ${sunday.getUTCDate()} ${month(sunday)}`
    : `${monday.getUTCDate()} ${month(monday)}${monday.getUTCFullYear() !== sunday.getUTCFullYear() ? ` ${monday.getUTCFullYear()}` : ''} to ${sunday.getUTCDate()} ${month(sunday)}${monday.getUTCFullYear() !== sunday.getUTCFullYear() ? ` ${sunday.getUTCFullYear()}` : ''}`;
  return {key, from:iso(monday), to:iso(sunday), filename:`${year} W${String(number).padStart(2, '0')} - ${range}.md`, title:`${year} W${String(number).padStart(2, '0')} | ${range}`};
}
function weekFromKey(key) {
  const match = /^(\d{4})-W(\d{2})$/.exec(key);
  if (!match) fail('Invalid ISO week.');
  const day = new Date(Date.UTC(Number(match[1]), 0, 4)); day.setUTCDate(day.getUTCDate() - (day.getUTCDay() + 6) % 7 + (Number(match[2]) - 1) * 7);
  const week = weekForDate(day); if (week.key !== key) fail('Invalid ISO week.'); return week;
}
function previousWeek(week) { const date = new Date(`${week.from}T00:00:00Z`); date.setUTCDate(date.getUTCDate() - 7); return weekForDate(date); }
function keyFromFilename(path) { const match = /^(\d{4})[ -]W(\d{2})(?:[ .-]|$)/.exec(path.slice(path.lastIndexOf('/')+1)); if (!match) return null; try { return weekFromKey(`${match[1]}-W${match[2]}`).key; } catch { return null; } }
function validDate(value) { if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false; const date = new Date(`${value}T00:00:00Z`); return !Number.isNaN(date.valueOf()) && iso(date) === value; }
function tokenize(text) {
  const lines = []; let start = 0;
  for (const match of text.matchAll(/[^\r\n]*(?:\r\n|\n|\r|$)/g)) {
    if (!match[0]) break;
    const raw = match[0], eol = /(?:\r\n|\n|\r)$/.exec(raw)?.[0] || '';
    lines.push({text:raw.slice(0, raw.length - eol.length),eol,start,end:start + raw.length}); start += raw.length;
  }
  return lines;
}
function parseTasks(text) {
  if (text.length > MAX_NOTE) fail('Note is too large for this pilot (1 MB limit).');
  const lines = tokenize(text), tasks = []; let fence = null, frontmatter = lines[0]?.text === '---', heading = '';
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (frontmatter) { if (i > 0 && /^(---|\.\.\.)$/.test(line.text)) frontmatter = false; continue; }
    const marker = /^ {0,3}(`{3,}|~{3,})/.exec(line.text);
    if (fence) { if (marker && marker[1][0] === fence[0] && marker[1].length >= fence.length) fence = null; continue; }
    if (marker) { fence = marker[1]; continue; }
    if (/^#{1,6} /.test(line.text)) heading = line.text.replace(/^#+\s*/, '');
    const parent = /^([-*+]) \[([^\]])\] (.+)$/.exec(line.text); if (!parent) continue;
    let last = i;
    for (let j = i + 1; j < lines.length;) {
      if (!lines[j].text.trim()) { let next = j + 1; while (next < lines.length && !lines[next].text.trim()) next++; if (next < lines.length && /^[ \t]+\S/.test(lines[next].text)) { last = next; j = next + 1; continue; } break; }
      if (!/^[ \t]+/.test(lines[j].text)) break;
      last = j++;
    }
    const raw = text.slice(line.start, lines[last].end);
    const status = parent[2];
    const reason = ![' ', 'x', 'X'].includes(status) ? 'Custom task status: manual review required.'
      : /^(\s*)[-*+] \[[^ xX\]]\]/m.test(raw.slice(line.text.length)) ? 'Nested custom task status: manual review required.'
      : /(?:^|\s)(?:🔁|🔂|every\s+(?:day|week|month))/i.test(raw) ? 'Recurring tasks are unsupported in this pilot.'
      : /<!--\s*weekly-journal:/.test(raw) ? 'Existing migration marker: reconcile the operation first.' : null;
    if (status === ' ' || reason) tasks.push({start:line.start,end:lines[last].end,first:line.text,eol:line.eol,raw,title:parent[3].replace(/\s+\^[\w-]+\s*$/, ''),heading,reason,anchor:/\s\^([\w-]+)\s*$/.exec(line.text)?.[1] || null});
    // Completed parents never expose their unchecked children as independent candidates.
    i = last;
  }
  return tasks;
}
function scheduledFor(task, week) {
  const explicit = task.first.match(/\b\d{4}-\d{2}-\d{2}\b/g) || [];
  const headingDates = task.heading.match(/\b\d{4}-\d{2}-\d{2}\b/g) || [];
  const dates = explicit.length ? explicit : headingDates;
  if (dates.length) return dates.length === 1 && validDate(dates[0]) && dates[0] >= week.from && dates[0] <= week.to;
  const match = /\b(\d{4})[ -]W(\d{2})\b/.exec(task.heading);
  return Boolean(match && `${match[1]}-W${match[2]}` === week.key);
}
function eolOf(text) { return text.includes('\r\n') ? '\r\n' : '\n'; }
function appendBlock(text, block) { const eol = eolOf(text); const separator = text.endsWith(eol + eol) ? '' : text.endsWith(eol) ? eol : eol + eol; return text + separator + block; }
function rewriteBlock(raw, sourcePath, destPath, anchorMap, resolver) {
  // Markdown relative destinations need a full Markdown parser; fail closed in this pilot.
  if (/!?\[[^\]\n]*\]\((?!https?:\/\/|mailto:|obsidian:)[^)]*\)/i.test(raw) || /!?(?:\[[^\]\n]+\])\[[^\]\n]*\]/.test(raw) || /<(?:a|img|iframe|source)\b[^>]*(?:href|src)\s*=/i.test(raw)) fail('Relative, fragment, HTML or reference-style Markdown links need manual review in this pilot.');
  let result = raw.replace(/\s\^([\w-]+)(?=\r?$)/gm, (all, id) => anchorMap[id] ? ` ^${anchorMap[id]}` : all);
  result = result.replace(/(!?)\[\[([^\]\n]+)\]\]/g, (whole, embed, value) => {
    const pipe = value.indexOf('|'), target = pipe < 0 ? value : value.slice(0, pipe), alias = pipe < 0 ? '' : value.slice(pipe);
    const hash = target.indexOf('#'), link = hash < 0 ? target : target.slice(0, hash), fragment = hash < 0 ? '' : target.slice(hash);
    const resolved = link ? resolver(link, sourcePath) : sourcePath;
    if (!resolved) fail(`Unresolved link needs manual review: ${target}`);
    const mapped = resolved === sourcePath && fragment.startsWith('#^') && anchorMap[fragment.slice(2)];
    if(fragment && !mapped)fail('Heading links and links to unmoved blocks need manual review in this pilot.');
    return `${embed}[[${mapped ? destPath : resolved}${mapped ? `#^${mapped}` : fragment}${alias}]]`;
  });
  return result;
}

class JournalEngine {
  constructor(io, {root='Weekly Journal Pilot', journalDir='.obsidian/plugins/weekly-journal-pilot/operations', clock=()=>new Date()} = {}) {
    this.io = io; this.root = safePath(root); this.weeks = `${this.root}/Weeks`; this.future = `${this.root}/Future`; this.journalDir = journalDir; this.clock = clock; this.tail = Promise.resolve();
    if (!/^\.[^/]+\/plugins\/weekly-journal-pilot\/operations$/.test(journalDir)) fail('Operation storage must be inside this plugin directory.');
  }
  queue(fn) { const result = this.tail.then(fn); this.tail = result.catch(()=>{}); return result; }
  inScope(path) { safePath(path); if (!(path.startsWith(this.weeks + '/') || path.startsWith(this.future + '/')) || !path.endsWith('.md')) fail('Write is outside the configured journal folders.'); }
  async records() {
    const records = [];
    for (const path of await this.io.listRecords(this.journalDir)) {
      if(!path.endsWith('.backup.json'))continue;
      const record = JSON.parse(await this.io.readRecord(path));
      if (record.version !== 1 || !/^[a-f0-9-]{36}$/.test(record.id) || path !== `${this.journalDir}/${record.id}.backup.json`) fail('Unrecognised operation backup; stop and inspect it.');
      this.inScope(record.destPath); if (record.sourcePath) this.inScope(record.sourcePath);
      for (const key of ['destBefore','destAfter',...(record.sourcePath ? ['sourceBefore','sourceAfter'] : [])]) if (typeof record[key] !== 'string' || sha(record[key]) !== record.hashes[key]) fail('Operation backup checksum mismatch. Stop and inspect backups.');
      const progressPath=`${this.journalDir}/${record.id}.json`;
      if(await this.io.recordExists(progressPath)){
        let progress;try{progress=JSON.parse(await this.io.readRecord(progressPath));}catch{fail(`Operation progress is unreadable. Immutable backup is retained: ${path}`);}
        if(progress.id!==record.id || !['prepared','destination-written','done','undoing','undone','cancelled'].includes(progress.status))fail('Invalid progress record. Immutable backup is retained.');
        record.status=progress.status;
      }
      records.push(record);
    }
    return records;
  }
  async pending() { return (await this.records()).filter(record => ['prepared','destination-written','undoing'].includes(record.status)); }
  async assertReady() { if ((await this.pending()).length) fail('An operation needs recovery. Open Weekly Journal recovery before making more changes.'); }
  async save(record) {
    const backup={...record,status:'prepared'};
    await this.io.writeBackup(`${this.journalDir}/${record.id}.backup.json`, JSON.stringify(backup,null,2));
    const progress={version:1,id:record.id,status:record.status};
    await this.io.writeRecord(`${this.journalDir}/${record.id}.json`, JSON.stringify(progress));
    const check = JSON.parse(await this.io.readRecord(`${this.journalDir}/${record.id}.json`));
    if (JSON.stringify(check) !== JSON.stringify(progress)) fail('Operation progress could not be verified. Immutable backup is retained.');
  }
  makeRecord(properties) {
    const record = {version:1,id:randomUUID(),createdAt:this.clock().toISOString(),status:'prepared',...properties,hashes:{}};
    for (const key of ['destBefore','destAfter',...(record.sourcePath ? ['sourceBefore','sourceAfter'] : [])]) record.hashes[key] = sha(record[key]);
    return record;
  }
  async findWeek(week) {
    const matches = (await this.io.listMarkdown(this.weeks)).filter(path => keyFromFilename(path) === week.key);
    if (matches.length > 1) fail(`Multiple notes match ${week.key}; resolve them manually.`);
    return matches[0] || null;
  }
  openWeek(week = weekForDate(calendarDate(this.clock()))) {
    return this.queue(async () => {
      await this.assertReady(); const found = await this.findWeek(week); if (found) return found;
      const path = `${this.weeks}/${week.filename}`; this.inScope(path); const text = `# ${week.title}\n\n`;
      const record = this.makeRecord({type:'create',destPath:path,destBefore:'',destAfter:text}); await this.save(record);
      // Exclusive create: never treat an already existing file as an empty note.
      try { await this.io.create(path, text); } catch (error) { if (await this.io.exists(path)) { record.status='cancelled'; await this.save(record); } throw error; }
      if (await this.io.read(path) !== text) fail('Created note changed; recovery is required.');
      record.status='done'; await this.save(record); return path;
    });
  }
  openFuture(year = calendarDate(this.clock()).getUTCFullYear()) {
    return this.queue(async () => {
      await this.assertReady(); if (!Number.isInteger(year) || year < 1900 || year > 9999) fail('Invalid year.');
      const path = `${this.future}/${year} Future Log.md`; this.inScope(path); if (await this.io.exists(path)) return path;
      const text = `# ${year} Future Log\n\n`;
      const record = this.makeRecord({type:'create',destPath:path,destBefore:'',destAfter:text}); await this.save(record);
      try { await this.io.create(path,text); } catch(error) { if (await this.io.exists(path)) {record.status='cancelled';await this.save(record);} throw error; }
      if(await this.io.read(path)!==text)fail('Created Future Log changed; recovery is required.');record.status='done';await this.save(record);return path;
    });
  }
  async candidates(destPath) {
    this.inScope(destPath); const key = keyFromFilename(destPath); if (!key || !destPath.startsWith(this.weeks + '/')) return [];
    const week = weekFromKey(key), prior = await this.findWeek(previousWeek(week));
    const inputs = []; if (prior) inputs.push({path:prior,group:'Unfinished last week'});
    for (const year of new Set([week.from.slice(0,4),week.to.slice(0,4)])) { const path = `${this.future}/${year} Future Log.md`; if (await this.io.exists(path)) inputs.push({path,group:'Future Log'}); }
    const result = [];
    for (const input of inputs) {
      const text = await this.io.read(input.path);
      for (const task of parseTasks(text)) if (input.group !== 'Future Log' || scheduledFor(task,week)) result.push({...input,task,sourceHash:sha(text),id:sha(`${input.path}\0${task.start}\0${task.raw}`)});
    }
    return result;
  }
  async plan(candidate, destPath) {
    await this.assertReady(); this.inScope(candidate.path); this.inScope(destPath); if (candidate.path === destPath) fail('Source and destination must differ.');
    const sourceBefore = await this.io.read(candidate.path), destBefore = await this.io.read(destPath);
    if(this.io.checkClean){await this.io.checkClean(candidate.path,sourceBefore);await this.io.checkClean(destPath,destBefore);}
    if (sha(sourceBefore) !== candidate.sourceHash) fail('Source changed. Refresh the setup panel.');
    const task = parseTasks(sourceBefore).find(task => task.start === candidate.task.start && task.raw === candidate.task.raw);
    if (!task || task.reason) fail(task?.reason || 'Task changed or is unsupported.');
    if(candidate.id!==sha(`${candidate.path}\0${task.start}\0${task.raw}`))fail('Task identity differs from the preview. Refresh the setup panel.');
    if(task.anchor && (await this.records()).some(record=>record.type==='bring' && record.status==='done' && record.sourcePath===candidate.path && record.sourceAnchor===task.anchor))fail('This source block was already moved. Inspect its existing operation instead of creating a duplicate.');
    if (destBefore.length > MAX_NOTE) fail('Destination is too large for this pilot.');
    const uuid = randomUUID().replaceAll('-',''), sourceAnchor = task.anchor || `wj-source-${uuid}`, destAnchor = `wj-task-${uuid}`;
    if(destBefore.includes(`^${destAnchor}`) || (!task.anchor && sourceBefore.includes(`^${sourceAnchor}`)))fail('Generated block ID collision. Refresh the preview.');
    const anchorMap = {}; for (const match of task.raw.matchAll(/\s\^([\w-]+)(?=\r?$)/gm)) {
      const id=match[1]; if ((sourceBefore.match(new RegExp(`\\^${id}(?=\\s|$)`, 'g')) || []).length !== 1) fail('Duplicate source block IDs need manual review.'); anchorMap[id]=`wj-block-${randomUUID().replaceAll('-','')}`;
    }
    if(task.anchor)anchorMap[task.anchor]=destAnchor;
    let moved = rewriteBlock(task.raw,candidate.path,destPath,anchorMap,(link,path)=>this.io.resolveLink(link,path));
    const movedLines=tokenize(moved), first=movedLines[0], rootText=first.text.replace(/\s+\^[\w-]+\s*$/,'');
    const eol=eolOf(destBefore), marker=`<!-- weekly-journal:${candidate.id} -->`;
    if(destBefore.includes(marker))fail('This task already has a destination copy. Reconcile its source before importing again.');
    moved=`${rootText} ^${destAnchor}${first.eol || eol}${moved.slice(first.end)}`;
    if(!moved.endsWith('\n') && !moved.endsWith('\r'))moved+=eol;
    moved+=`  - From [[${candidate.path}#^${sourceAnchor}|${candidate.group}]]${eol}  ${marker}${eol}`;
    const newFirst=`${task.first[0]} ${task.title} — Moved to [[${destPath}#^${destAnchor}|${keyFromFilename(destPath)}]] ^${sourceAnchor}`;
    const sourceAfter=sourceBefore.slice(0,task.start)+newFirst+(task.eol || eol)+task.raw.slice(task.first.length+task.eol.length)+sourceBefore.slice(task.end);
    const destAfter=appendBlock(destBefore,moved);
    return this.makeRecord({type:'bring',sourcePath:candidate.path,destPath,sourceBefore,sourceAfter,destBefore,destAfter,taskId:candidate.id,sourceAnchor,destAnchor});
  }
  apply(plan) {
    return this.queue(async () => {
      const records=await this.records(), existing=records.find(record=>record.id===plan.id);
      if(existing) { if(existing.status==='done')return existing; fail('This operation is already recorded. Use recovery instead of retrying.'); }
      await this.assertReady();this.inScope(plan.sourcePath);this.inScope(plan.destPath);
      if(plan.status!=='prepared' || plan.type!=='bring')fail('Invalid transfer plan.');
      for(const key of ['sourceBefore','sourceAfter','destBefore','destAfter'])if(sha(plan[key])!==plan.hashes[key])fail('Preview was modified. Refresh it.');
      if(await this.io.read(plan.sourcePath)!==plan.sourceBefore || await this.io.read(plan.destPath)!==plan.destBefore)fail('A note changed after the preview. Nothing was applied.');
      if(this.io.checkClean){await this.io.checkClean(plan.sourcePath,plan.sourceBefore);await this.io.checkClean(plan.destPath,plan.destBefore);}
      await this.save(plan);
      return this.resumeRecord(plan);
    });
  }
  async resumeRecord(record) {
    const dest=await this.io.exists(record.destPath)?await this.io.read(record.destPath):null;
    const source=record.sourcePath?await this.io.read(record.sourcePath):null;
    if(record.type==='create') {
      if(dest===null)await this.io.create(record.destPath,record.destAfter);
      else if(dest!==record.destAfter)fail('Created file differs from the recovery copy. No overwrite attempted.');
    } else {
      if(![record.sourceBefore,record.sourceAfter].includes(source) || ![record.destBefore,record.destAfter].includes(dest))fail('Recovery conflict: later edits are preserved. Use the saved backup for manual reconciliation.');
      if(source===record.sourceAfter && dest!==record.destAfter)fail('Recovery state is inconsistent. Manual reconciliation required.');
      if(dest===record.destBefore)await this.io.cas(record.destPath,record.destBefore,record.destAfter);
      if(await this.io.read(record.destPath)!==record.destAfter)fail('Destination verification failed. Source was not changed.');
      record.status='destination-written';await this.save(record);
      if(source===record.sourceBefore)await this.io.cas(record.sourcePath,record.sourceBefore,record.sourceAfter);
      if(await this.io.read(record.sourcePath)!==record.sourceAfter)fail('Source verification failed. Recovery required.');
    }
    record.status='done';await this.save(record);return record;
  }
  recover(id) { return this.queue(async()=>{const record=(await this.records()).find(record=>record.id===id);if(!record)fail('Operation missing.');if(record.status==='undoing')return this.undoRecord(record);if(!['prepared','destination-written'].includes(record.status))fail('Operation does not need recovery.');return this.resumeRecord(record);}); }
  undo(id) { return this.queue(async()=>{const record=(await this.records()).find(record=>record.id===id);if(!record || ['undone','cancelled'].includes(record.status))fail('Nothing to undo.');const others=(await this.pending()).filter(other=>other.id!==id);if(others.length)fail('Recover the other pending operation first.');return this.undoRecord(record);}); }
  async undoRecord(record) {
    if(record.type==='create')fail('Created notes are never automatically deleted. Keep or remove the pilot note manually.');
    const dest=await this.io.read(record.destPath), source=await this.io.read(record.sourcePath);
    // Conservative whole-file equality guard: refuse even unrelated later edits rather than risk overwriting them.
    if(![record.destBefore,record.destAfter].includes(dest) || ![record.sourceBefore,record.sourceAfter].includes(source))fail('Undo conflict: a note was edited later. No content was overwritten; reconcile from the operation backup.');
    record.status='undoing';await this.save(record);
    if(source===record.sourceAfter)await this.io.cas(record.sourcePath,record.sourceAfter,record.sourceBefore);
    if(dest===record.destAfter)await this.io.cas(record.destPath,record.destAfter,record.destBefore);
    if(await this.io.read(record.sourcePath)!==record.sourceBefore || await this.io.read(record.destPath)!==record.destBefore)fail('Undo verification failed. Recovery is required.');
    record.status='undone';await this.save(record);return record;
  }
}

module.exports={JournalEngine,sha,safePath,calendarDate,weekForDate,weekFromKey,previousWeek,keyFromFilename,validDate,parseTasks,scheduledFor,rewriteBlock};

return module.exports; })();

class PreviewModal extends Modal {
  constructor(app,plugin,plan) {super(app);this.plugin=plugin;this.plan=plan;}
  onOpen() {
    const el=this.contentEl;el.createEl('h2',{text:'Bring this task into the week'});
    el.createEl('p',{text:'The old task becomes a plain “Moved to” bullet with its notes retained. It is not marked completed.'});
    el.createEl('h3',{text:`Source: ${this.plan.sourcePath}`});el.createEl('pre',{text:this.plan.sourceAfter,class:'wj-diff'});
    el.createEl('h3',{text:`Destination: ${this.plan.destPath}`});el.createEl('pre',{text:this.plan.destAfter,class:'wj-diff'});
    const actions=el.createDiv({cls:'wj-actions'});const apply=actions.createEl('button',{text:'Bring in',cls:'mod-cta'});
    apply.addEventListener('click',async()=>{apply.disabled=true;try{await this.plugin.engine.apply(this.plan);new Notice('Task brought in. Undo is available from the setup panel.');this.close();await this.plugin.refreshPanels();}catch(error){new Notice(error.message,12000);apply.disabled=false;await this.plugin.refreshPanels();}});
    actions.createEl('button',{text:'Cancel'}).addEventListener('click',()=>this.close());
  }
  onClose(){this.contentEl.empty();}
}
class RecoveryModal extends Modal {
  constructor(app,plugin){super(app);this.plugin=plugin;}
  async onOpen(){
    const el=this.contentEl;el.empty();el.createEl('h2',{text:'Weekly Journal operations and recovery'});
    el.createEl('p',{text:'Backups stay in this plugin’s operations folder. Undo stops if either note has later edits. No note is automatically deleted.'});
    try{
      const records=(await this.plugin.engine.records()).sort((a,b)=>b.createdAt.localeCompare(a.createdAt)).slice(0,20);
      if(!records.length)el.createEl('p',{text:'No operations have been recorded.'});
      for(const record of records){const row=el.createDiv({cls:'wj-operation'});row.createEl('p',{text:`${record.status} · ${record.destPath}`});row.createEl('code',{text:record.id});
        if(['prepared','destination-written','undoing'].includes(record.status))row.createEl('button',{text:record.status==='undoing'?'Resume Undo':'Resume safely'}).addEventListener('click',()=>this.act(()=>this.plugin.engine.recover(record.id)));
        if(record.type==='bring' && !['undone','cancelled'].includes(record.status))row.createEl('button',{text:record.status==='done'?'Undo transfer':'Roll back safely'}).addEventListener('click',()=>this.act(()=>this.plugin.engine.undo(record.id)));
      }
    }catch(error){el.createEl('p',{text:error.message,cls:'wj-error'});}
  }
  async act(fn){try{await fn();await this.onOpen();await this.plugin.refreshPanels();}catch(error){new Notice(error.message,15000);}}
  onClose(){this.contentEl.empty();}
}
class JournalSettings extends PluginSettingTab {
  constructor(app,plugin){super(app,plugin);this.plugin=plugin;}
  display(){
    this.containerEl.empty();this.containerEl.createEl('h2',{text:'Weekly Journal Pilot'});
    this.containerEl.createEl('p',{text:'Desktop pilot. Notes are written only inside the configured root, after a command or a selected Bring in action. No automatic imports.'});
    let proposed=this.plugin.settings.root;
    new Setting(this.containerEl).setName('Journal root folder').setDesc('Weeks and Future subfolders are used. Keep the default pilot folder for the first test.').addText(text=>text.setValue(proposed).onChange(value=>{proposed=value.trim();}));
    new Setting(this.containerEl).setName('Save folder').setDesc('Choose before first use. This pilot locks the root after an operation is recorded; it never moves existing notes.').addButton(button=>button.setButtonText('Save').onClick(async()=>{try{core.safePath(proposed);if(proposed!==this.plugin.settings.root && (await this.plugin.engine.records()).length)throw new Error('The pilot folder is fixed after first use. Keep it unchanged, or start in a fresh test vault.');this.plugin.settings.root=proposed;await this.plugin.saveData(this.plugin.settings);this.plugin.makeEngine();await this.plugin.refreshPanels();new Notice('Journal root saved. Existing notes were not moved.');}catch(error){new Notice(error.message,12000);}}));
    new Setting(this.containerEl).setName('Operations and recovery').addButton(button=>button.setButtonText('Open').onClick(()=>new RecoveryModal(this.app,this.plugin).open()));
  }
}
module.exports = class WeeklyJournalPlugin extends Plugin {
  async onload(){
    const data=await this.loadData();this.settings={root:'Weekly Journal Pilot',collapsed:false,...data};core.safePath(this.settings.root);this.makeEngine();
    this.addRibbonIcon('notebook-pen','Open this week’s journal',()=>this.run(()=>this.openWeek()));
    this.addCommand({id:'open-this-week',name:'Open this week',callback:()=>this.run(()=>this.openWeek())});
    this.addCommand({id:'open-future-log',name:'Open yearly Future Log',callback:()=>this.run(()=>this.openFuture())});
    this.addCommand({id:'refresh-setup',name:'Refresh weekly setup',callback:()=>this.run(()=>this.refreshPanels())});
    this.addCommand({id:'operations',name:'Operations, Undo and recovery',callback:()=>new RecoveryModal(this.app,this).open()});
    this.addSettingTab(new JournalSettings(this.app,this));
    this.refreshTimer=null;
    const refresh=()=>{clearTimeout(this.refreshTimer);this.refreshTimer=setTimeout(()=>this.run(()=>this.refreshPanels()),150);};
    this.register(()=>clearTimeout(this.refreshTimer));
    this.registerEvent(this.app.workspace.on('active-leaf-change',refresh));this.registerEvent(this.app.workspace.on('file-open',refresh));
    this.registerEvent(this.app.workspace.on('layout-change',refresh));
    this.registerEvent(this.app.vault.on('modify',file=>{if(file.path.startsWith(this.engine.root+'/'))refresh();}));
    this.registerEvent(this.app.vault.on('rename',refresh));this.registerEvent(this.app.vault.on('delete',refresh));
    this.register(()=>this.removePanels());this.app.workspace.onLayoutReady(refresh);
  }
  async run(fn){try{return await fn();}catch(error){new Notice(`Weekly Journal: ${error.message}`,15000);console.error('Weekly Journal pilot',error);}}
  makeEngine(){
    const vault=this.app.vault, adapter=vault.adapter;
    const mkdir=async path=>{let current='';for(const part of path.split('/')){current=current?current+'/'+part:part;if(!await adapter.exists(current)){try{await adapter.mkdir(current);}catch(error){if(!await adapter.exists(current))throw error;}}}};
    const getFile=path=>{const file=vault.getAbstractFileByPath(path);if(!(file instanceof TFile))throw new Error(`Note is missing: ${path}`);return file;};
    const checkClean=(path,current)=>{for(const leaf of this.app.workspace.getLeavesOfType('markdown')){const view=leaf.view;if(view instanceof MarkdownView && view.file?.path===path && view.getMode()==='source' && view.editor.getValue()!==current)throw new Error(`Unsaved editor changes in ${path}. Let Obsidian save, refresh and preview again.`);}};
    const io={
      checkClean:async(path,current)=>checkClean(path,current),
      read:async path=>vault.read(getFile(path)),
      exists:async path=>Boolean(vault.getAbstractFileByPath(path)),
      listMarkdown:async folder=>vault.getMarkdownFiles().map(file=>file.path).filter(path=>path.startsWith(folder+'/') && !path.slice(folder.length+1).includes('/')),
      create:async(path,text)=>{
        const parent=path.slice(0,path.lastIndexOf('/'));let current='';
        for(const part of parent.split('/')){current=current?current+'/'+part:part;const existing=vault.getAbstractFileByPath(current);if(existing && !(existing instanceof TFolder))throw new Error(`A file blocks the folder: ${current}`);if(!existing){try{await vault.createFolder(current);}catch(error){if(!(vault.getAbstractFileByPath(current) instanceof TFolder))throw error;}}}
        if(vault.getAbstractFileByPath(path))throw new Error('Note already exists; nothing was overwritten.');await vault.create(path,text);
      },
      cas:async(path,before,after)=>{
        const file=getFile(path);
        await vault.process(file,current=>{
          if(current!==before)throw new Error(`Concurrent edit: ${path}. Nothing was overwritten.`);
          checkClean(path,current);
          return after;
        });
      },
      listRecords:async directory=>await adapter.exists(directory)?(await adapter.list(directory)).files.filter(path=>path.endsWith('.backup.json')):[],
      readRecord:async path=>adapter.read(path),recordExists:async path=>adapter.exists(path),
      writeRecord:async(path,text)=>{await mkdir(path.slice(0,path.lastIndexOf('/')));await adapter.write(path,text);},
      writeBackup:async(path,text)=>{await mkdir(path.slice(0,path.lastIndexOf('/')));if(await adapter.exists(path)){if(await adapter.read(path)!==text)throw new Error('Immutable operation backup differs. Stop and inspect it.');return;}await adapter.write(path,text);if(await adapter.read(path)!==text)throw new Error('Backup verification failed.');},
      resolveLink:(link,source)=>{const file=this.app.metadataCache.getFirstLinkpathDest(link,source);return file && vault.getAbstractFileByPath(file.path) instanceof TFile ? file.path : null;}
    };
    this.engine=new core.JournalEngine(io,{root:this.settings.root,journalDir:normalizePath(`${vault.configDir}/plugins/${this.manifest.id}/operations`)});
  }
  async showFile(path){
    const file=this.app.vault.getAbstractFileByPath(path);if(!(file instanceof TFile))throw new Error('The note could not be opened.');
    const existing=this.app.workspace.getLeavesOfType('markdown').find(leaf=>leaf.view instanceof MarkdownView && leaf.view.file?.path===path);
    if(existing)await this.app.workspace.revealLeaf(existing);else await this.app.workspace.getLeaf(false).openFile(file);
    await this.refreshPanels();
  }
  async openWeek(){await this.showFile(await this.engine.openWeek());}
  async openFuture(){await this.showFile(await this.engine.openFuture());}
  removePanels(){for(const leaf of this.app.workspace.getLeavesOfType('markdown')){for(const panel of leaf.view.containerEl.querySelectorAll('.wj-setup'))panel.remove();if(leaf.view.contentEl)leaf.view.contentEl.classList.remove('wj-has-setup');}}
  async refreshPanels(){
    const revision=(this.revision || 0)+1;this.revision=revision;
    this.removePanels();
    for(const leaf of this.app.workspace.getLeavesOfType('markdown')){
      const view=leaf.view,path=view.file?.path;
      if(!(view instanceof MarkdownView) || !path || !path.startsWith(this.engine.weeks+'/') || !core.keyFromFilename(path))continue;
      const panel=view.contentEl.ownerDocument.createElement('details');panel.className='wj-setup';panel.open=!this.settings.collapsed;
      const summary=panel.createEl('summary',{text:'Set up this week'});const body=panel.createDiv({cls:'wj-setup-body'});
      view.contentEl.classList.add('wj-has-setup');
      view.contentEl.prepend(panel);
      panel.addEventListener('toggle',()=>{const collapsed=!panel.open;if(this.settings.collapsed!==collapsed){this.settings.collapsed=collapsed;this.run(()=>this.saveData(this.settings));}});
      try{
        const pending=await this.engine.pending();if(this.revision!==revision || view.file?.path!==path){panel.remove();continue;}
        if(pending.length){body.createEl('p',{text:'An earlier operation needs recovery before another task can be brought in.',cls:'wj-error'});body.createEl('button',{text:'Open recovery'}).addEventListener('click',()=>new RecoveryModal(this.app,this).open());continue;}
        const candidates=await this.engine.candidates(path);if(this.revision!==revision || view.file?.path!==path){panel.remove();continue;}
        summary.setText(`Set up this week · ${candidates.length} available`);
        if(!candidates.length)body.createEl('p',{text:'No matching Future Log tasks or unfinished tasks from last week. Nothing is brought in automatically.'});
        for(const candidate of candidates){
          const row=body.createDiv({cls:'wj-candidate'}),text=row.createDiv();text.createEl('strong',{text:candidate.task.title});
          text.createEl('div',{text:`${candidate.group} · ${candidate.path}`,cls:'wj-origin'});
          const detail=text.createEl('details');detail.createEl('summary',{text:'Task and nested notes'});detail.createEl('pre',{text:candidate.task.raw,class:'wj-task-preview'});
          if(candidate.task.reason)text.createEl('p',{text:candidate.task.reason,cls:'wj-error'});
          const button=row.createEl('button',{text:'Bring in'});button.disabled=Boolean(candidate.task.reason);
          button.addEventListener('click',()=>this.run(async()=>{button.disabled=true;try{new PreviewModal(this.app,this,await this.engine.plan(candidate,path)).open();}finally{button.disabled=Boolean(candidate.task.reason);}}));
        }
        const records=(await this.engine.records()).filter(record=>record.type==='bring' && record.status==='done' && record.destPath===path).sort((a,b)=>b.createdAt.localeCompare(a.createdAt));
        if(records[0]){const row=body.createDiv({cls:'wj-actions'});row.createEl('button',{text:'Undo latest transfer'}).addEventListener('click',()=>this.run(async()=>{await this.engine.undo(records[0].id);new Notice('Transfer undone.');await this.refreshPanels();}));}
        body.createEl('button',{text:'Open yearly Future Log',cls:'wj-future-button'}).addEventListener('click',()=>this.run(()=>this.openFuture()));
      }catch(error){body.createEl('p',{text:error.message,cls:'wj-error'});}
    }
  }
};
