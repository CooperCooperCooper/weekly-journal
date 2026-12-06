'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const {calendarDate,weekForDate,weekFromKey,previousWeek,keyFromFilename,parseTasks,safePath,sha}=require('../src/core');
const {fixture,ROOT,SOURCE,DEST,FUTURE}=require('./helpers.cjs');
async function firstPlan(f){const candidates=await f.engine.candidates(DEST);return f.engine.plan(candidates.find(item=>item.path===SOURCE),DEST);}

test('ISO week-year, NZ midnight, travel, and DST use calendar dates',()=>{
  for(const date of ['2026-12-28','2027-01-01','2027-01-03'])assert.equal(weekForDate(new Date(date+'T00:00:00Z')).key,'2026-W53');
  assert.equal(weekForDate(new Date('2027-01-04T00:00:00Z')).key,'2027-W01');
  assert.equal(weekForDate(calendarDate(new Date('2026-11-01T10:59:59Z'))).key,'2026-W44');
  assert.equal(weekForDate(calendarDate(new Date('2026-11-01T11:00:00Z'))).key,'2026-W45');
  assert.equal(weekForDate(calendarDate(new Date('2026-09-27T11:01:00Z'))).from,'2026-09-28');
  assert.equal(previousWeek(weekFromKey('2027-W01')).key,'2026-W53');
  assert.throws(()=>weekFromKey('2027-W53'));assert.equal(keyFromFilename(DEST),'2026-W45');
  assert.equal(keyFromFilename('2026 W01 archive/Weeks/2026 W45 - 2 to 8 November.md'),'2026-W45');
});
test('week titles sort by year and zero-padded week; Windows filename contains no pipe',()=>{
  const week=weekFromKey('2026-W44');assert.equal(week.from,'2026-10-26');assert.equal(week.to,'2026-11-01');assert.match(week.title,/2026 W44 \|/);assert(!week.filename.includes('|'));
  assert.match(weekFromKey('2026-W53').filename,/2026.*2027/);
});
test('unsafe roots and out-of-scope paths are rejected',async t=>{
  for(const path of ['', '../notes','C:/notes','/notes','a\\b','.obsidian','a/../b','CON','a/.git','notes|x','notes#x'])assert.throws(()=>safePath(path),path);
  const f=fixture(t);const candidate=(await f.engine.candidates(DEST))[0];await assert.rejects(f.engine.plan(candidate,'Daily Notes/02-Nov-26.md'),/outside/);assert.equal(f.writes.length,0);
});
test('parser skips frontmatter and code, groups descendants, and excludes completed parents',()=>{
  const text='---\nnote: "- [ ] metadata"\n---\n```md\n- [ ] sample\n```\n- [ ] Parent\n  notes\n  - [x] Child\n\n  more context\n\nUnrelated prose\n- [x] Done\n  - [ ] Not independently movable\n- [>] Custom\n';
  const tasks=parseTasks(text);assert.equal(tasks.length,2);assert.equal(tasks[0].title,'Parent');assert(tasks[0].raw.includes('more context'));assert(!tasks[0].raw.includes('Unrelated'));assert(tasks[1].reason.includes('Custom'));
});
test('CRLF and nested notes survive a complete selected migration; unrelated files unchanged',async t=>{
  const source='# Last week\r\n\r\n- [ ] Selected\r\n  Notes with  two spaces\r\n  - [x] Child\r\n\r\n- [ ] Leave here\r\n';
  const f=fixture(t,{source,dest:'# This week\r\n\r\n'});const daily=f.read('Daily Notes/02-Nov-26.md'),settings=f.read('.obsidian/core-plugins.json');
  const plan=await firstPlan(f);assert.equal(f.read(SOURCE),source);assert.equal((await f.engine.records()).length,0);
  await f.engine.apply(plan);assert(f.read(DEST).includes('  Notes with  two spaces\r\n  - [x] Child\r\n'));assert.match(f.read(SOURCE),/- Selected — Moved to/);assert(!f.read(SOURCE).includes('- [x] Selected'));assert(f.read(SOURCE).includes('- [ ] Leave here\r\n'));
  assert(!f.read(DEST).includes('From [['));assert(f.read(SOURCE).includes(`[[${DEST}|`));assert.equal(f.read('Daily Notes/02-Nov-26.md'),daily);assert.equal(f.read('.obsidian/core-plugins.json'),settings);
  assert(f.writes.every(path=>path===SOURCE || path===DEST));assert.equal((await f.engine.records())[0].status,'done');
});
test('Future Log filters exact dates and week headings; no automatic imports',async t=>{
  const f=fixture(t,{future:'# Future\n## 2026-11-04\n- [ ] Due\n## 2026-W45\n- [ ] Week only\n## 2026-11-20\n- [ ] Later\n## Someday\n- [ ] Undated\n'});
  const before=f.read(DEST),items=await f.engine.candidates(DEST);assert.deepEqual(items.filter(item=>item.group==='Future Log').map(item=>item.task.title),['Due','Week only']);await f.engine.openWeek(f.week);assert.equal(f.read(DEST),before);assert.equal(f.writes.length,0);
});
test('cross-calendar-year week reads the two relevant Future Logs only',async t=>{
  const f=fixture(t,{future:'# Future\n## 2026-12-31\n- [ ] December\n'});const week=weekFromKey('2026-W53');const dest=await f.engine.openWeek(week);f.put(`${ROOT}/Future/2027 Future Log.md`,'# Future\n## 2027-01-02\n- [ ] January\n## 2027-01-10\n- [ ] Later\n');
  assert.deepEqual((await f.engine.candidates(dest)).filter(item=>item.group==='Future Log').map(item=>item.task.title),['December','January']);
});
test('same apply retried or double-clicked produces exactly one destination task',async t=>{
  const f=fixture(t),plan=await firstPlan(f);await Promise.all([f.engine.apply(plan),f.engine.apply(plan)]);await f.restart().apply(plan);assert.equal((f.read(DEST).match(/Book car service/g)||[]).length,1);assert.equal((await f.engine.records()).length,1);
});
test('identical-looking tasks remain distinct identities',async t=>{
  const f=fixture(t,{source:'# Week\n\n- [ ] Same\n- [ ] Same\n'});const items=await f.engine.candidates(DEST);const sourceItems=items.filter(item=>item.path===SOURCE);assert.equal(sourceItems.length,2);assert.notEqual(sourceItems[0].id,sourceItems[1].id);
  await f.engine.apply(await f.engine.plan(sourceItems[0],DEST));const second=(await f.engine.candidates(DEST)).find(item=>item.path===SOURCE);await f.engine.apply(await f.engine.plan(second,DEST));assert.equal((f.read(DEST).match(/- \[ \] Same/g)||[]).length,2);
});
test('source or destination changed after preview stops before writes',async t=>{
  for(const changed of [SOURCE,DEST]){const f=fixture(t),plan=await firstPlan(f);f.put(changed,f.read(changed)+'\nUser edit\n');const beforeSource=f.read(SOURCE),beforeDest=f.read(DEST);await assert.rejects(f.engine.apply(plan),/changed after/);assert.equal(f.read(SOURCE),beforeSource);assert.equal(f.read(DEST),beforeDest);assert.equal((await f.engine.records()).length,0);}
});
test('race inside destination compare-and-swap preserves the concurrent edit',async t=>{
  const f=fixture(t),plan=await firstPlan(f);f.hooks.beforeCas=async path=>{if(path===DEST){delete f.hooks.beforeCas;f.put(DEST,f.read(DEST)+'\nConcurrent text\n');}};
  await assert.rejects(f.engine.apply(plan),/Concurrent/);assert(f.read(DEST).includes('Concurrent text'));assert.equal(f.read(SOURCE),plan.sourceBefore);assert.equal((await f.engine.pending()).length,1);await assert.rejects(f.engine.openFuture(),/recovery/);
});
test('crash after destination write resumes after restart without copying twice',async t=>{
  const f=fixture(t),plan=await firstPlan(f);f.hooks.afterCas=async path=>{if(path===DEST){delete f.hooks.afterCas;throw new Error('Simulated crash');}};
  await assert.rejects(f.engine.apply(plan),/Simulated crash/);assert.equal(f.read(SOURCE),plan.sourceBefore);assert.equal(f.read(DEST),plan.destAfter);
  const fresh=f.restart();await fresh.recover(plan.id);assert.equal(f.read(SOURCE),plan.sourceAfter);assert.equal((f.read(DEST).match(/Book car service/g)||[]).length,1);assert.equal((await fresh.pending()).length,0);
});
test('crash after source write reconciles both completed writes',async t=>{
  const f=fixture(t),plan=await firstPlan(f);f.hooks.afterCas=async path=>{if(path===SOURCE){delete f.hooks.afterCas;throw new Error('Crash after source');}};
  await assert.rejects(f.engine.apply(plan));await f.restart().recover(plan.id);assert.equal(f.read(SOURCE),plan.sourceAfter);assert.equal(f.read(DEST),plan.destAfter);
});
test('pending partial transfer can be rolled back without source loss',async t=>{
  const f=fixture(t),plan=await firstPlan(f);f.hooks.afterCas=async path=>{if(path===DEST){delete f.hooks.afterCas;throw new Error('Crash');}};await assert.rejects(f.engine.apply(plan));await f.restart().undo(plan.id);assert.equal(f.read(SOURCE),plan.sourceBefore);assert.equal(f.read(DEST),plan.destBefore);
});
test('recovery refuses conflicting edits without overwriting either file',async t=>{
  const f=fixture(t),plan=await firstPlan(f);f.hooks.afterCas=async path=>{if(path===DEST){delete f.hooks.afterCas;throw new Error('Crash');}};await assert.rejects(f.engine.apply(plan));f.put(SOURCE,f.read(SOURCE)+'Later source edit\n');const source=f.read(SOURCE),dest=f.read(DEST);await assert.rejects(f.restart().recover(plan.id),/Recovery conflict/);await assert.rejects(f.restart().undo(plan.id),/Undo conflict/);assert.equal(f.read(SOURCE),source);assert.equal(f.read(DEST),dest);
});
test('Undo survives restart and restores only an unchanged operation',async t=>{
  const f=fixture(t),plan=await firstPlan(f);await f.engine.apply(plan);await f.restart().undo(plan.id);assert.equal(f.read(SOURCE),plan.sourceBefore);assert.equal(f.read(DEST),plan.destBefore);assert.equal((await f.engine.records())[0].status,'undone');
});
test('Undo refuses all later edits instead of restoring stale whole-file content',async t=>{
  const f=fixture(t),plan=await firstPlan(f);await f.engine.apply(plan);f.put(DEST,f.read(DEST)+'\nNew work\n');const before=f.read(DEST);await assert.rejects(f.engine.undo(plan.id),/Undo conflict/);assert.equal(f.read(DEST),before);assert.equal(f.read(SOURCE),plan.sourceAfter);
});
test('an interrupted Undo resumes in Undo direction',async t=>{
  const f=fixture(t),plan=await firstPlan(f);await f.engine.apply(plan);f.hooks.afterCas=async path=>{if(path===SOURCE){delete f.hooks.afterCas;throw new Error('Undo crash');}};await assert.rejects(f.engine.undo(plan.id));assert.equal((await f.engine.pending())[0].status,'undoing');await f.restart().recover(plan.id);assert.equal(f.read(SOURCE),plan.sourceBefore);assert.equal(f.read(DEST),plan.destBefore);
});
test('before-copies are immutable across progress updates and are checksum verified',async t=>{
  const f=fixture(t),plan=await firstPlan(f);await f.engine.apply(plan);const backup=`.obsidian/plugins/weekly-journal-pilot/operations/${plan.id}.backup.json`,original=f.read(backup);await f.engine.undo(plan.id);assert.equal(f.read(backup),original);const saved=JSON.parse(original);saved.sourceBefore+='corrupted';f.put(backup,JSON.stringify(saved));await assert.rejects(f.engine.records(),/checksum/);
});
test('corrupted progress stops writes while immutable before-copies remain available',async t=>{
  const f=fixture(t),plan=await firstPlan(f);await f.engine.apply(plan);const dir='.obsidian/plugins/weekly-journal-pilot/operations/';f.put(dir+plan.id+'.json','{"truncated');await assert.rejects(f.engine.openWeek(),/unreadable/);assert.equal(JSON.parse(f.read(dir+plan.id+'.backup.json')).sourceBefore,plan.sourceBefore);
});
test('existing notes, repeated open and file-creation races are never overwritten',async t=>{
  const f=fixture(t);assert.equal(await f.engine.openWeek(f.week),DEST);assert.equal(f.writes.length,0);
  const next=weekFromKey('2026-W46');const [one,two]=await Promise.all([f.engine.openWeek(next),f.engine.openWeek(next)]);assert.equal(one,two);assert.equal(f.writes.filter(path=>path===one).length,1);
  f.hooks.beforeCreate=async path=>{delete f.hooks.beforeCreate;f.put(path,'An externally created note\n');};const other=weekFromKey('2026-W47');await assert.rejects(f.engine.openWeek(other));assert.equal(f.read(`${ROOT}/Weeks/${other.filename}`),'An externally created note\n');
});
test('duplicate week filenames stop ambiguous lookup',async t=>{const f=fixture(t);f.put(`${ROOT}/Weeks/2026-W45.md`,'# Other version\n');await assert.rejects(f.engine.openWeek(f.week),/Multiple/);assert.equal(f.writes.length,0);});
test('user block IDs are preserved and internal copied-block links remain valid',async t=>{
  const f=fixture(t,{source:'# Week\n\n- [ ] Root ^keep-root\n  - Detail ^keep-child\n  - [[#^keep-child|Jump to detail]]\n  - [[Reference|Reference note]]\n  - ![[attachment.png]]\n'});const plan=await firstPlan(f);await f.engine.apply(plan);assert(f.read(SOURCE).includes('^keep-root'));assert(f.read(SOURCE).includes('^keep-child'));assert(f.read(DEST).includes(' ^keep-root'));assert(f.read(DEST).includes(' ^keep-child'));assert(f.read(DEST).includes(`[[${DEST}#^keep-child|Jump to detail]]`));assert(f.read(DEST).includes('[[Reference.md|Reference note]]'));assert(f.read(DEST).includes('![[attachment.png]]'));assert(!f.read(DEST).includes(`From [[${SOURCE}`));assert(f.read(SOURCE).includes(`[[${DEST}|`));
});
test('unsupported links, duplicate anchors and recurring/custom tasks fail closed',async t=>{
  for(const task of ['- [ ] Relative [file](../reference.md)\n','- [ ] Unknown [[Missing note]]\n','- [ ] Heading [[Reference#Heading]]\n','- [ ] HTML <a href="../reference.md">link</a>\n','- [ ] Recurring 🔁 every week\n','- [ ] Parent\n  - [>] custom child\n','- [ ] Task ^duplicate\n  - Other ^duplicate\n']){const f=fixture(t,{source:'# Week\n'+task});await assert.rejects(firstPlan(f));assert.equal(f.writes.length,0);}
});
test('no task text is executed; preview and note text retain literal content',async t=>{
  const f=fixture(t,{source:'# Week\n- [ ] <script>alert(1)</script> and `literal`\n  user context\n'});const plan=await firstPlan(f);await f.engine.apply(plan);assert(f.read(DEST).includes('<script>alert(1)</script> and `literal`'));assert(f.read(DEST).includes('  user context'));
});
test('created files are never automatically deleted by Undo',async t=>{const f=fixture(t);const newPath=await f.engine.openWeek(weekFromKey('2026-W46'));const record=(await f.engine.records()).find(record=>record.destPath===newPath);await assert.rejects(f.engine.undo(record.id),/never automatically deleted/);assert(fs.existsSync(f.file(newPath)));});
test('a modified preview is rejected before any operation record or note write',async t=>{const f=fixture(t),plan=await firstPlan(f);plan.sourceAfter+='forged';await assert.rejects(f.engine.apply(plan),/modified/);assert.equal(f.writes.length,0);assert.equal((await f.engine.records()).length,0);});
test('manually reopening a moved source while retaining its anchor cannot duplicate it',async t=>{const f=fixture(t),plan=await firstPlan(f);await f.engine.apply(plan);f.put(SOURCE,f.read(SOURCE).replace('- Book car service','- [ ] Book car service'));const reopened=(await f.engine.candidates(DEST)).find(item=>item.path===SOURCE && item.task.anchor===plan.sourceAnchor);await assert.rejects(f.engine.plan(reopened,DEST),/already moved/);assert.equal((f.read(DEST).match(/- \[ \] Book car service/g)||[]).length,1);});
