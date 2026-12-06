'use strict';
const {Plugin,PluginSettingTab,Setting,MarkdownView,TFile,TFolder,Modal,SuggestModal,Notice,normalizePath,editorInfoField}=require('obsidian');
const {StateField}=require('@codemirror/state');
const {Decoration,WidgetType,EditorView}=require('@codemirror/view');
const core=require('./core');

class RecoveryModal extends Modal {
  constructor(app,plugin){super(app);this.plugin=plugin;}
  async onOpen(){
    const el=this.contentEl;el.empty();el.createEl('h2',{text:'Undo and recovery'});
    try{
      const records=(await this.plugin.engine.records()).sort((a,b)=>b.createdAt.localeCompare(a.createdAt));
      const pending=records.filter(record=>['prepared','destination-written','undoing'].includes(record.status));
      const moves=records.filter(record=>record.type==='bring'&&['done','undone'].includes(record.status)).slice(0,20);
      if(!pending.length&&!moves.length)el.createEl('p',{text:'No tasks have been carried forward yet. After you populate a week, you can undo that move here.'});
      for(const record of [...pending,...moves]){
        const row=el.createDiv({cls:'wj-operation'});
        const labels={done:'Tasks carried forward',undone:'Move undone',undoing:'Undo interrupted'};
        const status=labels[record.status] || (record.type==='create'?'Note creation interrupted':'Move interrupted');
        row.createEl('strong',{text:status});
        const name=path=>path.split('/').pop().replace(/\.md$/,'');
        row.createEl('p',{text:record.sourcePath?name(record.sourcePath)+' → '+name(record.destPath):name(record.destPath)});
        const action=(label,fn)=>row.createEl('button',{text:label}).addEventListener('click',()=>this.act(fn));
        if(pending.includes(record)) action(record.status==='undoing'?'Finish undo':'Finish safely',()=>this.plugin.engine.recover(record.id));
        if(record.type==='bring'&&record.status!=='undone'&&record.status!=='undoing') action(record.status==='done'?'Undo move':'Roll back safely',()=>this.plugin.engine.undo(record.id));
      }
    }catch(error){el.createEl('p',{text:error.message,cls:'wj-error'});}
  }
  async act(fn){try{await fn();await this.onOpen();await this.plugin.refreshPanels();}catch(error){new Notice(error.message,15000);}}
  onClose(){this.contentEl.empty();}
}

function validFolderPath(path) {
  try { core.safePath(path); return true; } catch { return false; }
}

class JournalFolderPicker extends SuggestModal {
  constructor(app, current, choose) {
    super(app);
    this.choose = choose;
    this.setPlaceholder('Search folders or type a new folder path');
    const paths = app.vault.getAllLoadedFiles().filter(file => file instanceof TFolder)
      .map(folder => folder.path).filter(validFolderPath).sort((a,b) => a.localeCompare(b));
    this.paths = [...new Set([current, ...paths])];
  }
  getSuggestions(query) {
    const text = query.trim(), lower = text.toLowerCase();
    const matches = this.paths.filter(path => path.toLowerCase().includes(lower));
    const exact = matches.find(path => path.toLowerCase() === lower);
    const first = exact ? [exact, ...matches.filter(path => path !== exact)] : matches;
    const items = first.slice(0,30).map(path => ({path}));
    if (text && !exact && validFolderPath(text) && !this.app.vault.getAbstractFileByPath(text)) {
      items.push({path:text, isNew:true});
    }
    return items;
  }
  renderSuggestion(item, el) { el.setText(item.isNew ? 'Use new folder: ' + item.path : item.path); }
  onChooseSuggestion(item) { return this.choose(item.path); }
}

function addChoice(setting, initial, choices, customLabel, onChange) {
  let dropdown, input, value = initial, custom = false;
  function setOptions(options) {
    dropdown.selectEl.empty();
    for (const option of new Set([initial, ...options, value].filter(Boolean))) {
      dropdown.addOption(option, option);
    }
    dropdown.addOption('', customLabel);
    dropdown.setValue(custom ? '' : value);
  }
  setting.addDropdown(control => {
    dropdown = control;
    control.onChange(selected => {
      custom = selected === '';
      value = custom ? input.getValue() : selected;
      input.inputEl.hidden = !custom;
      if (custom) input.inputEl.focus();
      return onChange(value,custom);
    });
  }).addText(control => {
    input = control;
    input.inputEl.hidden = true;
    input.inputEl.setAttribute('aria-label', customLabel);
    control.setValue('').onChange(text => { value = text.trim(); return onChange(value,true); });
  });
  setOptions(choices);
  return setOptions;
}

function settingsGroup(parent, title) {
  const group = parent.createEl('section', {cls:'wj-settings-group'});
  group.createEl('h3', {text:title});
  return group.createDiv({cls:'wj-settings-rows'});
}

function showDateExamples(parent) {
  const week = core.weekForDate(core.calendarDate());
  const examples = parent.createEl('details', {cls:'wj-date-examples'});
  examples.createEl('summary', {text:'Date field examples for this week'});
  const list = examples.createEl('dl');
  for (const key of ['date_range','year','week','week_key','start_date','end_date']) {
    const field = '{{' + key + '}}';
    const pair = list.createDiv();
    pair.createEl('dt').createEl('code', {text:field});
    pair.createEl('dd', {text:core.weeklyText(week,field)});
  }
}

class JournalSettings extends PluginSettingTab {
  constructor(app,plugin){
    super(app,plugin);
    this.plugin=plugin;
    this.draft={...plugin.settings};
    this.pending=new Map();
    this.saving=Promise.resolve();
  }

  change(key,value,delayed=false) {
    this.draft[key]=value;
    this.pending.set(key,value);
    clearTimeout(this.timer);
    if (!delayed) return this.flush();
    this.timer=setTimeout(()=>this.flush(),350);
  }

  editText(key,value,errorEl) {
    try {
      if (key==='weeklyTemplate') core.weeklyText(core.weekForDate(core.calendarDate()),value);
      else core.headingName(value);
    } catch (error) {
      errorEl.setText(error.message);
      errorEl.hidden=false;
      return;
    }
    errorEl.hidden=true;
    return this.change(key,value,true);
  }

  flush() {
    clearTimeout(this.timer);
    const plugin=this.plugin;
    for (const [key,value] of this.pending) {
      this.saving=this.saving.then(async()=>{
        const engine=plugin.engine;
        await engine.queue(async()=>{
          if (plugin.settings[key]===value) return;
          const next={...plugin.settings,[key]:value};
          if (key==='root') {
            core.safePath(value);
            await engine.assertReady();
            const parts=value.split('/');
            while (parts.length) {
              if (this.app.vault.getAbstractFileByPath(parts.join('/')) instanceof TFile) throw new Error('A note already uses that folder path.');
              parts.pop();
            }
            next.historyRoots=[...new Set([...engine.historyRoots,engine.root])].filter(root=>root!==value);
          }
          await plugin.saveData(next);
          plugin.settings=next;
          if (key==='root') {
            engine.setRoot(value,next.historyRoots);
            for(const {view} of this.app.workspace.getLeavesOfType('markdown')) view.editor?.cm?.dispatch?.({});
          }
          else engine[key]=value;
        });
        if (plugin.active && key!=='weeklyTemplate') await plugin.refreshPanels();
      }).catch(error=>{
        if (this.draft[key]===value) this.draft[key]=plugin.settings[key];
        new Notice('Could not apply journal setting: '+error.message);
      });
    }
    this.pending.clear();
    return this.saving;
  }

  hide(){return this.flush();}

  display(){
    const plugin=this.plugin,draft=this.draft;this.containerEl.empty();this.containerEl.createEl('h2',{text:plugin.manifest.name});
    const notes = settingsGroup(this.containerEl,'Weekly notes');
    new Setting(notes).setName('Journal folder')
      .setDesc('New weekly notes are saved directly in this folder. Existing weekly notes in its Weeks subfolder are also available.')
      .addButton(button=>button.setButtonText(draft.root).onClick(()=>{
        new JournalFolderPicker(this.app,draft.root,async path=>{
          await this.change('root',path);
          button.setButtonText(this.draft.root);
        }).open();
      }));

    const sections = () => core.markdownHeadings(draft.weeklyTemplate)
      .filter(heading => heading.level > 1 && !heading.name.includes('{{')).map(heading => heading.name);
    let refreshSections,templateError;
    const template = new Setting(notes).setName('Weekly note template')
      .setDesc('Write the headings and prompts you want in each new weekly note. Date fields fill in when the note is created.')
      .addTextArea(control => {
        control.setValue(draft.weeklyTemplate).onChange(text => {
          this.editText('weeklyTemplate',text,templateError);
          refreshSections(sections());
        });
        control.inputEl.setAttribute('rows','12');
        control.inputEl.setAttribute('aria-label','Weekly note template');
      });
    template.settingEl.classList.add('wj-template-setting');
    templateError=template.controlEl.createDiv({cls:'wj-error'});
    templateError.hidden=true;
    showDateExamples(template.controlEl);
    const carry = settingsGroup(this.containerEl,'Carry-forward');
    const headingSetting = new Setting(carry).setName('Destination heading')
      .setDesc('Choose which section receives unfinished tasks. This list uses the section headings in your template. A custom heading is added to the note if needed.');
    const headingError=headingSetting.controlEl.createDiv({cls:'wj-error'});
    headingError.hidden=true;
    refreshSections = addChoice(headingSetting, draft.destinationHeading, sections(), 'Custom heading…',
      (value,custom) => {
        if (custom) return this.editText('destinationHeading',value,headingError);
        headingError.hidden=true;
        return this.change('destinationHeading',value);
      });
    new Setting(carry).setName('Use an earlier week if last week is missing')
      .setDesc('If you skipped a week, the populate button can use your most recent earlier weekly note. Tasks move only when you click it.')
      .addToggle(control => control.setValue(draft.offerRecent).onChange(value => this.change('offerRecent',value)));
    const tools = settingsGroup(this.containerEl,'History and troubleshooting');
    new Setting(tools).setName('Recheck previous week')
      .setDesc('Refresh the populate button if you edited an earlier note and the button looks out of date. This only checks for unfinished tasks.')
      .addButton(button=>button.setButtonText('Refresh').onClick(()=>plugin.run(()=>plugin.refreshPanels())));
    new Setting(tools).setName('Undo and recovery')
      .setDesc('Review recent moves, undo a move, or finish one that was interrupted. Undo checks for edits in the notes it would restore.')
      .addButton(button=>button.setButtonText('View moves').onClick(()=>new RecoveryModal(this.app,plugin).open()));
  }
}

async function defaultRoot(adapter,operations) {
  const legacy='Weekly Journal Pilot', current='Weekly Journal';
  if(await adapter.exists(operations)) {
    const backup=(await adapter.list(operations)).files.find(path=>path.endsWith('.backup.json'));
    if(backup && JSON.parse(await adapter.read(backup)).destPath?.startsWith(current+'/')) return current;
    return legacy;
  }
  return await adapter.exists(legacy)?legacy:current;
}

module.exports=class WeeklyJournalPlugin extends Plugin {
  async onload(){
    const data=await this.loadData();
    const vault=this.app.vault;
    const operations=normalizePath(vault.configDir+'/plugins/'+this.manifest.id+'/operations');
    const root=data?.root ?? await defaultRoot(vault.adapter,operations);
    this.settings={weeklyTemplate:core.DEFAULT_WEEKLY_TEMPLATE,destinationHeading:'Goals for the week',offerRecent:true,...data,root,period:'weekly'};
    core.safePath(this.settings.root);core.headingName(this.settings.destinationHeading);core.weeklyText(core.periodFromKey('2026-W47'),this.settings.weeklyTemplate);
    this.panelStates=new Map();this.titleContainers=new Set();this.hostObservers=new Map();this.editorMounts=new Map();this.active=true;this.makeEngine();this.installEditorPanel();
    this.addRibbonIcon('notebook-pen','Open this week',()=>this.run(()=>this.openWeek()));
    this.addCommand({id:'open-this-week',name:'Open this week',callback:()=>this.run(()=>this.openWeek())});
    this.addCommand({id:'refresh-setup',name:'Recheck previous week',callback:()=>this.run(()=>this.refreshPanels())});
    this.addCommand({id:'operations',name:'Undo and recovery',callback:()=>new RecoveryModal(this.app,this).open()});
    this.preferences=new JournalSettings(this.app,this);
    this.addSettingTab(this.preferences);
    this.register(()=>this.preferences.flush());
    const refresh=()=>{clearTimeout(this.refreshTimer);this.refreshTimer=setTimeout(()=>this.run(()=>this.refreshPanels()),100);};
    this.register(()=>{this.active=false;clearTimeout(this.refreshTimer);this.removePanels();this.editorMounts.clear();});
    for(const event of ['active-leaf-change','file-open','layout-change','editor-change'])this.registerEvent(this.app.workspace.on(event,refresh));
    this.registerEvent(this.app.vault.on('modify',file=>{if(file.path.startsWith(this.engine.root+'/')||file.path.startsWith(this.engine.journalDir+'/'))refresh();}));
    this.registerEvent(this.app.vault.on('rename',refresh));this.registerEvent(this.app.vault.on('delete',refresh));
    this.registerMarkdownPostProcessor?.(refresh);
    this.app.workspace.onLayoutReady(()=>{
      if (!this.active) return;
      refresh();
    });
  }
  async run(fn){try{return await fn();}catch(error){new Notice(`Journal: ${error.message}`,15000);console.error('Weekly Journal',error);}}
  makeEngine(){
    const vault=this.app.vault,adapter=vault.adapter;
    const mkdir=async path=>{let current='';for(const part of path.split('/')){current=current?current+'/'+part:part;if(!await adapter.exists(current)){try{await adapter.mkdir(current);}catch(error){if(!await adapter.exists(current))throw error;}}}};
    const getFile=path=>{const file=vault.getAbstractFileByPath(path);if(!(file instanceof TFile))throw new Error(`Note is missing: ${path}`);return file;};
    const checkClean=(path,current)=>{for(const leaf of this.app.workspace.getLeavesOfType('markdown')){const view=leaf.view;if(view instanceof MarkdownView&&view.file?.path===path&&view.getMode()==='source'&&view.editor.getValue()!==current)throw new Error(`Unsaved editor changes in ${path}. Let Obsidian save, then try again.`);}};
    const io={checkClean:async(path,current)=>checkClean(path,current),read:async path=>vault.read(getFile(path)),exists:async path=>Boolean(vault.getAbstractFileByPath(path)),
      verifyTaskLines:(path,tasks)=>{
        const cache=this.app.metadataCache.getFileCache(getFile(path));
        const indexed=new Set((cache?.listItems||[]).filter(item=>item.task===' ').map(item=>item.position.start.line));
        if(tasks.some(task=>!indexed.has(task.lineNumber)))throw new Error('Obsidian could not confirm every checkbox in the source note. Let it finish indexing and check the comments before retrying.');
      },
      listMarkdown:async(folder,recursive=false)=>vault.getMarkdownFiles().map(file=>file.path).filter(path=>path.startsWith(folder+'/')&&(recursive||!path.slice(folder.length+1).includes('/'))),
      create:async(path,text)=>{const parent=path.slice(0,path.lastIndexOf('/'));let current='';for(const part of parent.split('/')){current=current?current+'/'+part:part;const existing=vault.getAbstractFileByPath(current);if(existing&&!(existing instanceof TFolder))throw new Error(`A file blocks the folder: ${current}`);if(!existing){try{await vault.createFolder(current);}catch(error){if(!(vault.getAbstractFileByPath(current) instanceof TFolder))throw error;}}}if(vault.getAbstractFileByPath(path))throw new Error('Note already exists; nothing was overwritten.');await vault.create(path,text);},
      cas:async(path,before,after)=>{await vault.process(getFile(path),current=>{if(current!==before)throw new Error(`Concurrent edit: ${path}. Nothing was overwritten.`);checkClean(path,current);return after;});},
      listRecords:async directory=>await adapter.exists(directory)?(await adapter.list(directory)).files.filter(path=>path.endsWith('.backup.json')):[],
      readRecord:async path=>adapter.read(path),recordExists:async path=>adapter.exists(path),writeRecord:async(path,text)=>{await mkdir(path.slice(0,path.lastIndexOf('/')));await adapter.write(path,text);},
      writeBackup:async(path,text)=>{await mkdir(path.slice(0,path.lastIndexOf('/')));if(await adapter.exists(path)){if(await adapter.read(path)!==text)throw new Error('Immutable operation backup differs. Stop and inspect it.');return;}await adapter.write(path,text);if(await adapter.read(path)!==text)throw new Error('Backup verification failed.');},
      resolveLink:(link,source)=>{const file=this.app.metadataCache.getFirstLinkpathDest(link,source);return file&&vault.getAbstractFileByPath(file.path) instanceof TFile?file.path:null;}
    };
    this.engine=new core.JournalEngine(io,{root:this.settings.root,historyRoots:this.settings.historyRoots,period:'weekly',weeklyOnly:true,weeklyTemplate:this.settings.weeklyTemplate,destinationHeading:this.settings.destinationHeading,offerRecent:this.settings.offerRecent,journalDir:normalizePath(`${vault.configDir}/plugins/${this.manifest.id}/operations`)});
  }
  installEditorPanel(){
    const plugin=this;
    class PanelWidget extends WidgetType {
      constructor(path){super();this.path=path;}
      eq(other){return other.path===this.path;}
      toDOM(view){
        const host=view.dom.ownerDocument.createElement('div');host.className='wj-editor-widget';
        plugin.editorMounts.set(view,{host,path:this.path,info:view.state.field(editorInfoField,false)});
        queueMicrotask(()=>{if(plugin.active)plugin.run(()=>plugin.refreshPanels());});return host;
      }
      destroy(host){for(const [view,mount] of plugin.editorMounts)if(mount.host===host)plugin.editorMounts.delete(view);}
      ignoreEvent(){return true;}
    }
    const build=state=>{
      const path=state.field(editorInfoField,false)?.file?.path;
      const root=plugin.engine.root;
      if(!path||plugin.engine.periodForPath(path)?.type!=='weekly')return {path,root,decorations:Decoration.none};
      const position=core.headerEndOffset(state.doc.toString());
      return {path,root,decorations:Decoration.set([Decoration.widget({widget:new PanelWidget(path),block:true,side:-1}).range(position)])};
    };
    this.editorPanelField=StateField.define({create:build,update:(value,tr)=>tr.docChanged||value.root!==plugin.engine.root||tr.state.field(editorInfoField,false)?.file?.path!==value.path?build(tr.state):value,provide:field=>EditorView.decorations.from(field,value=>value.decorations)});
    this.registerEditorExtension(this.editorPanelField);
  }
  async showFile(path){
    const file=this.app.vault.getAbstractFileByPath(path);if(!(file instanceof TFile))throw new Error('The note could not be opened.');
    const active=this.app.workspace.getActiveViewOfType?.(MarkdownView);if(active?.file?.path===path){await this.refreshPanels();return;}
    const existing=this.app.workspace.getLeavesOfType('markdown').find(leaf=>leaf.view instanceof MarkdownView&&leaf.view.file?.path===path);
    if(existing)await this.app.workspace.revealLeaf(existing);else await this.app.workspace.getLeaf(false).openFile(file);await this.refreshPanels();
  }
  async openWeek(){await this.preferences.flush();await this.showFile(await this.engine.openWeek());}
  removeState(container,state){state.panel.remove();this.panelStates.delete(container);}
  removePanels(){for(const [container,state] of this.panelStates)this.removeState(container,state);for(const container of this.titleContainers)container.classList.remove('wj-own-heading');this.titleContainers.clear();for(const observer of this.hostObservers.values())observer.disconnect();this.hostObservers.clear();}
  documentHost(view){
    if(view.getMode()==='preview')return view.contentEl.querySelector('.markdown-preview-sizer');
    return [...this.editorMounts.values()].find(mount=>mount.path===view.file?.path&&(mount.info===view||mount.info?.editor===view.editor))?.host||null;
  }
  placePanel(view,state){
    const host=this.documentHost(view);if(!host)return;
    if(view.getMode()!=='preview'){if(state.panel.parentElement!==host)host.append(state.panel);return;}
    let heading=view.contentEl.classList.contains('wj-own-heading')?host.querySelector('h1'):null;
    if(heading){while(heading.parentElement&&heading.parentElement!==host)heading=heading.parentElement;let after=heading.nextElementSibling;if(after&&/^\d{4}\s*·\s*Week\s+\d{1,2}$/.test(after.textContent.trim()))after=after.nextElementSibling;if(after===state.panel)return;if(state.panel.nextElementSibling!==after||state.panel.parentElement!==host)host.insertBefore(state.panel,after);}
    else if(host.children[0]!==state.panel)host.prepend(state.panel);
  }
  watchHost(view){
    if(typeof MutationObserver==='undefined'||this.hostObservers.has(view.contentEl))return;
    const observer=new MutationObserver(()=>{const state=this.panelStates.get(view.contentEl),host=this.documentHost(view);if(host&&(!state||state.path!==view.file?.path||state.panel.parentElement!==host))this.run(()=>this.refreshPanels());});
    observer.observe(view.contentEl,{childList:true,subtree:true});this.hostObservers.set(view.contentEl,observer);
  }
  async refreshPanels(){
    if(!this.active)return;if(this.transferBusy)return;
    this.refreshWanted=true;if(this.refreshWork)return this.refreshWork;
    this.refreshWork=(async()=>{while(this.refreshWanted&&this.active){this.refreshWanted=false;await this.refreshPanelsOnce();}})().finally(()=>{this.refreshWork=null;});return this.refreshWork;
  }
  async refreshPanelsOnce(){
    const views=this.app.workspace.getLeavesOfType('markdown').map(leaf=>leaf.view).filter(view=>view instanceof MarkdownView&&view.file&&this.engine.periodForPath(view.file.path)?.type==='weekly');
    const containers=new Set(views.map(view=>view.contentEl));
    for(const [container,state] of this.panelStates)if(!containers.has(container))this.removeState(container,state);
    for(const [container,observer] of this.hostObservers)if(!containers.has(container)){observer.disconnect();this.hostObservers.delete(container);}
    for(const container of this.titleContainers)if(!containers.has(container)){container.classList.remove('wj-own-heading');this.titleContainers.delete(container);}
    for(const view of views){const path=view.file.path,text=await this.engine.io.read(path);if(view.file?.path!==path)continue;view.contentEl.classList.toggle('wj-own-heading',core.hasLeadingH1(text));this.titleContainers.add(view.contentEl);this.watchHost(view);}
    if(!views.length)return;
    const pending=await this.engine.pending();
    for(const view of views){
      const path=view.file?.path, container=view.contentEl;
      if(!path||!this.documentHost(view))continue;
      const candidates=pending.length?[]:await this.engine.candidates(path);
      if(view.file?.path!==path){container.classList.remove('wj-own-heading');continue;}
      let state=this.panelStates.get(container);
      if(state&&state.path!==path){this.removeState(container,state);state=null;}
      if(!state){
        const panel=container.ownerDocument.createElement('div');
        panel.className='wj-setup';
        const action=panel.createEl('button',{text:'populate from previous week',cls:'wj-bring-all'});
        state={path,panel,action};
        this.panelStates.set(container,state);
      }
      state.panel.hidden=candidates.length===0;
      state.action.disabled=state.panel.hidden||Boolean(this.transferBusy);
      if(candidates.length){
        const period=this.engine.periodForPath(candidates[0].path);
        state.action.setAttribute('title','Bring in unchecked items from '+core.weeklyLabel(period));
      }
      state.action.onclick=()=>this.run(()=>this.bringAll(candidates,path));
      this.placePanel(view,state);
      for(const [editor,mount] of this.editorMounts){
        if(mount.host===state.panel.parentElement)editor.requestMeasure();
      }
    }
  }
  async bringAll(candidates,path){
    await this.preferences.flush();
    if(this.transferBusy)return;this.transferBusy=true;for(const state of this.panelStates.values())state.action.disabled=true;
    try{const record=await this.engine.bringAll(candidates,path);this.receipt(record);}finally{this.transferBusy=false;await this.refreshPanels();}
  }
  receipt(record){
    const container=this.panelStates.values().next().value?.panel;if(!container){new Notice('Brought in. Undo is available in recovery settings.');return;}
    const doc=container.ownerDocument,fragment=doc.createDocumentFragment(),label=doc.createElement('span');label.textContent='Items brought in. ';fragment.append(label);
    const button=doc.createElement('button');button.textContent='Undo';button.className='wj-notice-undo';fragment.append(button);const notice=new Notice(fragment,10000);
    button.addEventListener('click',()=>this.run(async()=>{button.disabled=true;try{await this.undoMove(record.id);notice.hide();}finally{button.disabled=false;}}));
  }
  async undoMove(id){await this.engine.undo(id);new Notice('Move undone.');await this.refreshPanels();}
};
