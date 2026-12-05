// Lucid Studio — one portable launcher for the Studio editors (Pixel, Vector, Press, Cut, Stage, Board)
// and the Office programs (Writer, Calc, Impress).
// Programs open in their own windows (default) or as tabs inside the launcher window
// (Settings → General → 프로그램 열기 방식); the launcher stays the hub for Home, Library and Settings.
const {app,BrowserWindow,WebContentsView,protocol,session,ipcMain,dialog,Menu,shell,clipboard,nativeImage,screen}=require('electron');
const fs=require('node:fs/promises'),fss=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),{spawn}=require('node:child_process');

// ---- Portable data location (no installation, data travels with the launcher) ----------
function portableDataDir(){
 if(process.env.LUCID_STUDIO_DATA)return path.resolve(process.env.LUCID_STUDIO_DATA);
 const base=process.env.PORTABLE_EXECUTABLE_DIR||(process.env.APPIMAGE&&path.dirname(process.env.APPIMAGE))||(app.isPackaged&&process.platform!=='darwin'?path.dirname(process.execPath):null);
 if(!base)return null;
 const dir=path.join(base,'LucidStudio-Data');
 try{fss.mkdirSync(dir,{recursive:true});fss.accessSync(dir,fss.constants.W_OK);return dir}catch{return null}
}
app.setName('Lucid Studio');
const dataDir=portableDataDir();if(dataDir)app.setPath('userData',dataDir);
const selftest=process.env.LUCID_STUDIO_SELFTEST;
if(process.platform==='linux')app.commandLine.appendSwitch('enable-features','SharedArrayBuffer');
// Headless tests and GPU-less machines: software WebGL (SwiftShader) keeps Stage/Board/Pixel working.
if(selftest||process.env.LUCID_STUDIO_SOFTWARE_GL){app.commandLine.appendSwitch('use-angle','swiftshader');app.commandLine.appendSwitch('enable-unsafe-swiftshader');app.commandLine.appendSwitch('ignore-gpu-blocklist')}

const ROOT=__dirname;
const ICON=fss.existsSync(path.join(__dirname,'icon.png'))?path.join(__dirname,'icon.png'):undefined;
const localeHost=require('./host/language.cjs');
const {programs,byId,suiteHosts,programFor,publicPrograms}=require('./host/studio/programs.cjs');
const {WorkspaceStore}=require('./host/store.cjs');
const {FileSaves}=require('./host/desktop/file-save.cjs');
const {Library}=require('./host/studio/library.cjs');
const {Settings}=require('./host/studio/settings.cjs');
const {OfficeHost}=require('./host/studio/office.cjs');

protocol.registerSchemesAsPrivileged([{scheme:'lucid',privileges:{standard:true,secure:true,supportFetchAPI:true,corsEnabled:true,stream:true}},{scheme:'lucid-media',privileges:{standard:true,secure:true,supportFetchAPI:true,corsEnabled:true,stream:true}}]);
const mime={'.html':'text/html; charset=utf-8','.js':'application/javascript','.mjs':'application/javascript','.css':'text/css','.wasm':'application/wasm','.ttf':'font/ttf','.woff2':'font/woff2','.txt':'text/plain','.json':'application/json','.png':'image/png','.jpg':'image/jpeg','.svg':'image/svg+xml','.glb':'model/gltf-binary','.bcmap':'application/octet-stream','.mp4':'video/mp4','.wav':'audio/wav','.ogg':'audio/ogg','.ico':'image/x-icon'};
const csp="default-src 'self' data: blob:; script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' blob:; style-src 'self' 'unsafe-inline'; connect-src 'self' lucid-media: data: blob:; img-src 'self' data: blob: lucid-media:; media-src 'self' data: blob: lucid-media:; font-src 'self' data: blob:; worker-src 'self' blob:; object-src 'none'; base-uri 'none'";
// Apps that receive the Studio bridge (Library drawer, file delivery).
const BRIDGED=new Set(['pixel','vector','press','cut']);

let win,store,library,settings,office,cutMedia,fileSaves,saveSender=null;
const tabs=new Map();let activeTab=null,layout={x:232,y:44,width:1200,height:800},overlay=false;
// FFmpeg lives in resources/vendor/<platform>-<arch>/ (tools directly in it, or in its bin/ next to lib/).
const vendorDir=()=>{const plat=`${process.platform}-${process.arch}`,tool=process.platform==='win32'?'ffmpeg.exe':'ffmpeg';const candidates=[path.join(process.resourcesPath||ROOT,'vendor',plat),path.join(ROOT,'vendor',plat),path.join(ROOT,'vendor')].flatMap(d=>[path.join(d,'bin'),d]);return candidates.find(d=>fss.existsSync(path.join(d,tool)))||candidates[1]};

// ---- Program instances ---------------------------------------------------------------------
// Each open program is a WebContentsView. In window mode it fills its own BrowserWindow (t.host);
// in tab mode it is laid over the launcher's #content area. activeTab only names embedded tabs.
const openMode=()=>settings?.data.openMode==='tab'?'tab':'window';
function tabInfo(t){return {id:t.id,program:t.program,title:t.title,dirty:!!t.dirty,windowed:!!t.host}}
function broadcastTabs(){send(win?.webContents,'studio:tabs',{tabs:[...tabs.values()].map(tabInfo),active:activeTab,mode:openMode()})}
function send(wc,channel,data){if(wc&&!wc.isDestroyed())wc.send(channel,data)}
function everyContents(){return [win?.webContents,...[...tabs.values()].map(t=>t.view.webContents)].filter(c=>c&&!c.isDestroyed())}
function applyLayout(){for(const t of tabs.values()){if(t.host)continue;const visible=t.id===activeTab&&!overlay;t.view.setVisible(visible);if(visible)t.view.setBounds({x:Math.round(layout.x),y:Math.round(layout.y),width:Math.max(1,Math.round(layout.width)),height:Math.max(1,Math.round(layout.height))})}}
function showLauncher(){if(!win||win.isDestroyed())return;if(win.isMinimized())win.restore();win.show();win.focus();win.webContents.focus()}
function activate(id){
 if(id!==null&&!tabs.has(id))return;const t=tabs.get(id);
 if(t?.host){if(t.host.isMinimized())t.host.restore();t.host.show();t.host.focus();t.view.webContents.focus();return}
 activeTab=id;applyLayout();if(t){showLauncher();t.view.webContents.focus()}else showLauncher();broadcastTabs()
}
// The program the user is working in: the focused program window, else the active launcher tab.
function currentTab(){const fw=BrowserWindow.getFocusedWindow();if(fw&&fw!==win)for(const t of tabs.values())if(t.host===fw)return t;return tabs.get(activeTab)||null}
// Dialogs belong to the window of the program that asked for them.
function parentOf(wc){const t=wc&&tabFor(wc);return t?.host||win}
async function openProgram(program,{file,libraryIds,newTab}={}){
 const p=byId[program];if(!p)throw Error('Unknown program.');
 if(p.engine&&!(await office.engineStatus()).installed){
  // No engine yet: look for a Lucid Office ZIP/folder/app the user already has, else ask for one.
  const found=await office.autoInstall(engineSearchDirs()).catch(()=>null);
  if(found)send(win.webContents,'studio:toast',{message:`Office 엔진을 찾아 설치했습니다 (${path.basename(found.source)}).`});
  else{showLauncher();send(win.webContents,'studio:need-engine',{program});throw Error(p.name+' needs the Lucid Office engine.')}
 }
 let t=p.single&&!newTab?[...tabs.values()].find(x=>x.program===program):null;
 if(!t)t=createTab(p,file);
 else if(file)deliver(t,[file]);
 if(libraryIds?.length)await deliverLibrary(t,libraryIds);
 activate(t.id);remember(program);return tabInfo(t);
}
function createTab(p,file){
 const id=crypto.randomUUID(),isOffice=p.kind==='office';
 const view=new WebContentsView({webPreferences:{preload:path.join(ROOT,'preload',isOffice?'office.cjs':'suite.cjs'),partition:isOffice?'lucid-'+p.id+'-'+id:undefined,nodeIntegration:false,contextIsolation:true,sandbox:true,webSecurity:true,spellcheck:false}});
 view.setBackgroundColor(isOffice?'#eef0f3':'#26272b');
 const t={id,program:p.id,title:p.title,view,kind:p.kind,pending:file?[file]:[],ready:!isOffice,host:null};
 tabs.set(id,t);if(openMode()==='window')t.host=createHost(t,p);else win.contentView.addChildView(view);
 const wc=view.webContents;
 guardContents(wc,t);
 if(isOffice)secureOfficeSession(wc,t);
 wc.on('page-title-updated',(_e,title)=>{t.title=title.replace(/\s*(?:[—-]\s*Lucid Suite|·\s*Lucid Studio)$/,'')||p.title;if(t.host&&!t.host.isDestroyed())t.host.setTitle(t.title);broadcastTabs()});
 wc.on('render-process-gone',(_e,d)=>{const message=`${p.name} stopped (${d.reason}). Reopen it from the launcher; unsaved work may be recoverable from auto-save.`;if(t.host&&!t.host.isDestroyed())dialog.showMessageBox(t.host,{type:'error',title:p.title,message}).catch(()=>{});else send(win.webContents,'studio:toast',{message,error:true})});
 if(selftest)wc.on('console-message',(_e,level,message)=>{if(level>=2)console.log(`[${p.id}]`,message)});
 wc.loadURL(isOffice?office.origin+p.route:`lucid://${p.id}/`);
 if(!isOffice&&t.pending.length)wc.once('did-finish-load',()=>setTimeout(()=>deliver(t,t.pending.splice(0)),400));
 broadcastTabs();return t;
}
// A program window: plain BrowserWindow whose whole content area is the program view.
function createHost(t,p){
 const host=new BrowserWindow({...hostBounds(p.id),minWidth:820,minHeight:560,title:p.title,icon:ICON,backgroundColor:t.kind==='office'?'#eef0f3':'#26272b',show:!selftest||!!process.env.LUCID_STUDIO_SHOW,webPreferences:{sandbox:true,contextIsolation:true,nodeIntegration:false,spellcheck:false}});
 host.setMenuBarVisibility(process.platform==='darwin');
 host.contentView.addChildView(t.view);
 const fit=()=>{if(host.isDestroyed())return;const [width,height]=host.getContentSize();t.view.setBounds({x:0,y:0,width:Math.max(1,width),height:Math.max(1,height)})};fit();
 host.on('resize',fit);host.on('focus',()=>{const wc=t.view.webContents;if(wc&&!wc.isDestroyed())wc.focus()});
 let saveTimer;const remember=()=>{clearTimeout(saveTimer);saveTimer=setTimeout(()=>{if(host.isDestroyed())return;const b=host.getNormalBounds();settings.set({windowBounds:{...settings.data.windowBounds,[p.id]:{x:b.x,y:b.y,width:b.width,height:b.height,maximized:host.isMaximized()}}}).catch(()=>{})},600)};
 host.on('resized',remember);host.on('moved',remember);host.on('maximize',remember);host.on('unmaximize',remember);
 // Closing the window closes the program through the normal unload path (unsaved-changes prompt).
 host.on('close',e=>{if(!tabs.has(t.id))return;e.preventDefault();setImmediate(()=>closeTab(t.id))});
 // webContents is already gone (undefined) once the program closed normally.
 host.on('closed',()=>{const wc=t.view.webContents;if(wc&&!wc.isDestroyed())wc.close()});
 if(settings.data.windowBounds?.[p.id]?.maximized)host.maximize();
 return host;
}
// Last size/position of this program's window if it is still on a screen, else a cascade near the launcher.
function hostBounds(program){
 const s=settings.data.windowBounds?.[program];
 if(s&&[s.x,s.y,s.width,s.height].every(Number.isFinite)){const wa=screen.getDisplayMatching(s).workArea;if(s.x<wa.x+wa.width-80&&s.x+s.width>wa.x+80&&s.y>=wa.y-40&&s.y<wa.y+wa.height-80)return {x:s.x,y:s.y,width:Math.max(820,s.width),height:Math.max(560,s.height)}}
 const wa=screen.getDisplayMatching(win.getBounds()).workArea,n=[...tabs.values()].filter(x=>x.host).length%6;
 const width=Math.min(1480,wa.width-40),height=Math.min(940,wa.height-40);
 return {x:Math.min(wa.x+wa.width-width,wa.x+Math.round((wa.width-width)/2)-60+n*28),y:Math.min(wa.y+wa.height-height,Math.max(wa.y,wa.y+Math.round((wa.height-height)/2)-60+n*28)),width,height};
}
function closeTab(id,force=false){const t=tabs.get(id);if(!t)return;t.view.webContents.close({waitForBeforeUnload:!force})}
// Runs on the view's 'destroyed' event: only clean up here (calling close() again would hang).
function finishClose(t){if(!tabs.has(t.id))return;tabs.delete(t.id);if(t.host){const h=t.host;t.host=null;setImmediate(()=>{try{h.contentView.removeChildView(t.view)}catch{}if(!h.isDestroyed())h.destroy()})}else{try{win.contentView.removeChildView(t.view)}catch{}}if(activeTab===t.id){const rest=[...tabs.values()].filter(x=>!x.host).map(x=>x.id);activeTab=rest.length?rest[rest.length-1]:null}applyLayout();broadcastTabs()}
function guardContents(wc,t){
 const origin=()=>t.kind==='office'?office.origin:`lucid://${t.program}`;
 wc.on('will-navigate',(e,url)=>{if(!url.startsWith(origin())){e.preventDefault();if(/^(https?:|mailto:)/.test(url))shell.openExternal(url)}});
 wc.setWindowOpenHandler(({url})=>{try{const u=new URL(url);if(t.kind==='office'&&u.origin===office.origin){const key=u.pathname.match(/^\/(writer|calc|impress)\.html$/)?.[1];if(key){openProgram(key,{newTab:true}).catch(toastError);return {action:'deny'}}if(/\.html$/.test(u.pathname)){openHelp(url,t.host);return {action:'deny'}}}if(u.protocol==='lucid:'&&suiteHosts.includes(u.hostname)&&u.hostname!=='shell'){if(/\.html$/.test(u.pathname)&&u.pathname!=='/index.html')openHelp(url,t.host);else openProgram(u.hostname).catch(toastError);return {action:'deny'}}if(/^(https?:|mailto:)/.test(url))shell.openExternal(url)}catch{}return {action:'deny'}});
 wc.on('destroyed',()=>finishClose(t));
 wc.on('will-prevent-unload',e=>{dbg('prevent-unload '+t.program);const r=dialog.showMessageBoxSync(t.host||win,{type:'question',buttons:['Stay and save','Discard and close'],defaultId:0,cancelId:0,message:`${t.title} has unsaved changes.`});if(r===1)e.preventDefault()});
 wc.on('before-input-event',(e,input)=>{if(globalShortcut(input))e.preventDefault()});
 if(t.kind==='suite')wc.on('did-start-navigation',(_e,_u,_i,main)=>{if(main&&fileSaves)for(const job of fileSaves.jobs.values())if(job.owner.includes(':'+wc.id+':'))void fileSaves.abandon(job.owner)});
}
function openHelp(url,parent){const w=new BrowserWindow({width:1000,height:800,parent:parent||win,title:'Lucid Studio Help',webPreferences:{sandbox:true,contextIsolation:true,nodeIntegration:false,partition:url.startsWith('http')?'lucid-help':undefined}});w.setMenuBarVisibility(false);w.webContents.setWindowOpenHandler(()=>({action:'deny'}));w.loadURL(url)}
function secureOfficeSession(wc,t){const ses=wc.session;ses.setPermissionRequestHandler((c,p,cb)=>cb(c===wc&&['clipboard-read','clipboard-sanitized-write','local-fonts'].includes(p)));ses.webRequest.onBeforeRequest((d,cb)=>{const u=new URL(d.url);cb({cancel:['http:','https:'].includes(u.protocol)&&u.origin!==office.origin})})}
function tabFor(wc){for(const t of tabs.values())if(t.view.webContents===wc)return t;return null}
function remember(program){const list=[program,...(settings.data.recentApps||[]).filter(x=>x!==program)].slice(0,8);settings.set({recentApps:list}).catch(()=>{})}

// Global shortcuts: work from every program and window.
// "0" is the launcher; 1…9 and Ctrl+Tab walk the open programs whether they are windows or tabs.
function globalShortcut(input){
 if(input.type!=='keyDown')return false;const mod=process.platform==='darwin'?input.meta:input.control,k=input.key;
 if(k==='F1'&&!mod&&!input.shift){if(currentTab()?.host)showLauncher();send(win.webContents,'studio:command','shortcuts');return true}
 if(mod&&k==='Tab'){const ids=[null,...tabs.keys()],i=ids.indexOf(currentTab()?.id??null);activate(ids[(i+(input.shift?-1:1)+ids.length)%ids.length]);return true}
 if(mod&&input.alt&&/^[0-9]$/.test(k)){const ids=[null,...tabs.keys()],i=Number(k);if(i<ids.length)activate(ids[i]);return true}
 if(mod&&input.alt&&!input.shift&&(k==='l'||k==='L'||input.code==='KeyL')){activate(null);send(win.webContents,'studio:command','library');return true}
 if(mod&&input.shift&&input.code==='KeyW'){const t=currentTab();if(t){closeTab(t.id);return true}}
 return false;
}
// Errors show where the user is looking: a message box over a program window, else a launcher toast.
function toastError(e){const message=e?.message||String(e),fw=BrowserWindow.getFocusedWindow(),t=fw&&fw!==win&&[...tabs.values()].find(x=>x.host===fw);if(t){dialog.showMessageBox(fw,{type:'error',title:'Lucid Studio',message}).catch(()=>{});return}send(win?.webContents,'studio:toast',{message,error:true})}

// ---- Delivering files into programs ---------------------------------------------------------
async function deliverLibrary(t,ids){
 if(['board','stage'].includes(t.program)){await whenLoaded(t);send(t.view.webContents,'studio:deliver',{libraryIds:ids.map(String)});return}
 if(t.program==='cut'){const media=[];for(const id of ids)try{media.push(await cutMedia.import(library.file(id)))}catch(e){toastError(e)}await whenLoaded(t);send(t.view.webContents,'studio:deliver',{media});return}
 const files=[];for(const id of ids){const item=library.get(id);files.push({name:item.file,mime:item.mime,bytes:new Uint8Array(await library.read(id)),libraryId:id})}
 deliver(t,files);
}
function deliver(t,files){if(!files.length)return;if(t.kind==='office'){if(t.ready)for(const f of files)send(t.view.webContents,'lucid:open-file',{name:f.name,bytes:f.bytes});else t.pending.push(...files);return}whenLoaded(t).then(()=>send(t.view.webContents,'studio:deliver',{files}))}
function whenLoaded(t){const wc=t.view.webContents;return wc.isLoading()?new Promise(r=>wc.once('did-finish-load',()=>setTimeout(r,500))):Promise.resolve()}

// Folders searched for a Lucid Office ZIP / folder / app when the engine is missing (names only).
function engineSearchDirs(){
 const exe=app.getPath('exe'),dirs=[];
 if(process.platform==='darwin'){const bundle=path.resolve(exe,'..','..','..');dirs.push(path.dirname(bundle),'/Applications',path.join(app.getPath('home'),'Applications'))}
 const base=process.env.PORTABLE_EXECUTABLE_DIR||(process.env.APPIMAGE&&path.dirname(process.env.APPIMAGE))||path.dirname(exe);dirs.push(base,path.dirname(base));
 for(const k of ['downloads','desktop','documents'])try{dirs.push(app.getPath(k))}catch{}
 return [...new Set(dirs)];
}

// ---- Sender checks ------------------------------------------------------------------------------
function senderHost(event){try{const u=new URL(event.senderFrame.url);if(u.protocol==='lucid:'&&suiteHosts.includes(u.hostname))return u.hostname;if(office&&u.origin===office.origin)return 'office'}catch{}throw Error('Access denied.')}
function shellOnly(event){if(senderHost(event)!=='shell'||event.sender!==win.webContents)throw Error('Launcher only.')}
function workspaceProgram(event){const h=senderHost(event);if(!['pixel','vector','press'].includes(h))throw Error('Workspace access denied.');return h}

// ---- Startup ----------------------------------------------------------------------------------
async function start(){
 const data=app.getPath('userData');await fs.mkdir(data,{recursive:true});
 settings=await new Settings(data).init();
 library=await new Library(path.join(data,'library')).init();
 store=new WorkspaceStore(path.join(data,'workspaces'));
 office=new OfficeHost({root:path.join(ROOT,'office','www'),engineDirs:[path.join(data,'office-engine'),...(selftest&&process.env.LUCID_TEST_NO_BUNDLED_ENGINE?[]:[path.join(process.resourcesPath||ROOT,'office-engine'),path.join(ROOT,'office-engine')])],userData:data});
 await office.start();
 const vendor=vendorDir();
 fileSaves=new FileSaves({choose:async(name,ext)=>{const r=await dialog.showSaveDialog(parentOf(saveSender),{title:'Save exported file',defaultPath:name,filters:[{name:ext.toUpperCase(),extensions:[ext]}]});return r.canceled?null:r.filePath}});
 const origCommit=fileSaves.request.bind(fileSaves);
 // Optional: copy every finished export into the shared Library (Settings → Library).
 fileSaves.request=async(owner,x)=>{const job=x?.action==='commit'?fileSaves.jobs.get(x.id):null;const r=await origCommit(owner,x);if(job&&r?.saved&&settings.data.copyExportsToLibrary)library.addFile(job.destination,{source:{app:owner.split(':')[0]}}).catch(()=>{});return r};
 protocol.handle('lucid',handleLucid);
 const fonts=require('./host/desktop/fonts.cjs');fonts.installFontPermissions(session.defaultSession);await fonts.installFonts({ipcMain,dialog,app,getWindow:()=>{const fw=BrowserWindow.getFocusedWindow();return fw&&!fw.isDestroyed()?fw:win}});
 session.defaultSession.webRequest.onBeforeRequest((d,cb)=>cb({cancel:!['lucid:','lucid-media:','blob:','data:','devtools:','chrome-extension:'].some(p=>d.url.startsWith(p))}));
 const cutApi=await require('./host/desktop/cut-ipc.cjs').installCut({ipcMain,dialog,app,protocol,getWindow:()=>[...tabs.values()].find(t=>t.program==='cut')?.host||win,getContents:()=>[...tabs.values()].find(t=>t.program==='cut')?.view.webContents,binaries:vendor,studio:{library,extractFrames,sequenceStill}});
 cutMedia=cutApi;app.on('before-quit',()=>{for(const job of cutApi.jobs.values())job.abort()});
 library.onChange(()=>{for(const c of everyContents())send(c,'studio:library-changed',{})});
 installIpc();localeHost.installMenus(Menu,()=>settings.data.language);localeHost.dialogs(dialog,()=>settings.data.language);buildMenu();
 win=new BrowserWindow({width:1560,height:980,minWidth:960,minHeight:620,title:'Lucid Studio',icon:ICON,backgroundColor:'#16171b',show:!selftest||!!process.env.LUCID_STUDIO_SHOW,webPreferences:{preload:path.join(ROOT,'preload','shell.cjs'),nodeIntegration:false,contextIsolation:true,sandbox:true,spellcheck:false}});
 win.setMenuBarVisibility(process.platform==='darwin');
 guardContents(win.webContents,{program:'shell',kind:'suite',id:'shell'});
 win.on('resize',applyLayout);
 win.on('close',e=>{dbg('win close');const dirty=[...tabs.values()];if(!dirty.length)return;e.preventDefault();closeAllThenQuit()});
 await win.loadURL('lucid://shell/');
 const files=process.argv.slice(app.isPackaged?1:2).filter(a=>!a.startsWith('-')&&fss.existsSync(a));for(const f of files)openPath(f).catch(toastError);
 if(selftest)require(path.resolve(selftest))({app,win,tabs,openProgram,activate,library,office,settings,closeTab}).then(()=>{console.log('LUCID_STUDIO_SELFTEST_OK');try{fss.appendFileSync(process.env.LUCID_LOG||'/dev/null','EXITING\n')}catch{}shutdownForTest(0)},e=>{console.error('LUCID_STUDIO_SELFTEST_FAILED',e);try{fss.appendFileSync(process.env.LUCID_LOG||'/dev/null','FAILED '+(e?.stack||e)+'\n')}catch{}shutdownForTest(1)});
}
// Self-tests end through the same path as a user closing tabs, then exit with the result code.
async function shutdownForTest(code){for(const t of [...tabs.values()]){const gone=new Promise(r=>{t.view.webContents.once('destroyed',r);setTimeout(r,3000)});t.view.webContents.close();await gone}win?.destroy();setTimeout(()=>process.exit(code),300)}
let quitting=false;
const dbg=m=>{if(process.env.LUCID_LOG)try{fss.appendFileSync(process.env.LUCID_LOG,'[main] '+m+'\n')}catch{}};
// A stray main-process error must not freeze the app behind Electron's modal error box: log it and
// show a normal (non-blocking) error message instead.
process.on('uncaughtException',e=>{dbg('UNCAUGHT '+(e?.stack||e));console.error('[uncaught]',e);try{toastError(e)}catch{}});
async function closeAllThenQuit(){if(quitting)return;quitting=true;try{for(const t of [...tabs.values()]){dbg('activate '+t.program);activate(t.id);dbg('closing '+t.program);const gone=new Promise(r=>{t.view.webContents.once('destroyed',r);setTimeout(r,4000)});t.view.webContents.close({waitForBeforeUnload:true});dbg('close called');await gone;dbg('gone');if(tabs.has(t.id))return}win.destroy();app.quit()}finally{quitting=false}}
async function openPath(file){const st=await fs.stat(file);if(!st.isFile())return;const name=path.basename(file),kind=require('./host/studio/library.cjs').kindOf(name),program=programFor(name,kind);if(!program)throw Error('No program opens '+name);if(program==='cut'){const item=await library.addFile(file,{source:{app:'open'}});return openProgram('cut',{libraryIds:[item.id]})}if(st.size>512*1024*1024)throw Error('File too large to open directly; add it to the Library first.');return openProgram(program,{file:{name,mime:require('./host/studio/library.cjs').mimeOf(name),bytes:new Uint8Array(await fs.readFile(file))},newTab:byId[program].kind==='office'})}

async function handleLucid(request){
 try{
  const url=new URL(request.url);if(!suiteHosts.includes(url.hostname))return new Response('Not found',{status:404});
  if(url.pathname.startsWith('/__workspace/')){const id=url.pathname.slice('/__workspace/'.length);if(!/^[a-f0-9-]{36}$/.test(id))return new Response('Invalid file',{status:400});const f=await store.stream(url.hostname,id);return new Response(f.body,{headers:{'Content-Type':'application/octet-stream','Content-Length':String(f.size),'Cache-Control':'no-store'}})}
  if(url.pathname.startsWith('/__library/')){const id=url.pathname.split('/')[2];if(!/^[a-f0-9-]{36}$/.test(id))return new Response('Invalid item',{status:400});return library.response(id,request)}
  if(url.pathname.startsWith('/__studio/')){const name=url.pathname.slice('/__studio/'.length);if(!/^[a-z0-9-]+\.(js|css|woff2|json|svg)$/.test(name))return new Response('Not found',{status:404});return new Response(await fs.readFile(path.join(ROOT,'host','bridge',name)),{headers:{'Content-Type':mime[path.extname(name)],'Cache-Control':'no-store'}})}
  let requested=decodeURIComponent(url.pathname);if(requested==='/'||!requested)requested='/index.html';
  const root=path.join(ROOT,'apps',url.hostname),file=path.resolve(root,'.'+requested);if(!file.startsWith(root+path.sep))return new Response('Forbidden',{status:403});
  // Helpers shared by several editors (apps/common) answer at the app root.
  let body=await fs.readFile(file).catch(async err=>{if(err.code!=='ENOENT')throw err;const shared=path.join(ROOT,'apps','common'),alt=path.resolve(shared,'.'+requested);if(!alt.startsWith(shared+path.sep))throw err;return fs.readFile(alt)});
  if(BRIDGED.has(url.hostname)&&requested==='/index.html'){const html=body.toString('utf8');const tag='<link rel="stylesheet" href="/__studio/bridge.css"><script src="/__studio/bridge.js" defer></script>';body=Buffer.from(html.includes('</body>')?html.replace(/<\/body>(?![\s\S]*<\/body>)/,tag+'</body>'):html+tag)}
  return new Response(body,{headers:{'Content-Type':mime[path.extname(file)]||'application/octet-stream','Content-Security-Policy':csp}});
 }catch{return new Response('Local resource not found',{status:404})}
}

// ---- Media helpers used by Cut (frame extractor, stills) ---------------------------------------
function ff(args){const bin=path.join(vendorDir(),process.platform==='win32'?'ffmpeg.exe':'ffmpeg');return new Promise((ok,bad)=>{const p=spawn(bin,['-hide_banner','-loglevel','error','-nostdin','-y',...args],{windowsHide:true});let err='';p.stderr.on('data',d=>err+=d);p.on('error',bad);p.on('close',c=>c===0?ok():bad(Error(err.slice(-300)||'FFmpeg failed')))})}
async function extractFrames(media,x,notify){const file=media.paths.get(x.id);if(!file)throw Error('Media offline.');const count=Math.max(1,Math.min(240,Math.round(Number(x.count)||12))),spacing=Math.max(1/120,Number(x.spacing)||1),start=Math.max(0,Number(x.start)||0);const times=Array.isArray(x.times)?x.times.slice(0,240).map(Number).filter(t=>Number.isFinite(t)&&t>=0):Array.from({length:count},(_,i)=>start+i*spacing);const dir=await fs.mkdtemp(path.join(app.getPath('temp'),'lucid-frames-'));try{const ids=[];for(let i=0;i<times.length;i++){const t=times[i];if(x.duration&&t>x.duration)break;const out=path.join(dir,`frame-${String(i+1).padStart(3,'0')}.png`);await ff(['-ss',String(t),'-i',file,'-frames:v','1',out]).catch(()=>{});if(!fss.existsSync(out))break;const item=await library.addFile(out,{name:`${path.parse(file).name} ${formatTime(t)}.png`,source:{app:'cut',task:'frame-extract',from:path.basename(file),time:t},tags:['Frame']});ids.push(item.id);notify({status:'frames',done:ids.length,count:times.length})}return {ids}}finally{await fs.rm(dir,{recursive:true,force:true})}}
async function sequenceStill(media,x){const file=media.paths.get(x.id);if(!file)throw Error('Media offline.');const dir=await fs.mkdtemp(path.join(app.getPath('temp'),'lucid-still-'));try{const out=path.join(dir,'still.png');await ff(['-ss',String(Math.max(0,Number(x.time)||0)),'-i',file,'-frames:v','1',out]);return await library.addFile(out,{name:`${path.parse(file).name} ${formatTime(x.time||0)}.png`,source:{app:'cut',task:'still',from:path.basename(file),time:x.time},tags:['Frame']})}finally{await fs.rm(dir,{recursive:true,force:true})}}
function formatTime(t){t=Number(t)||0;return `${String(Math.floor(t/60)).padStart(2,'0')}-${(t%60).toFixed(2).padStart(5,'0')}`}

// ---- IPC ------------------------------------------------------------------------------------------
function installIpc(){
 localeHost.connect({ipcMain,settings,senderHost,buildMenu,webContents:require('electron').webContents});
 const h=(name,fn)=>ipcMain.handle(name,async(event,data)=>fn(event,data||{}));
 // Suite apps (unchanged contracts from Lucid Suite 0.3.11)
 h('save-file',(e,x)=>{const host=senderHost(e);if(host==='shell'||host==='office')throw Error('Denied');if(x?.action==='begin')saveSender=e.sender;return fileSaves.request(host+':'+e.sender.id+':'+e.senderFrame.url,x)});
 h('workspace',(e,x)=>store.request(workspaceProgram(e),x));
 h('export-stored',async(e,id)=>{const key=workspaceProgram(e),list=await store.request(key,{}),f=list.files.find(f=>f.id===id);if(!f)throw Error('File missing.');const r=await dialog.showSaveDialog(parentOf(e.sender),{defaultPath:f.name});if(r.canceled)return false;await store.export(key,id,r.filePath);return true});
 // Shell
 h('studio:programs',()=>publicPrograms());
 h('studio:open',(e,x)=>{senderHost(e);return openProgram(String(x.program),{libraryIds:x.libraryIds,newTab:!!x.newTab})});
 h('studio:open-paths',async(e,x)=>{shellOnly(e);for(const f of [].concat(x.paths||[]))await openPath(String(f)).catch(toastError);return true});
 h('studio:activate',(e,x)=>{shellOnly(e);activate(x.id??null);return true});
 h('studio:close-tab',(e,x)=>{shellOnly(e);const t=tabs.get(String(x.id));if(t?.host)activate(t.id);closeTab(String(x.id));return true});
 h('studio:layout',(e,x)=>{shellOnly(e);layout={x:+x.x||0,y:+x.y||0,width:+x.width||1,height:+x.height||1};overlay=!!x.overlay;applyLayout();return true});
 h('studio:tabs',()=>({tabs:[...tabs.values()].map(tabInfo),active:activeTab}));
 h('studio:info',()=>({version:app.getVersion(),electron:process.versions.electron,platform:process.platform,arch:process.arch,data:app.getPath('userData'),portable:!!dataDir,ffmpeg:fss.existsSync(path.join(vendorDir(),process.platform==='win32'?'ffmpeg.exe':'ffmpeg'))}));
 h('studio:open-files',async e=>{shellOnly(e);const r=await dialog.showOpenDialog(win,{properties:['openFile','multiSelections']});if(r.canceled)return [];for(const f of r.filePaths)await openPath(f).catch(toastError);return r.filePaths.length});
 // Library (any Studio program)
 h('library:list',(e,x)=>{senderHost(e);return library.list(x)});
 h('library:get',(e,x)=>{senderHost(e);return library.get(x.id)});
 h('library:read',async(e,x)=>{senderHost(e);return new Uint8Array(await library.read(x.id))});
 h('library:add-bytes',async(e,x)=>{const app_=senderHost(e);const bytes=x.bytes instanceof Uint8Array?x.bytes:new Uint8Array(x.bytes||[]);return library.addBytes(String(x.name||'Untitled'),bytes,{source:{app:app_==='shell'?'import':app_,...(x.source||{})},tags:x.tags,width:x.width,height:x.height,duration:x.duration})});
 h('library:import',async e=>{senderHost(e);const r=await dialog.showOpenDialog(parentOf(e.sender),{title:'Add to Library',properties:['openFile','multiSelections']});if(r.canceled)return [];const out=[];for(const f of r.filePaths)try{out.push(await library.addFile(f))}catch(err){toastError(err)}return out});
 h('library:import-paths',async(e,x)=>{shellOnly(e);const out=[];for(const f of [].concat(x.paths||[]))try{out.push(await library.addFile(String(f)))}catch(err){toastError(err)}return out});
 h('library:update',(e,x)=>{senderHost(e);return library.update(String(x.id),x.patch)});
 h('library:remove',async(e,x)=>{shellOnly(e);const r=await dialog.showMessageBox(win,{type:'warning',buttons:['Cancel','Delete'],defaultId:0,cancelId:0,message:`Delete ${[].concat(x.ids).length} item(s) from the Library?`,detail:'Files are removed from the Lucid Studio data folder. Copies you exported elsewhere are not affected.'});if(r.response!==1)return false;return library.remove([].concat(x.ids).map(String))});
 h('library:folder',(e,x)=>{shellOnly(e);return library.folder(x.action,x)});
 h('library:export',async(e,x)=>{senderHost(e);const ids=[].concat(x.ids).map(String),parent=parentOf(e.sender);if(ids.length===1){const item=library.get(ids[0]);const r=await dialog.showSaveDialog(parent,{defaultPath:item.file});if(r.canceled)return false;await fs.copyFile(library.file(item.id),r.filePath);return true}const r=await dialog.showOpenDialog(parent,{title:'Export to folder',properties:['openDirectory','createDirectory']});if(r.canceled)return false;for(const id of ids){const item=library.get(id);let dest=path.join(r.filePaths[0],item.file),n=1;while(fss.existsSync(dest))dest=path.join(r.filePaths[0],`${path.parse(item.file).name} (${n++})${path.extname(item.file)}`);await fs.copyFile(library.file(id),dest)}return true});
 h('library:reveal',(e,x)=>{shellOnly(e);shell.showItemInFolder(library.file(String(x.id)));return true});
 h('library:copy-image',async(e,x)=>{senderHost(e);const img=nativeImage.createFromPath(library.file(String(x.id)));if(img.isEmpty())throw Error('Not a copyable image.');clipboard.writeImage(img);return true});
 h('library:send',async(e,x)=>{senderHost(e);const ids=[].concat(x.ids).map(String);const program=x.program||programFor(library.get(ids[0]).file,library.get(ids[0]).kind);if(!program)throw Error('No program opens this item.');if(byId[program]?.kind==='office'){for(const id of ids){const item=library.get(id);await openProgram(program,{file:{name:item.file,bytes:new Uint8Array(await library.read(id))},newTab:true})}return true}await openProgram(program,{libraryIds:ids});return true});
 // Settings
 h('settings:get',e=>{senderHost(e);return settings.snapshot()});
 h('settings:set',async(e,x)=>{shellOnly(e);const r=await settings.set(x);broadcastTabs();return r});
 h('office:engine',async e=>{shellOnly(e);return office.engineStatus()});
 h('office:install-engine',async(e,x)=>{shellOnly(e);const folder=x.mode==='folder';const r=await dialog.showOpenDialog(win,folder?{title:'Lucid Office 폴더 선택 (압축을 푼 폴더 또는 Lucid Office.app)',properties:['openDirectory']}:{title:'Lucid Office 0.5.1 ZIP 또는 soffice.wasm · soffice.data 선택',properties:['openFile','multiSelections'],filters:[{name:'Lucid Office ZIP · 엔진 파일',extensions:['zip','wasm','data','part00','part01','part02','part03','part04']},{name:'모든 파일',extensions:['*']}]});if(r.canceled)return null;return office.installEngine(r.filePaths)});
 h('office:auto-engine',async e=>{shellOnly(e);return office.autoInstall(engineSearchDirs())});
 // Lucid Office (contracts of Lucid Office 0.5.1)
 const officeTab=e=>{if(senderHost(e)!=='office')throw Error('Invalid sender');const t=tabFor(e.sender);if(!t||e.senderFrame!==e.sender.mainFrame)throw Error('Invalid sender');return t};
 h('lucid:open-program',(e,d)=>{officeTab(e);const key=String(d.program);if(!['writer','calc','impress'].includes(key))throw Error('Invalid program');let file;if(d.file){const name=path.basename(String(d.file.name));const bytes=new Uint8Array(d.file.bytes);if(bytes.byteLength>256*1024*1024||!byId[key].accept.test(name))throw Error('Invalid file');file={name,bytes}}return openProgram(key,{file,newTab:true}).then(()=>({opened:true}))});
 h('lucid:save',async(e,d)=>{officeTab(e);const r=await office.save(parentOf(e.sender),dialog,d);if(!r.cancelled&&settings.data.copyExportsToLibrary&&r.path)library.addFile(r.path,{source:{app:'office'}}).catch(()=>{});return {cancelled:r.cancelled,name:r.name}});
 h('lucid:recovery-read',e=>{const t=officeTab(e);if(t.program!=='writer')throw Error('Writer only');return office.recoveryRead()});
 ipcMain.handle('lucid:recovery-write',(e,d)=>{const t=officeTab(e);if(t.program!=='writer')throw Error('Writer only');return office.recoveryWrite(d===undefined?null:d)});
 ipcMain.on('lucid:ready',e=>{try{const t=officeTab(e);t.ready=true;for(const f of t.pending.splice(0))send(t.view.webContents,'lucid:open-file',{name:f.name,bytes:f.bytes})}catch{}});
}
function buildMenu(){
 const contents=()=>currentTab()?.view.webContents||win?.webContents;
 const edit=(label,role,acc)=>({label,accelerator:acc,click:()=>{const c=contents();if(!c)return;if(currentTab()?.program==='cut')c.send('cut-command',role==='selectAll'?'select-all':role);else c[role]()}});
 const menu=[{label:'Lucid Studio',submenu:[{label:'Home',accelerator:'CmdOrCtrl+Alt+0',click:()=>activate(null)},{label:'Library',accelerator:'CmdOrCtrl+Alt+L',click:()=>{activate(null);send(win.webContents,'studio:command','library')}},{type:'separator'},...programs.map(p=>({label:p.title,click:()=>openProgram(p.id).catch(toastError)})),{type:'separator'},{label:'Settings…',click:()=>{showLauncher();send(win.webContents,'studio:command','settings')}},{label:'Keyboard Shortcuts',accelerator:'F1',click:()=>{showLauncher();send(win.webContents,'studio:command','shortcuts')}},{type:'separator'},{role:'quit'}]},
  {label:'Edit',submenu:[edit('Undo','undo','CmdOrCtrl+Z'),edit('Redo','redo','CmdOrCtrl+Shift+Z'),{type:'separator'},edit('Cut','cut','CmdOrCtrl+X'),edit('Copy','copy','CmdOrCtrl+C'),edit('Paste','paste','CmdOrCtrl+V'),edit('Select All','selectAll','CmdOrCtrl+A'),{type:'separator'},{label:'Fonts on This Computer',click:()=>contents()?.executeJavaScript("window.dispatchEvent(new Event('lucid-open-fonts'))")}]},
  {label:'Window',submenu:[{role:'minimize'},{role:'togglefullscreen'},{label:'Close Program',accelerator:'CmdOrCtrl+Shift+W',click:()=>{const t=currentTab();if(t)closeTab(t.id)}},{label:'Toggle Developer Tools',accelerator:'CmdOrCtrl+Alt+Shift+I',click:()=>contents()?.toggleDevTools()}]}];
 Menu.setApplicationMenu(Menu.buildFromTemplate(menu));
}

if(!selftest&&!app.requestSingleInstanceLock())app.quit();
else{
 app.on('second-instance',(_e,args)=>{if(win){if(win.isMinimized())win.restore();win.focus()}for(const a of args.slice(1))if(!a.startsWith('-')&&fss.existsSync(a))openPath(a).catch(toastError)});
 app.on('open-file',(e,file)=>{e.preventDefault();if(win)openPath(file).catch(toastError)});
 // Quit (menu, Cmd+Q) with programs open: close them one by one first, so each can ask about unsaved work.
 app.on('before-quit',e=>{if(tabs.size&&win&&!win.isDestroyed()){e.preventDefault();closeAllThenQuit()}});
 app.whenReady().then(start).catch(e=>{console.error(e);dialog.showErrorBox('Lucid Studio could not start',String(e?.stack||e));app.exit(1)});
 app.on('window-all-closed',()=>{office?.close();app.quit()});
}
