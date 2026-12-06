'use strict';

const {createHash, randomUUID} = require('crypto');
const MAX_NOTE = 1_000_000;
const sha = text => createHash('sha256').update(text, 'utf8').digest('hex');
const fail = message => { throw new Error(message); };
const DAY=86400000, FORTNIGHT_ANCHOR='2026-01-05';
const PERIODS={weekly:{folder:'Weeks',noun:'week'},fortnightly:{folder:'Fortnights',noun:'fortnight'},monthly:{folder:'Months',noun:'month'}};
const MONTHS=['January','February','March','April','May','June','July','August','September','October','November','December'];
const DEFAULT_WEEKLY_TEMPLATE='# {{date_range}}\n\n{{year}} · Week {{week}}\n\n## Weekend highlights\n\n## Goals for the week\n\n## Notes\n';
function weeklyLabel(period){return rangeLabel(new Date(period.from+'T00:00:00Z'),new Date(period.to+'T00:00:00Z')).replace(' to ',' > ');}
function weeklyText(period,template=DEFAULT_WEEKLY_TEMPLATE){
  if(typeof template!=='string'||!template.trim()||template.length>100000)fail('Enter a weekly template between 1 and 100,000 characters.');
  const values={date_range:weeklyLabel(period),year:period.key.slice(0,4),week:String(Number(period.key.slice(-2))),week_key:period.key,start_date:period.from,end_date:period.to};
  return template.replace(/\{\{(date_range|year|week|week_key|start_date|end_date)\}\}/g,(_,name)=>values[name]);
}
function headingName(value){if(typeof value!=='string'||!value.trim()||value.length>120||/[\r\n]/.test(value)||/^\s*#/.test(value))fail('Enter a heading name without # or line breaks (up to 120 characters).');return value.trim();}
// Retain original offsets for file edits. Classify every line, including
// indented children which the task parser otherwise consumes as one block.
function markdownLines(text) {
  const lines = tokenize(text);
  let frontmatter = lines[0]?.text === '---';
  let fence = '', commentEnd = '';
  for (const line of lines) {
    line.visibleStart = !frontmatter && !fence && !commentEnd;
    if (frontmatter) {
      if (line.start && /^(---|\.\.\.)$/.test(line.text)) frontmatter = false;
    } else if (fence) {
      const closing = /^ {0,3}(~+|`+)[ \t]*$/.exec(line.text);
      if (closing && closing[1].startsWith(fence)) fence = '';
    } else {
      const opening = !commentEnd && /^ {0,3}(`{3,}|~{3,})/.exec(line.text);
      if (opening) {
        fence = opening[1];
        line.visibleStart = false;
      } else {
        commentEnd = scanComments(line.text, commentEnd);
      }
    }
    line.openBlock = commentEnd || fence || (frontmatter ? 'frontmatter' : '');
  }
  return lines;
}

function scanComments(text, closing) {
  // Markdown escapes and matched code spans can contain literal delimiters.
  const tokens = /\\.|`+|%%|<!--/g;
  while (tokens.lastIndex < text.length) {
    if (closing) {
      const end = text.indexOf(closing, tokens.lastIndex);
      if (end < 0) return closing;
      tokens.lastIndex = end + closing.length;
      closing = '';
      continue;
    }
    const token = tokens.exec(text);
    if (!token) break;
    const mark = token[0];
    if (mark === '%%') closing = '%%';
    else if (mark === '<!--') closing = '-->';
    else if (mark[0] === '`') {
      const runs = /`+/g;
      runs.lastIndex = tokens.lastIndex;
      let next;
      while ((next = runs.exec(text))) {
        if (next[0] === mark) { tokens.lastIndex = runs.lastIndex; break; }
      }
    }
  }
  return closing;
}

function headingsFromLines(lines) {
  const headings = [];
  for (const line of lines) {
    if (!line.visibleStart) continue;
    const match = /^(#{1,6})[ \t]+(.+?)(?:[ \t]+#+[ \t]*)?$/.exec(line.text);
    if (match) headings.push({...line,level:match[1].length,name:match[2].trim()});
  }
  return headings;
}
function markdownHeadings(text) { return headingsFromLines(markdownLines(text)); }

function insertUnderHeading(text,block,name){
  name=headingName(name);
  const lines=markdownLines(text),headings=headingsFromLines(lines),matches=headings.filter(h=>h.name===name);
  if(matches.length>1)fail('More than one destination heading matches. Choose a unique heading in settings.');
  const target=matches[0],next=target&&headings.find(h=>h.start>target.start&&h.level<=target.level);
  if(!next&&lines.at(-1)?.openBlock)fail('Close the unfinished comment or Markdown block in the destination note before populating it.');
  if(!matches.length)return appendBlock(appendBlock(text,`## ${name}${eolOf(text)}`),block);
  const position=next?next.start:text.length;
  const before=appendBlock(text.slice(0,position),block),after=text.slice(position);
  return after?appendBlock(before,after):before;
}
function headerEndOffset(text){
  const lines=tokenize(text);let i=0;if(lines[0]?.text==='---'){i=1;while(i<lines.length&&!/^(---|\.\.\.)$/.test(lines[i].text))i++;i++;}
  while(i<lines.length&&!lines[i].text.trim())i++;
  if(!/^#\s+\S/.test(lines[i]?.text||''))return i?lines[i-1]?.end||0:0;
  i++;while(i<lines.length&&!lines[i].text.trim())i++;
  if(/^\d{4}\s*·\s*Week\s+\d{1,2}\s*$/.test(lines[i]?.text||'')){i++;while(i<lines.length&&!lines[i].text.trim())i++;}
  return i<lines.length?lines[i].start:text.length;
}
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
  const lines = markdownLines(text), tasks = [], headings = [];
  let heading = '';
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!line.visibleStart) continue;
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
    const reason = lines[last].openBlock ? 'A Markdown block crosses the task boundary. Close it inside the task before populating.'
      : ![' ', 'x', 'X'].includes(status) ? 'Custom task status: manual review required.'
      : /^(\s*)[-*+] \[[^ xX\]]\]/m.test(raw.slice(line.text.length)) ? 'Nested custom task status: manual review required.'
      : /(?:^|\s)(?:🔁|🔂|every\s+(?:day|week|month))/i.test(raw) ? 'Recurring tasks are unsupported in this pilot.'
      : /<!--\s*weekly-journal:/.test(raw) ? 'Existing migration marker: reconcile the operation first.' : null;
    const month=MONTHS.findIndex(name=>headings.some(value=>value?.toLowerCase()===name.toLowerCase()));
    if (status === ' ' || reason) tasks.push({lineNumber:i,start:line.start,end:lines[last].end,first:line.text,eol:line.eol,raw,title:parent[3].replace(/\s+\^[\w-]+\s*$/, ''),heading,month:month<0?null:month,reason,anchor:/\s\^([\w-]+)\s*$/.exec(line.text)?.[1] || null});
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
function carriedTaskKey(task) {
  return task.anchor ? '^'+task.anchor : task.raw.replace(/\r?\n/g,'\n').trimEnd();
}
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

function isDirectWeek(root,path) {
  return path.slice(0,path.lastIndexOf('/'))===root && path.endsWith('.md') && Boolean(keyFromFilename(path));
}

function isJournalNote(root,path,weeklyOnly) {
  if(weeklyOnly && isDirectWeek(root,path))return true;
  return path.endsWith('.md') && ['Weeks','Fortnights','Months','Future'].some(folder=>path.startsWith(root+'/'+folder+'/'));
}

class JournalEngine {
  constructor(io, {root='Weekly Journal Pilot',historyRoots=[],period='weekly',weeklyOnly=false,weeklyTemplate=null,destinationHeading=null,offerRecent=false, journalDir='.obsidian/plugins/weekly-journal-pilot/operations', clock=()=>new Date()} = {}) {
    if(!PERIODS[period])fail('Unknown note period.');
    this.setRoot(root,historyRoots);
    this.io = io; this.period=period; this.journalDir = journalDir; this.clock = clock; this.tail = Promise.resolve();this.directTail=Promise.resolve();this.directTransfers=new Map();
    this.weeklyOnly=weeklyOnly;this.weeklyTemplate=weeklyTemplate;this.destinationHeading=destinationHeading;this.offerRecent=offerRecent;
    if (!/^\.[^/]+\/plugins\/weekly-journal-pilot\/operations$/.test(journalDir)) fail('Operation storage must be inside this plugin directory.');
  }
  queue(fn) { const result = this.tail.then(fn); this.tail = result.catch(()=>{}); return result; }
  setRoot(root,historyRoots) {
    this.historyRoots=historyRoots.map(safePath);
    this.root=safePath(root);
    this.weeks=root+'/Weeks'; this.fortnights=root+'/Fortnights';
    this.months=root+'/Months'; this.future=root+'/Future';
  }
  inScope(path) { if (!isJournalNote(this.root,safePath(path),this.weeklyOnly)) fail('Write is outside the configured journal folders.'); }
  periodFolder(period){
    if((period.type || 'weekly')==='weekly')return this.weeklyOnly?this.root:this.weeks;
    return `${this.months}/${period.from.slice(0,7)}`;
  }
  periodRoots(period){return (period.type || 'weekly')==='weekly'?[this.weeks]:period.type==='fortnightly'?[this.fortnights,this.months]:[this.months];}
  periodForPath(path){
    const key=keyFromPeriodFilename(path);if(!key)return null;const period=periodFromKey(key);
    if(this.weeklyOnly && isDirectWeek(this.root,path))return period;
    // Recognise legacy locations and nested journals, independently of the selected mode.
    return this.periodRoots(period).some(folder=>path.startsWith(folder+'/'))?period:null;
  }
  async records() {
    const records = [];
    for (const path of await this.io.listRecords(this.journalDir)) {
      if(!path.endsWith('.backup.json'))continue;
      const record = JSON.parse(await this.io.readRecord(path));
      if (record.version !== 1 || !/^[a-f0-9-]{36}$/.test(record.id) || path !== `${this.journalDir}/${record.id}.backup.json`) fail('Unrecognised operation backup; stop and inspect it.');
      const paths=[safePath(record.destPath)];
      if (record.sourcePath) paths.push(safePath(record.sourcePath));
      if (![this.root,...this.historyRoots].some(root=>paths.every(path=>isJournalNote(root,path,this.weeklyOnly)))) fail('Operation is outside the configured journal folders.');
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
  async periodFiles(period){
    const lists=this.periodRoots(period).map(folder=>this.io.listMarkdown(folder,true));
    if(this.weeklyOnly && period.type==='weekly')lists.push(this.io.listMarkdown(this.root,false));
    return [...new Set((await Promise.all(lists)).flat())];
  }
  async findPeriod(period){
    const matches = (await this.periodFiles(period)).filter(path => this.periodForPath(path)?.key === period.key);
    if (matches.length > 1) fail(`Multiple notes match ${period.key}; resolve them manually.`);
    return matches[0] || null;
  }
  openWeek(week = weekForDate(calendarDate(this.clock()))) {
    return this.openPeriod({...week,type:'weekly'});
  }
  openPeriod(period=periodForDate(calendarDate(this.clock()),this.period)){
    return this.queue(async () => {
      await this.assertReady(); const found = await this.findPeriod(period); if (found) return found;
      const path = `${this.periodFolder(period)}/${period.filename}`; this.inScope(path); const text = period.type==='weekly'&&this.weeklyTemplate!==null?weeklyText(period,this.weeklyTemplate):`# ${period.title}\n\n`;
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
    if(this.weeklyOnly){
      if(period.type!=='weekly')return [];
      const source=await this.weeklySource(destPath);if(!source)return [];
      const text=await this.io.read(source.path);
      const tasks=await this.uncarriedTasks(source.path,text);
      return tasks.map(task=>({path:source.path,group:source.skipped?'Most recent note':'Last week',task,sourceHash:sha(text),id:sha(`${source.path}\0${task.start}\0${task.raw}`)}));
    }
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
  async weeklySource(destPath){
    this.inScope(destPath);const period=this.periodForPath(destPath);if(period?.type!=='weekly')return null;
    const prior=previousPeriod(period),path=await this.findPeriod(prior);if(path)return {path,period:prior,skipped:false};
    if(!this.offerRecent)return null;
    const earlier=(await this.periodFiles(period)).map(path=>({path,period:this.periodForPath(path)})).filter(item=>item.period?.type==='weekly'&&item.period.from<period.from).sort((a,b)=>b.period.from.localeCompare(a.period.from));
    if(!earlier.length)return null;
    if(earlier.filter(item=>item.period.key===earlier[0].period.key).length>1)fail(`Multiple notes match ${earlier[0].period.key}; resolve them manually.`);
    return {...earlier[0],skipped:true};
  }
  async uncarriedTasks(path,text) {
    const counts=new Map();
    for(const record of await this.records()) {
      if(record.type!=='bring'||record.status!=='done'||record.sourcePath!==path)continue;
      for(const key of record.carriedTaskKeys||[])counts.set(key,(counts.get(key)||0)+1);
    }
    return parseTasks(text).filter(task=>{
      if(!/^[-*+] \[ \] /.test(task.first))return false;
      const key=carriedTaskKey(task),count=counts.get(key);
      if(!count)return true;
      counts.set(key,count-1);
      return false;
    });
  }
  async planAll(candidates,destPath){
    await this.assertReady();this.inScope(destPath);if(!candidates.length)fail('No unchecked items to bring in.');
    const source=await this.weeklySource(destPath);if(!source||candidates.some(item=>item.path!==source.path))fail('The previous note changed. Refresh before bringing in tasks.');
    const sourceBefore=await this.io.read(source.path),destBefore=await this.io.read(destPath);
    if(this.io.checkClean){await this.io.checkClean(source.path,sourceBefore);await this.io.checkClean(destPath,destBefore);}
    const tasks=await this.uncarriedTasks(source.path,sourceBefore);
    if(candidates.length!==tasks.length||new Set(candidates.map(item=>item.id)).size!==tasks.length)fail('The task list changed. Refresh before bringing in tasks.');
    for(const candidate of candidates){if(candidate.sourceHash!==sha(sourceBefore)||!tasks.some(task=>task.start===candidate.task.start&&task.raw===candidate.task.raw&&candidate.id===sha(`${source.path}\0${task.start}\0${task.raw}`)))fail('Source changed. Refresh before bringing in tasks.');}
    if (this.io.verifyTaskLines && /%%|<!--/.test(sourceBefore)) {
      this.io.verifyTaskLines(source.path, tasks);
    }
    if(tasks.some(task=>task.reason))fail('Some unchecked items need manual review. No items were moved.');
    const done=(await this.records()).filter(record=>record.type==='bring'&&record.status==='done'&&record.sourcePath===source.path);
    const anchorMap={};for(const task of tasks){
      if(done.some(record=>(task.anchor&&(record.sourceAnchor===task.anchor||record.sourceAnchors?.includes(task.anchor)))||[record.sourceMovedRaw,...(record.sourceMovedRaws||[])].filter(Boolean).includes(task.raw.replace(/^([-*+]) \[[^\]]\] /,'$1 '))))fail('An item was already moved. Review its saved operation before trying again.');
      for(const match of task.raw.matchAll(/\s\^([\w-]+)(?=\r?$)/gm)){const id=match[1];if((sourceBefore.match(new RegExp(`\\^${id}(?=\\s|$)`,'g'))||[]).length!==1)fail('Duplicate source block IDs need manual review.');if(new RegExp(`\\^${id}(?=\\s|$)`).test(destBefore))fail('Destination block ID collision: preserve the existing links and resolve it manually.');anchorMap[id]=id;}
    }
    const eol=eolOf(destBefore);
    const moved=tasks.map(task=>rewriteBlock(task.raw,source.path,destPath,anchorMap,(link,path)=>this.io.resolveLink(link,path)).replace(/\r?\n$/,''));
    const block=moved.join(eol)+eol,destinationHeading=headingName(this.destinationHeading||'Goals for the week'),destAfter=insertUnderHeading(destBefore,block,destinationHeading);
    if(destAfter.length>MAX_NOTE)fail('Destination is too large for this pilot.');
    const batchKey=sha(candidates.map(item=>item.id).sort().join('\0')+'\0'+destPath+'\0'+destinationHeading);
    return this.makeRecord({type:'bring',tracking:'plugin-record',batchKey,taskIds:candidates.map(item=>item.id),count:tasks.length,sourcePath:source.path,destPath,sourceBefore,sourceAfter:sourceBefore,destBefore,destAfter,carriedTaskKeys:tasks.map(carriedTaskKey),destinationHeading});
  }
  bringAll(candidates,destPath){
    const key=sha(candidates.map(item=>item.id).sort().join('\0')+'\0'+destPath+'\0'+(this.destinationHeading||'Goals for the week'));if(this.directTransfers.has(key))return this.directTransfers.get(key);
    const run=this.directTail.then(async()=>{await this.assertReady();const prior=(await this.records()).find(record=>record.batchKey===key&&record.status==='done');return prior||this.apply(await this.planAll(candidates,destPath));});
    this.directTail=run.catch(()=>{});this.directTransfers.set(key,run);run.finally(()=>this.directTransfers.delete(key)).catch(()=>{});return run;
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
    if(done.some(record=>(task.anchor && (record.sourceAnchor===task.anchor||record.sourceAnchors?.includes(task.anchor))) || [record.sourceMovedRaw,...(record.sourceMovedRaws||[])].filter(Boolean).includes(task.raw.replace(/^([-*+]) \[[^\]]\] /,'$1 '))))fail('This source block was already moved. Inspect its existing operation instead of creating a duplicate.');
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
      const writesSource=record.sourceBefore!==record.sourceAfter;
      if(writesSource && source===record.sourceAfter && dest!==record.destAfter)fail('Recovery state is inconsistent. Manual reconciliation required.');
      if(dest===record.destBefore)await this.io.cas(record.destPath,record.destBefore,record.destAfter);
      if(await this.io.read(record.destPath)!==record.destAfter)fail('Destination verification failed. Source was not changed.');
      record.status='destination-written';await this.save(record);
      if(writesSource && source===record.sourceBefore)await this.io.cas(record.sourcePath,record.sourceBefore,record.sourceAfter);
      if(await this.io.read(record.sourcePath)!==record.sourceAfter)fail('Source verification failed. Recovery required.');
    }
    record.status='done';await this.save(record);return record;
  }
  recover(id) { return this.queue(async()=>{const record=(await this.records()).find(record=>record.id===id);if(!record)fail('Operation missing.');if(record.status==='undoing')return this.undoRecord(record);if(!['prepared','destination-written'].includes(record.status))fail('Operation does not need recovery.');return this.resumeRecord(record);}); }
  undo(id) { return this.queue(async()=>{const record=(await this.records()).find(record=>record.id===id);if(!record || ['undone','cancelled'].includes(record.status))fail('Nothing to undo.');const others=(await this.pending()).filter(other=>other.id!==id);if(others.length)fail('Recover the other pending operation first.');return this.undoRecord(record);}); }
  async undoRecord(record) {
    if(record.type==='create')fail('Created notes are never automatically deleted. Keep or remove the pilot note manually.');
    const writesSource=record.sourceBefore!==record.sourceAfter;
    const dest=await this.io.read(record.destPath), source=writesSource?await this.io.read(record.sourcePath):null;
    // Check only the notes Undo would write, protecting any later edits.
    if(![record.destBefore,record.destAfter].includes(dest) || (writesSource && ![record.sourceBefore,record.sourceAfter].includes(source)))fail('Undo conflict: a note was edited later. No content was overwritten; reconcile from the operation backup.');
    record.status='undoing';await this.save(record);
    if(writesSource && source===record.sourceAfter)await this.io.cas(record.sourcePath,record.sourceAfter,record.sourceBefore);
    if(dest===record.destAfter)await this.io.cas(record.destPath,record.destAfter,record.destBefore);
    if((writesSource && await this.io.read(record.sourcePath)!==record.sourceBefore) || await this.io.read(record.destPath)!==record.destBefore)fail('Undo verification failed. Recovery is required.');
    record.status='undone';await this.save(record);return record;
  }
}

module.exports={JournalEngine,sha,safePath,calendarDate,weekForDate,weekFromKey,previousWeek,keyFromFilename,validDate,parseTasks,scheduledFor,rewriteBlock,PERIODS,FORTNIGHT_ANCHOR,periodForDate,periodFromKey,keyFromPeriodFilename,previousPeriod,hasGeneratedHeading,hasLeadingH1,MONTHS,futureLogText,DEFAULT_WEEKLY_TEMPLATE,weeklyLabel,weeklyText,headingName,markdownHeadings,insertUnderHeading,headerEndOffset};
