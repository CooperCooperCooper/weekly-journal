'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const core=require('../src/core'),{fixture,ROOT,SOURCE,DEST,FUTURE}=require('./helpers.cjs');
const date=value=>new Date(value+'T00:00:00Z');
test('weekly remains the default and retains v0.1 filenames and content',async t=>{const f=fixture(t),before=f.read(DEST);assert.equal(f.engine.period,'weekly');assert.equal(await f.engine.openPeriod(core.periodFromKey('2026-W45')),DEST);assert.equal(f.read(DEST),before);assert.equal(core.periodForDate(date('2026-11-02')).filename,core.weekForDate(date('2026-11-02')).filename);});
test('monthly calendar boundaries include leap February and century rules',()=>{for(const [key,to] of [['2024-M02','2024-02-29'],['2026-M02','2026-02-28'],['2000-M02','2000-02-29'],['2100-M02','2100-02-28']]){const p=core.periodFromKey(key);assert.equal(p.from,key.slice(0,4)+'-02-01');assert.equal(p.to,to);assert.equal(core.periodForDate(date(to),'monthly').key,key);}assert.equal(core.previousPeriod(core.periodFromKey('2027-M01')).key,'2026-M12');});
test('NZ midnight controls month and week independently of UTC/device date',()=>{const before=core.calendarDate(new Date('2026-10-31T10:59:59Z')),after=core.calendarDate(new Date('2026-10-31T11:00:00Z'));assert.equal(core.periodForDate(before,'monthly').key,'2026-M10');assert.equal(core.periodForDate(after,'monthly').key,'2026-M11');assert.equal(core.periodForDate(after,'weekly').key,'2026-W44');});
test('fortnights have a fixed Monday anchor and do not reset at New Year',()=>{
  assert.equal(core.FORTNIGHT_ANCHOR,'2026-01-05');
  const first=core.periodForDate(date('2026-01-05'),'fortnightly');assert.equal(first.from,'2026-01-05');assert.equal(first.to,'2026-01-18');assert.equal(first.key,'2026-F01');assert.equal(core.periodForDate(date('2026-01-18'),'fortnightly').key,first.key);assert.equal(core.periodForDate(date('2026-01-19'),'fortnightly').key,'2026-F02');
  const boundary=core.periodForDate(date('2027-01-01'),'fortnightly');assert.equal(boundary.from,'2026-12-21');assert.equal(boundary.to,'2027-01-03');assert.equal(boundary.key,'2026-F26');assert.equal(core.periodForDate(date('2027-01-04'),'fortnightly').key,'2027-F01');
  assert.equal(core.periodFromKey('2018-F27').from,'2018-12-31');assert.equal(core.periodForDate(date('2019-01-01'),'fortnightly').key,'2018-F27');assert.equal(core.periodFromKey('2019-F01').from,'2019-01-14');
});
test('fortnight boundaries remain fourteen calendar days across DST',()=>{const p=core.periodForDate(core.calendarDate(new Date('2026-09-27T11:01:00Z')),'fortnightly');assert.equal(new Date(p.from).getUTCDay(),1);assert.equal((date(p.to)-date(p.from))/86400000,13);assert.equal(core.periodForDate(date(p.from),'fortnightly').key,p.key);assert.equal(core.periodForDate(date(p.to),'fortnightly').key,p.key);});
test('period keys round-trip without gaps or overlaps across multiple years',()=>{
  for(const mode of ['weekly','fortnightly','monthly']){
    let p=core.periodForDate(date('2023-12-20'),mode);
    for(let i=0;i<110;i++){
      assert.equal(core.periodFromKey(p.key).from,p.from);assert.equal(core.periodFromKey(p.key).to,p.to);
      const next=core.periodForDate(new Date(date(p.to).valueOf()+86400000),mode);assert.equal(core.previousPeriod(next).key,p.key);assert.equal(date(next.from)-date(p.to),86400000);p=next;
    }
  }
});
test('invalid periods and filenames cannot create or target arbitrary files',()=>{for(const key of ['2026-M00','2026-M13','2026-F00','2026-F28','2027-W53','2026-X01','../../2026-M01'])assert.throws(()=>core.periodFromKey(key));assert.equal(core.keyFromPeriodFilename('2026 W45 old/2026 M11 - November.md'),'2026-M11');assert.equal(core.keyFromPeriodFilename('2026 M13.md'),null);assert.throws(()=>core.periodForDate(date('2026-11-02'),'daily'));});
test('changing period creates a separate series without renaming or rewriting weekly notes',async t=>{
  const f=fixture(t),beforeSource=f.read(SOURCE),beforeDest=f.read(DEST);f.engine.period='monthly';const month=await f.engine.openPeriod(core.periodFromKey('2026-M11'));assert(month.startsWith(ROOT+'/Months/'));assert.equal(f.read(SOURCE),beforeSource);assert.equal(f.read(DEST),beforeDest);assert.equal(await f.engine.findWeek(f.week),DEST);assert((await f.engine.candidates(DEST)).some(c=>c.path===SOURCE));assert.equal((await f.engine.records()).length,1);
});
test('monthly and fortnightly imports come from their own preceding series',async t=>{
  for(const mode of ['monthly','fortnightly']){
    const f=fixture(t),period=core.periodForDate(date('2026-11-02'),mode),prior=core.previousPeriod(period);const priorPath=`${f.engine.periodFolder(prior)}/${prior.filename}`;f.put(priorPath,'# Prior period\n- [ ] Carry this period task\n  - Keep these notes\n');const target=await f.engine.openPeriod(period);const candidates=await f.engine.candidates(target);assert(candidates.some(c=>c.path===priorPath));assert(!candidates.some(c=>c.path===SOURCE));
    const selected=candidates.find(c=>c.path===priorPath);await f.engine.bring(selected,target);assert(f.read(target).includes('Keep these notes'));assert(f.read(priorPath).includes(period.key));await f.restart().undo((await f.engine.records()).find(r=>r.type==='bring').id);assert.equal(f.read(priorPath),'# Prior period\n- [ ] Carry this period task\n  - Keep these notes\n');
  }
});
test('exact Future Log dates match the selected period; period headings match only the same series',async t=>{
  const f=fixture(t);f.put(FUTURE,'# Future\n## 2026-11-30\n- [ ] Dated monthly task\n## 2026-M11\n- [ ] Monthly-only task\n## 2026-W45\n- [ ] Weekly-only task\n## Someday\n- [ ] No implied date\n');const target=await f.engine.openPeriod(core.periodFromKey('2026-M11'));const titles=(await f.engine.candidates(target)).map(c=>c.task.title);assert.deepEqual(titles,['Dated monthly task','Monthly-only task']);
});
test('generated H1 recognition is exact and never removes source headings',()=>{
  const p=core.periodFromKey('2026-W45');assert(core.hasGeneratedHeading(`# ${p.title}\n\n`,p));assert(core.hasGeneratedHeading(`---\naliases: []\n---\n\n# ${p.title}\n`,p));assert(!core.hasGeneratedHeading('# My own title\n\n# '+p.title,p));assert(!core.hasGeneratedHeading('Intro\n\n# '+p.title,p));assert(!core.hasGeneratedHeading('# '+p.title+' extra',p));
});
test('direct Bring in is idempotent and preserves the complete indented subtree, excluding siblings',async t=>{
  const source='# Previous\n\n- [ ] Selected parent\n  Multiline information\n\n  More information after a blank line\n  - [ ] Child\n    - [x] Grandchild\n\tTabbed context\n\n- [ ] Sibling must stay\n  Sibling-only note\n';const f=fixture(t,{source});const selected=(await f.engine.candidates(DEST)).find(c=>c.path===SOURCE);const results=await Promise.all([f.engine.bring(selected,DEST),f.engine.bring(selected,DEST)]);assert.equal(results[0].id,results[1].id);await f.restart().bring(selected,DEST);const moved=f.read(DEST);for(const part of ['  Multiline information','\n\n  More information','  - [ ] Child','    - [x] Grandchild','\tTabbed context'])assert(moved.includes(part),part);assert(!moved.includes('Sibling must stay'));assert(!moved.includes('Sibling-only note'));assert(f.read(SOURCE).includes('- [ ] Sibling must stay\n  Sibling-only note'));assert.equal((moved.match(/- \[ \] Selected parent/g)||[]).length,1);assert(!f.read(SOURCE).includes('- [x] Selected parent'));
});
test('direct Bring in does not overwrite a user edit or unsupported structure',async t=>{const f=fixture(t);const selected=(await f.engine.candidates(DEST)).find(c=>c.path===SOURCE);f.put(SOURCE,f.read(SOURCE)+'\nUser edit\n');const dest=f.read(DEST);await assert.rejects(f.engine.bring(selected,DEST),/changed/);assert.equal(f.read(DEST),dest);assert(f.read(SOURCE).includes('User edit'));});
