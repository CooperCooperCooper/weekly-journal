// Generated local desktop pilot. Edit src/, then run npm run build.
'use strict';
const {Plugin,PluginSettingTab,Setting,MarkdownView,TFile,TFolder,Modal,Notice,normalizePath} = require('obsidian');
const core = (() => { const module = {exports:{}}; const exports = module.exports;
'use strict';

const {createHash, randomUUID} = require('crypto');
const MAX_NOTE = 1_000_000;
const sha = text => createHash('sha256').update(text, 'utf8').digest('hex');
const fail = message => { throw new Error(message); };
const DAY=86400000, FORTNIGHT_ANCHOR='2026-01-05';
const PERIODS={weekly:{folder:'Weeks',noun:'week'},fortnightly:{folder:'Fortnights',noun:'fortnight'},monthly:{folder:'Months',noun:'month'}};
const MONTHS=['January','February','March','April','May','June','July','August','September','October','November','December'];
function futureLogText(year){
  if(!Number.isInteger(year)||year<1900||year>9999)fail('Invalid year.');
  return `# ${year} Future Log\n\n`+MONTHS.map(month=>`## ${month}\n\n`).join('');
}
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
function rangeLabel(start,end){
  const month=date=>new Intl.DateTimeFormat('en-NZ',{month:'long',timeZone:'UTC'}).format(date),crossYear=start.getUTCFullYear()!==end.getUTCFullYear();
  return start.getUTCMonth()===end.getUTCMonth() && !crossYear ? `${start.getUTCDate()} to ${end.getUTCDate()} ${month(end)}` : `${start.getUTCDate()} ${month(start)}${crossYear?' '+start.getUTCFullYear():''} to ${end.getUTCDate()} ${month(end)}${crossYear?' '+end.getUTCFullYear():''}`;
}
function firstFortnightStart(year){const anchor=Date.parse(FORTNIGHT_ANCHOR+'T00:00:00Z'),jan1=Date.UTC(year,0,1);return anchor+Math.ceil((jan1-anchor)/(14*DAY))*14*DAY;}
function periodForDate(date,mode='weekly'){
  if(!PERIODS[mode])fail('Unknown note period.');
  const day=new Date(Date.UTC(date.getUTCFullYear(),date.getUTCMonth(),date.getUTCDate()));
  if(Number.isNaN(day.valueOf()))fail('Invalid calendar date.');
  if(mode==='weekly')return {...weekForDate(day),type:mode};
  let start,end,key,label;
  if(mode==='monthly'){
    start=new Date(Date.UTC(day.getUTCFullYear(),day.getUTCMonth(),1));end=new Date(Date.UTC(day.getUTCFullYear(),day.getUTCMonth()+1,0));
    key=`${start.getUTCFullYear()}-M${String(start.getUTCMonth()+1).padStart(2,'0')}`;
    label=new Intl.DateTimeFormat('en-NZ',{month:'long',timeZone:'UTC'}).format(start);
  }else{
    const anchor=Date.parse(FORTNIGHT_ANCHOR+'T00:00:00Z');start=new Date(anchor+Math.floor((day-anchor)/(14*DAY))*14*DAY);end=new Date(start.valueOf()+13*DAY);
    const number=Math.round((start-firstFortnightStart(start.getUTCFullYear()))/(14*DAY))+1;
    key=`${start.getUTCFullYear()}-F${String(number).padStart(2,'0')}`;label=rangeLabel(start,end);
  }
  const prefix=key.replace('-',' ');
  return {key,type:mode,from:iso(start),to:iso(end),filename:`${prefix} - ${label}.md`,title:`${prefix} | ${label}`};
}
function periodFromKey(key){
  if(/^\d{4}-W\d{2}$/.test(key))return {...weekFromKey(key),type:'weekly'};
  const match=/^(\d{4})-([FM])(\d{2})$/.exec(key);if(!match)fail('Invalid period key.');
  const year=Number(match[1]),number=Number(match[3]);if(year<1900 || year>9998 || number<1)fail('Invalid period key.');
  const date=match[2]==='M'?new Date(Date.UTC(year,number-1,1)):new Date(firstFortnightStart(year)+(number-1)*14*DAY);
  const result=periodForDate(date,match[2]==='M'?'monthly':'fortnightly');if(result.key!==key)fail('Invalid period key.');return result;
}
function keyFromPeriodFilename(path){const match=/^(\d{4})[ -]([WFM])(\d{2})(?:[ .-]|$)/.exec(path.slice(path.lastIndexOf('/')+1));if(!match)return null;try{return periodFromKey(`${match[1]}-${match[2]}${match[3]}`).key;}catch{return null;}}
function previousPeriod(period){return periodForDate(new Date(Date.parse(period.from+'T00:00:00Z')-DAY),period.type || 'weekly');}
function hasGeneratedHeading(text,period){
  // Presentation only: never remove, insert or rewrite a user's Markdown.
  const lines=tokenize(text);let index=0;if(lines[0]?.text==='---'){index=1;while(index<lines.length&&!/^(---|\.\.\.)$/.test(lines[index].text))index++;index++;}
  while(index<lines.length&&!lines[index].text.trim())index++;
  return lines[index]?.text===`# ${period.title}`;
}
function hasLeadingH1(text){
  const lines=tokenize(text);let index=0;
  if(lines[0]?.text==='---'){index=1;while(index<lines.length&&!/^(---|\.\.\.)$/.test(lines[index].text))index++;index++;}
  while(index<lines.length&&!lines[index].text.trim())index++;
  return /^#\s+\S/.test(lines[index]?.text || '');
}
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
  const lines = tokenize(text), tasks = [],headings=[]; let fence = null, frontmatter = lines[0]?.text === '---', heading = '';
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (frontmatter) { if (i > 0 && /^(---|\.\.\.)$/.test(line.text)) frontmatter = false; continue; }
    const marker = /^ {0,3}(`{3,}|~{3,})/.exec(line.text);
    if (fence) { if (marker && marker[1][0] === fence[0] && marker[1].length >= fence.length) fence = null; continue; }
    if (marker) { fence = marker[1]; continue; }
    const headingMatch=/^(#{1,6}) (.*)$/.exec(line.text);
    if (headingMatch){heading=headingMatch[2];headings.length=headingMatch[1].length;headings[headingMatch[1].length-1]=heading;}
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
    const month=MONTHS.findIndex(name=>headings.some(value=>value?.toLowerCase()===name.toLowerCase()));
    if (status === ' ' || reason) tasks.push({start:line.start,end:lines[last].end,first:line.text,eol:line.eol,raw,title:parent[3].replace(/\s+\^[\w-]+\s*$/, ''),heading,month:month<0?null:month,reason,anchor:/\s\^([\w-]+)\s*$/.exec(line.text)?.[1] || null});
    // Completed parents never expose their unchecked children as independent candidates.
    i = last;
  }
  return tasks;
}
function scheduledFor(task, week, futureYear) {
  const explicit = task.first.match(/\b\d{4}-\d{2}-\d{2}\b/g) || [];
  const headingDates = task.heading.match(/\b\d{4}-\d{2}-\d{2}\b/g) || [];
  const dates = explicit.length ? explicit : headingDates;
  if (dates.length) return dates.length === 1 && validDate(dates[0]) && dates[0] >= week.from && dates[0] <= week.to;
  const match = /\b(\d{4})[ -]([WFM])(\d{2})\b/.exec(task.heading);
  if(match)return `${match[1]}-${match[2]}${match[3]}` === week.key;
  if(task.month!==null && task.month!==undefined && Number.isInteger(futureYear)){
    const from=iso(new Date(Date.UTC(futureYear,task.month,1))),to=iso(new Date(Date.UTC(futureYear,task.month+1,0)));
    return from<=week.to && to>=week.from;
  }
  return false;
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
  constructor(io, {root='Weekly Journal Pilot',period='weekly', journalDir='.obsidian/plugins/weekly-journal-pilot/operations', clock=()=>new Date()} = {}) {
    if(!PERIODS[period])fail('Unknown note period.');
    this.io = io; this.root = safePath(root); this.weeks = `${this.root}/Weeks`;this.fortnights=`${this.root}/Fortnights`;this.months=`${this.root}/Months`;this.period=period; this.future = `${this.root}/Future`; this.journalDir = journalDir; this.clock = clock; this.tail = Promise.resolve();this.directTail=Promise.resolve();this.directTransfers=new Map();
    if (!/^\.[^/]+\/plugins\/weekly-journal-pilot\/operations$/.test(journalDir)) fail('Operation storage must be inside this plugin directory.');
  }
  queue(fn) { const result = this.tail.then(fn); this.tail = result.catch(()=>{}); return result; }
  inScope(path) { safePath(path); if (![this.weeks,this.fortnights,this.months,this.future].some(folder=>path.startsWith(folder+'/')) || !path.endsWith('.md')) fail('Write is outside the configured journal folders.'); }
  periodFolder(period){return (period.type || 'weekly')==='weekly'?this.weeks:`${this.months}/${period.from.slice(0,7)}`;}
  periodRoots(period){return (period.type || 'weekly')==='weekly'?[this.weeks]:period.type==='fortnightly'?[this.fortnights,this.months]:[this.months];}
  periodForPath(path){
    const key=keyFromPeriodFilename(path);if(!key)return null;const period=periodFromKey(key);
    // Recognise legacy locations and nested journals, independently of the selected mode.
    return this.periodRoots(period).some(folder=>path.startsWith(folder+'/'))?period:null;
  }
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
    return this.findPeriod({...week,type:'weekly'});
  }
  async findPeriod(period){
    const matches = [...new Set((await Promise.all(this.periodRoots(period).map(folder=>this.io.listMarkdown(folder,true)))).flat())].filter(path => this.periodForPath(path)?.key === period.key);
    if (matches.length > 1) fail(`Multiple notes match ${period.key}; resolve them manually.`);
    return matches[0] || null;
  }
  openWeek(week = weekForDate(calendarDate(this.clock()))) {
    return this.openPeriod({...week,type:'weekly'});
  }
  openPeriod(period=periodForDate(calendarDate(this.clock()),this.period)){
    return this.queue(async () => {
      await this.assertReady(); const found = await this.findPeriod(period); if (found) return found;
      const path = `${this.periodFolder(period)}/${period.filename}`; this.inScope(path); const text = `# ${period.title}\n\n`;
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
      const text = futureLogText(year);
      const record = this.makeRecord({type:'create',destPath:path,destBefore:'',destAfter:text}); await this.save(record);
      try { await this.io.create(path,text); } catch(error) { if (await this.io.exists(path)) {record.status='cancelled';await this.save(record);} throw error; }
      if(await this.io.read(path)!==text)fail('Created Future Log changed; recovery is required.');record.status='done';await this.save(record);return path;
    });
  }
  async candidates(destPath) {
    this.inScope(destPath); const period=this.periodForPath(destPath);if(!period)return [];
    const prior=await this.findPeriod(previousPeriod(period));
    const inputs = []; if (prior) inputs.push({path:prior,group:`Unfinished last ${PERIODS[period.type].noun}`});
    for (const year of new Set([period.from.slice(0,4),period.to.slice(0,4)])) { const path = `${this.future}/${year} Future Log.md`; if (await this.io.exists(path)) inputs.push({path,group:'Future Log'}); }
    const result = [];
    for (const input of inputs) {
      const text = await this.io.read(input.path);
      for (const task of parseTasks(text)) if (input.group !== 'Future Log' || scheduledFor(task,period,Number(input.path.slice(this.future.length+1,this.future.length+5)))) result.push({...input,task,sourceHash:sha(text),id:sha(`${input.path}\0${task.start}\0${task.raw}`)});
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
    const done=(await this.records()).filter(record=>record.type==='bring' && record.status==='done' && record.sourcePath===candidate.path);
    if(done.some(record=>(task.anchor && record.sourceAnchor===task.anchor) || (record.sourceMovedRaw && task.raw.replace(/^([-*+]) \[[^\]]\] /,'$1 ')===record.sourceMovedRaw)))fail('This source block was already moved. Inspect its existing operation instead of creating a duplicate.');
    if (destBefore.length > MAX_NOTE) fail('Destination is too large for this pilot.');
    // Tracking belongs in immutable plugin records, not in the imported task.
    // Existing user block IDs stay intact in both notes; refuse a destination
    // collision rather than silently renaming an ID or breaking a user's link.
    const sourceAnchor=task.anchor || null;
    const anchorMap = {}; for (const match of task.raw.matchAll(/\s\^([\w-]+)(?=\r?$)/gm)) {
      const id=match[1]; if ((sourceBefore.match(new RegExp(`\\^${id}(?=\\s|$)`, 'g')) || []).length !== 1) fail('Duplicate source block IDs need manual review.');
      if(new RegExp(`\\^${id}(?=\\s|$)`).test(destBefore))fail('Destination block ID collision: preserve the existing links and resolve it manually.');
      anchorMap[id]=id;
    }
    const moved = rewriteBlock(task.raw,candidate.path,destPath,anchorMap,(link,path)=>this.io.resolveLink(link,path));
    const eol=eolOf(destBefore);
    const newFirst=`${task.first[0]} ${task.title} \u2014 Moved to [[${destPath}|${keyFromPeriodFilename(destPath)}]]${sourceAnchor?' ^'+sourceAnchor:''}`;
    const sourceMovedRaw=newFirst+(task.eol || eol)+task.raw.slice(task.first.length+task.eol.length);
    const sourceAfter=sourceBefore.slice(0,task.start)+sourceMovedRaw+sourceBefore.slice(task.end);
    const destAfter=appendBlock(destBefore,moved);
    return this.makeRecord({type:'bring',tracking:'plugin-record',sourcePath:candidate.path,destPath,sourceBefore,sourceAfter,destBefore,destAfter,taskId:candidate.id,sourceAnchor,sourceMovedRaw});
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
  bring(candidate,destPath){
    const key=candidate.id+'\0'+destPath;if(this.directTransfers.has(key))return this.directTransfers.get(key);
    const run=this.directTail.then(async()=>{await this.assertReady();const previous=(await this.records()).find(record=>record.type==='bring' && record.status==='done' && record.taskId===candidate.id && record.destPath===destPath);if(previous)return previous;return this.apply(await this.plan(candidate,destPath));});
    this.directTail=run.catch(()=>{});this.directTransfers.set(key,run);run.finally(()=>this.directTransfers.delete(key)).catch(()=>{});return run;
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

module.exports={JournalEngine,sha,safePath,calendarDate,weekForDate,weekFromKey,previousWeek,keyFromFilename,validDate,parseTasks,scheduledFor,rewriteBlock,PERIODS,FORTNIGHT_ANCHOR,periodForDate,periodFromKey,keyFromPeriodFilename,previousPeriod,hasGeneratedHeading,hasLeadingH1,MONTHS,futureLogText};

return module.exports; })();

class RecoveryModal extends Modal {
  constructor(app,plugin){super(app);this.plugin=plugin;}
  async onOpen(){
    const el=this.contentEl;el.empty();el.createEl('h2',{text:'Moves and recovery'});
    el.createEl('p',{text:'Undo preserves later edits. Backups remain in the plugin’s operations folder.'});
    try{
      const records=(await this.plugin.engine.records()).sort((a,b)=>b.createdAt.localeCompare(a.createdAt)).slice(0,20);
      if(!records.length)el.createEl('p',{text:'No moves yet.'});
      for(const record of records){
        const row=el.createDiv({cls:'wj-operation'});row.createEl('p',{text:`${record.status} · ${record.destPath}`});row.createEl('code',{text:record.id});
        if(['prepared','destination-written','undoing'].includes(record.status))row.createEl('button',{text:record.status==='undoing'?'Resume Undo':'Resume safely'}).addEventListener('click',()=>this.act(()=>this.plugin.engine.recover(record.id)));
        if(record.type==='bring' && !['undone','cancelled'].includes(record.status))row.createEl('button',{text:record.status==='done'?'Undo move':'Roll back safely'}).addEventListener('click',()=>this.act(()=>this.plugin.engine.undo(record.id)));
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
    new Setting(this.containerEl).setName('Note period').setDesc('Used by the ribbon. Existing notes are never renamed or moved.').addDropdown(dropdown=>dropdown.addOptions({weekly:'Weekly (default)',fortnightly:'Fortnightly',monthly:'Monthly'}).setValue(this.plugin.settings.period).onChange(value=>this.plugin.run(()=>this.plugin.setPeriod(value))));
    this.containerEl.createEl('p',{text:'Fortnights run Monday–Sunday for 14 days, anchored to 5 January 2026. Months follow the New Zealand calendar.',cls:'setting-item-description'});
    let proposed=this.plugin.settings.root;
    new Setting(this.containerEl).setName('Journal folder').setDesc('Weekly notes stay in Weeks. New fortnightly/monthly notes go in Months/YYYY-MM, using the period start month. Future holds yearly logs.').addText(text=>text.setValue(proposed).onChange(value=>{proposed=value.trim();}));
    new Setting(this.containerEl).setName('Save folder').setDesc('The pilot keeps this folder fixed after its first recorded operation.').addButton(button=>button.setButtonText('Save').onClick(async()=>{try{core.safePath(proposed);if(proposed!==this.plugin.settings.root && (await this.plugin.engine.records()).length)throw new Error('Keep the existing pilot folder or start in a fresh test vault.');this.plugin.settings.root=proposed;await this.plugin.saveData(this.plugin.settings);this.plugin.makeEngine();await this.plugin.refreshPanels();new Notice('Folder saved. Existing notes were not moved.');}catch(error){new Notice(error.message,12000);}}));
    new Setting(this.containerEl).setName('Refresh setup').setDesc('Reload the setup panels in open journal notes.').addButton(button=>button.setButtonText('Refresh').onClick(()=>this.plugin.run(()=>this.plugin.refreshPanels())));
    new Setting(this.containerEl).setName('Moves and recovery').setDesc('Review saved moves, Undo and interrupted operations.').addButton(button=>button.setButtonText('Open').onClick(()=>new RecoveryModal(this.app,this.plugin).open()));
  }
}
module.exports = class WeeklyJournalPlugin extends Plugin {
  async onload(){
    const data=await this.loadData();this.settings={root:'Weekly Journal Pilot',collapsed:true,period:'weekly',...data};core.safePath(this.settings.root);if(!core.PERIODS[this.settings.period])this.settings.period='weekly';
    this.panelStates=new Map();this.titleContainers=new Set();this.hostRetries=new Map();this.hostObservers=new Map();this.makeEngine();
    this.addRibbonIcon('notebook-pen','Open current journal',()=>this.run(()=>this.openWeek()));
    // Preserve the command ID so existing hotkeys continue to work.
    this.addCommand({id:'open-this-week',name:'Open current journal',callback:()=>this.run(()=>this.openWeek())});
    this.addCommand({id:'open-future-log',name:'Open yearly Future Log',callback:()=>this.run(()=>this.openFuture())});
    this.addCommand({id:'refresh-setup',name:'Refresh setup',callback:()=>this.run(()=>this.refreshPanels())});
    this.addCommand({id:'operations',name:'Moves, Undo and recovery',callback:()=>new RecoveryModal(this.app,this).open()});
    this.addSettingTab(new JournalSettings(this.app,this));
    const refresh=()=>{clearTimeout(this.refreshTimer);this.refreshTimer=setTimeout(()=>this.run(()=>this.refreshPanels()),100);};
    this.register(()=>clearTimeout(this.refreshTimer));
    for(const event of ['active-leaf-change','file-open','layout-change'])this.registerEvent(this.app.workspace.on(event,refresh));
    this.registerEvent(this.app.vault.on('modify',file=>{if(file.path.startsWith(this.engine.root+'/') || file.path.startsWith(this.engine.journalDir+'/'))refresh();}));
    this.registerEvent(this.app.vault.on('rename',refresh));this.registerEvent(this.app.vault.on('delete',refresh));
    this.register(()=>this.removePanels());this.app.workspace.onLayoutReady(refresh);
  }
  async run(fn){try{return await fn();}catch(error){new Notice(`Journal: ${error.message}`,15000);console.error('Weekly Journal pilot',error);}}
  async setPeriod(value){
    if(!core.PERIODS[value])throw new Error('Unknown note period.');
    await this.engine.queue(()=>this.engine.assertReady());
    this.settings.period=value;this.engine.period=value;await this.saveData(this.settings);await this.refreshPanels();
    new Notice(`${value[0].toUpperCase()+value.slice(1)} notes selected. Existing notes stay unchanged.`);
  }
  makeEngine(){
    const vault=this.app.vault, adapter=vault.adapter;
    const mkdir=async path=>{let current='';for(const part of path.split('/')){current=current?current+'/'+part:part;if(!await adapter.exists(current)){try{await adapter.mkdir(current);}catch(error){if(!await adapter.exists(current))throw error;}}}};
    const getFile=path=>{const file=vault.getAbstractFileByPath(path);if(!(file instanceof TFile))throw new Error(`Note is missing: ${path}`);return file;};
    const checkClean=(path,current)=>{for(const leaf of this.app.workspace.getLeavesOfType('markdown')){const view=leaf.view;if(view instanceof MarkdownView && view.file?.path===path && view.getMode()==='source' && view.editor.getValue()!==current)throw new Error(`Unsaved editor changes in ${path}. Let Obsidian save, then try again.`);}};
    const io={
      checkClean:async(path,current)=>checkClean(path,current),read:async path=>vault.read(getFile(path)),exists:async path=>Boolean(vault.getAbstractFileByPath(path)),
      listMarkdown:async(folder,recursive=false)=>vault.getMarkdownFiles().map(file=>file.path).filter(path=>path.startsWith(folder+'/') && (recursive || !path.slice(folder.length+1).includes('/'))),
      create:async(path,text)=>{
        const parent=path.slice(0,path.lastIndexOf('/'));let current='';
        for(const part of parent.split('/')){current=current?current+'/'+part:part;const existing=vault.getAbstractFileByPath(current);if(existing && !(existing instanceof TFolder))throw new Error(`A file blocks the folder: ${current}`);if(!existing){try{await vault.createFolder(current);}catch(error){if(!(vault.getAbstractFileByPath(current) instanceof TFolder))throw error;}}}
        if(vault.getAbstractFileByPath(path))throw new Error('Note already exists; nothing was overwritten.');await vault.create(path,text);
      },
      cas:async(path,before,after)=>{await vault.process(getFile(path),current=>{if(current!==before)throw new Error(`Concurrent edit: ${path}. Nothing was overwritten.`);checkClean(path,current);return after;});},
      listRecords:async directory=>await adapter.exists(directory)?(await adapter.list(directory)).files.filter(path=>path.endsWith('.backup.json')):[],
      readRecord:async path=>adapter.read(path),recordExists:async path=>adapter.exists(path),
      writeRecord:async(path,text)=>{await mkdir(path.slice(0,path.lastIndexOf('/')));await adapter.write(path,text);},
      writeBackup:async(path,text)=>{await mkdir(path.slice(0,path.lastIndexOf('/')));if(await adapter.exists(path)){if(await adapter.read(path)!==text)throw new Error('Immutable operation backup differs. Stop and inspect it.');return;}await adapter.write(path,text);if(await adapter.read(path)!==text)throw new Error('Backup verification failed.');},
      resolveLink:(link,source)=>{const file=this.app.metadataCache.getFirstLinkpathDest(link,source);return file && vault.getAbstractFileByPath(file.path) instanceof TFile ? file.path : null;}
    };
    this.engine=new core.JournalEngine(io,{root:this.settings.root,period:this.settings.period,journalDir:normalizePath(`${vault.configDir}/plugins/${this.manifest.id}/operations`)});
  }
  async showFile(path){
    const file=this.app.vault.getAbstractFileByPath(path);if(!(file instanceof TFile))throw new Error('The note could not be opened.');
    const active=this.app.workspace.getActiveViewOfType?.(MarkdownView);
    if(active?.file?.path===path){await this.refreshPanels();return;}
    const existing=this.app.workspace.getLeavesOfType('markdown').find(leaf=>leaf.view instanceof MarkdownView && leaf.view.file?.path===path);
    if(existing)await this.app.workspace.revealLeaf(existing);else await this.app.workspace.getLeaf(false).openFile(file);
    await this.refreshPanels();
  }
  async openWeek(){await this.showFile(await this.engine.openPeriod());}
  async openFuture(){await this.showFile(await this.engine.openFuture());}
  removeState(container,state){state.panel.remove();this.panelStates.delete(container);}
  removePanels(){for(const [container,state] of this.panelStates)this.removeState(container,state);for(const container of this.titleContainers)container.classList.remove('wj-own-heading');this.titleContainers.clear();clearTimeout(this.hostRetryTimer);this.hostRetries.clear();for(const observer of this.hostObservers.values())observer.disconnect();this.hostObservers.clear();}
  documentHost(view){return view.contentEl.querySelector(view.getMode()==='preview'?'.markdown-preview-sizer':'.cm-sizer');}
  watchHost(view){
    if(typeof MutationObserver==='undefined' || this.hostObservers.has(view.contentEl))return;
    const observer=new MutationObserver(()=>{const state=this.panelStates.get(view.contentEl),host=this.documentHost(view);if(host && (!state || state.path!==view.file?.path || state.panel.parentElement!==host))this.run(()=>this.refreshPanels());});
    observer.observe(view.contentEl,{childList:true,subtree:true});this.hostObservers.set(view.contentEl,observer);
  }
  async refreshPanels(){
    if(this.transferBusy){this.refreshAfterTransfer=true;return;}
    this.refreshWanted=true;if(this.refreshWork)return this.refreshWork;
    this.refreshWork=(async()=>{while(this.refreshWanted){this.refreshWanted=false;await this.refreshPanelsOnce();}})().finally(()=>{this.refreshWork=null;});
    return this.refreshWork;
  }
  async refreshPanelsOnce(){
    const markdownViews=this.app.workspace.getLeavesOfType('markdown').map(leaf=>leaf.view).filter(view=>view instanceof MarkdownView && view.file);
    const views=markdownViews.filter(view=>this.engine.periodForPath(view.file.path));
    const titleViews=markdownViews.filter(view=>this.engine.periodForPath(view.file.path) || (view.file.path.startsWith(this.engine.future+'/') && /^\d{4} Future Log\.md$/.test(view.file.path.slice(this.engine.future.length+1))));
    const containers=new Set(views.map(view=>view.contentEl));
    const titleContainers=new Set(titleViews.map(view=>view.contentEl));
    for(const [container,state] of this.panelStates)if(!containers.has(container))this.removeState(container,state);
    for(const [container,observer] of this.hostObservers)if(!containers.has(container)){observer.disconnect();this.hostObservers.delete(container);}
    for(const container of this.titleContainers)if(!titleContainers.has(container)){container.classList.remove('wj-own-heading');this.titleContainers.delete(container);this.hostRetries.delete(container);}
    // Read the file identified by this view, rather than getViewData(), which can
    // briefly return the previous editor document during file-open. Presentation
    // runs before candidate/recovery loading so an old note needs no candidates.
    for(const view of titleViews){
      const path=view.file.path,text=await this.engine.io.read(path);
      if(view.file?.path!==path)continue;
      view.contentEl.classList.toggle('wj-own-heading',core.hasLeadingH1(text));this.titleContainers.add(view.contentEl);
    }
    const records=await this.engine.records(),pending=records.filter(record=>['prepared','destination-written','undoing'].includes(record.status));
    for(const view of views){
      const path=view.file.path,container=view.contentEl,period=this.engine.periodForPath(path);
      if(!period)continue;
      const candidates=pending.length?[]:await this.engine.candidates(path);
      if(view.file?.path!==path){container.classList.remove('wj-own-heading');continue;}
      this.watchHost(view);
      const host=this.documentHost(view);
      if(!host){const retries=this.hostRetries.get(container)||0;if(retries<3){this.hostRetries.set(container,retries+1);clearTimeout(this.hostRetryTimer);this.hostRetryTimer=setTimeout(()=>this.run(()=>this.refreshPanels()),150);}continue;}
      this.hostRetries.delete(container);
      const latest=records.filter(record=>record.type==='bring' && record.status==='done' && record.destPath===path).sort((a,b)=>b.createdAt.localeCompare(a.createdAt))[0];
      const signature=JSON.stringify({path,pending:pending.map(record=>[record.id,record.status]),items:candidates.map(item=>[item.id,item.sourceHash,item.task.reason]),undo:latest?.id});
      let state=this.panelStates.get(container);
      if(state?.path===path && state.signature===signature){if(state.panel.parentElement!==host)host.prepend(state.panel);continue;}
      if(state && state.path!==path){this.removeState(container,state);state=null;}
      if(!state){
        const panel=container.ownerDocument.createElement('details');panel.className='wj-setup';panel.open=!this.settings.collapsed;
        const summary=panel.createEl('summary'),label=summary.createEl('span'),count=summary.createEl('span',{cls:'wj-count'}),body=panel.createDiv({cls:'wj-setup-body'});
        state={path,panel,summary,label,count,body,signature:null};
        panel.addEventListener('toggle',()=>{const collapsed=!panel.open;if(this.settings.collapsed!==collapsed){this.settings.collapsed=collapsed;this.run(()=>this.saveData(this.settings));}});
        this.panelStates.set(container,state);
      }
      this.fillPanel(state,{candidates,pending,latest,period,path});state.signature=signature;
      if(state.panel.parentElement!==host)host.prepend(state.panel);
    }
  }
  fillPanel(state,{candidates,pending,latest,period,path}){
    const openDetails=new Set([...state.body.querySelectorAll('.wj-item-details')].filter(el=>el.open).map(el=>el.getAttribute('data-item')));
    const openGroups=new Set([...state.body.querySelectorAll('.wj-source-group')].filter(el=>el.open).map(el=>el.getAttribute('data-group')));
    const body=state.body.ownerDocument.createElement('div');body.className='wj-setup-body';
    state.label.setText(`Bring into this ${core.PERIODS[period.type].noun}`);state.count.setText(String(candidates.filter(candidate=>!candidate.task.reason).length));
    if(pending.length){body.createEl('p',{text:'Finish an earlier move first.',cls:'wj-error'});body.createEl('button',{text:'Review recovery'}).addEventListener('click',()=>new RecoveryModal(this.app,this).open());}
    else if(!candidates.length)body.createEl('p',{text:'Nothing waiting to bring in.',cls:'wj-empty'});
    const groups=[...new Set(candidates.map(candidate=>candidate.group))];
    for(const group of groups){
      const groupEl=body.createEl('details',{cls:'wj-source-group'});groupEl.setAttribute('data-group',group);groupEl.open=openGroups.has(group);
      const groupSummary=groupEl.createEl('summary');groupSummary.createEl('span',{text:group==='Future Log'?'Future Log':`Last ${core.PERIODS[period.type].noun}`});groupSummary.createEl('span',{text:String(candidates.filter(candidate=>candidate.group===group).length),cls:'wj-count'});
      for(const candidate of candidates.filter(candidate=>candidate.group===group)){
        const row=groupEl.createDiv({cls:'wj-candidate'}),detail=row.createEl('details',{cls:'wj-item-details'});detail.setAttribute('data-item',candidate.id);detail.open=openDetails.has(candidate.id);detail.createEl('summary',{text:candidate.task.title,cls:'wj-item-title'});
        const source=detail.createEl('button',{text:candidate.path,cls:'wj-source-link'});source.addEventListener('click',()=>this.run(()=>this.showFile(candidate.path)));
        detail.createEl('pre',{text:candidate.task.raw,class:'wj-task-preview'});if(candidate.task.reason)detail.createEl('p',{text:candidate.task.reason,cls:'wj-error'});
        const button=row.createEl('button',{text:'Bring in',cls:'wj-bring'});button.setAttribute('aria-label',`Bring in ${candidate.task.title}`);button.disabled=Boolean(candidate.task.reason);
        button.addEventListener('click',()=>this.run(()=>this.bringCandidate(candidate,path)));
      }
    }
    const actions=body.createDiv({cls:'wj-actions'});actions.createEl('button',{text:'Future Log',cls:'wj-quiet'}).addEventListener('click',()=>this.run(()=>this.openFuture()));
    if(latest)actions.createEl('button',{text:'Undo last move',cls:'wj-quiet'}).addEventListener('click',()=>this.run(()=>this.undoMove(latest.id)));
    state.body.replaceWith(body);state.body=body;
  }
  async bringCandidate(candidate,path){
    if(this.transferBusy)return;this.transferBusy=true;
    for(const state of this.panelStates.values())for(const button of state.body.querySelectorAll('.wj-bring'))button.disabled=true;
    try{const record=await this.engine.bring(candidate,path);this.receipt(record);}finally{this.transferBusy=false;this.refreshAfterTransfer=false;await this.refreshPanels();}
  }
  receipt(record){
    const container=this.panelStates.values().next().value?.panel;
    if(!container){new Notice('Brought in. Undo is available in the setup panel.');return;}
    const doc=container.ownerDocument,fragment=doc.createDocumentFragment(),label=doc.createElement('span');label.textContent='Brought in. ';fragment.append(label);
    const button=doc.createElement('button');button.textContent='Undo';button.className='wj-notice-undo';fragment.append(button);const notice=new Notice(fragment,10000);
    button.addEventListener('click',()=>this.run(async()=>{button.disabled=true;try{await this.undoMove(record.id);notice.hide();}finally{button.disabled=false;}}));
  }
  async undoMove(id){await this.engine.undo(id);new Notice('Move undone.');await this.refreshPanels();}
};
