const fs=require('node:fs/promises'),path=require('node:path');
const {MediaService}=require('./media.cjs');
const {pathToFileURL}=require('node:url');
async function installCut({ipcMain,dialog,app,protocol,getWindow,getContents,binaries,studio}){
 const root=path.join(app.getPath('userData'),'cut');await fs.mkdir(root,{recursive:true});const media=new MediaService({cache:path.join(root,'cache'),binaries:binaries||path.join(__dirname,'../vendor')});let engine;
 try{engine=await media.init();}catch(e){engine={available:false,error:e.message};}
 protocol.handle('lucid-media',request=>media.response(request).catch(()=>new Response('Media unavailable',{status:404})));
 let current=null;const recentFile=path.join(root,'recent.json'),autosave=path.join(root,'recovery.lcut');
 const notify=data=>{const c=getContents?getContents():getWindow()?.webContents;if(c&&!c.isDestroyed())c.send('cut-progress',data)};
 const readRecent=async()=>JSON.parse(await fs.readFile(recentFile,'utf8').catch(()=>'[]'));
 const addRecent=async file=>{const list=await readRecent();await fs.writeFile(recentFile,JSON.stringify([file,...list.filter(x=>x!==file)].slice(0,12)))};
 const model=await import('../../apps/cut/model.mjs');
 async function readTextFile(file){const st=await fs.stat(file);if(!st.isFile())throw Error('Choose a regular project file.');return fs.readFile(file,'utf8');}
 async function writeProject(p,file){model.validate(p);const copy=structuredClone(p);for(const m of copy.media){m.relativePath=path.relative(path.dirname(file),m.path);delete m.url;delete m.proxy;delete m.thumb;delete m.wave;}const temp=file+'.lucid-tmp';await fs.writeFile(temp,JSON.stringify(copy));await fs.rename(temp,file);return file;}
 async function load(file){if(path.extname(file).toLowerCase()==='.prproj')throw Error('Native Premiere .prproj is not supported. Export Final Cut Pro XML from Premiere, then import the XML here.');const text=await readTextFile(file);if(path.extname(file).toLowerCase()==='.xml')return {xml:text,path:file};const project=model.validate(JSON.parse(text));const missing=await media.hydrate(project,file);current=file;await addRecent(file);return {project,path:file,missing};}
 ipcMain.handle('cut',async(event,input)=>{if(new URL(event.senderFrame.url).hostname!=='cut'||!event.senderFrame.url.startsWith('lucid://'))throw Error('Cut access denied.');const x=input||{},w=getWindow();
  switch(x.action){
  case 'text-edit':return require('./edit-menu.cjs').nativeEdit(event.sender,x.command);
  case 'info':return {version:app.getVersion(),engine,platform:process.platform,recent:await readRecent(),recovery:!!(await fs.stat(autosave).catch(()=>null))};
  case 'import':{const choice=await dialog.showOpenDialog(w,{title:'Import Media',properties:['openFile','multiSelections'],filters:[{name:'Media',extensions:['mp4','mov','m4v','mkv','avi','webm','mxf','mts','m2ts','wav','mp3','m4a','aac','flac','aif','aiff','ogg','png','jpg','jpeg','webp','bmp','tif','tiff']},{name:'All Files',extensions:['*']}]});if(choice.canceled)return [];const result=[];for(const file of choice.filePaths)try{result.push(await media.import(file))}catch(e){result.push({error:e.message,name:path.basename(file)})}return result;}
  case 'import-references':{if(!Array.isArray(x.paths))throw Error('Invalid media references.');const result=[];for(const file of x.paths)try{result.push(await media.import(file))}catch(e){result.push({path:file,error:e.message})}return result;}
  case 'demo':{const files=['Coast-Study.mp4','Colour-Study.mp4','Ambient.wav'];return Promise.all(files.map(f=>media.import(path.join(__dirname,'../../apps/cut/demo',f))));}
  case 'thumbnail':return media.thumbnail(x.id);
  case 'duplicate-media':{const file=media.paths.get(x.id);if(!file)throw Error('Media offline.');const id=await media.grant(file);return {id,url:'lucid-media://local/'+id};}
  case 'waveform':return media.waveform(x.id);
  case 'proxy':return media.proxy(x.id,seconds=>notify({status:'proxy',id:x.id,seconds}));
  case 'relink':{const choice=await dialog.showOpenDialog(w,{title:'Link Media',properties:['openFile']});if(choice.canceled)return null;const m=await media.import(choice.filePaths[0]);media.paths.set(x.id,m.path);media.paths.delete(m.id);return {...m,id:x.id,url:'lucid-media://local/'+x.id};}
  case 'open':{let file=x.recent;if(file){if(!(await readRecent()).includes(file))throw Error('Recent project missing.');}else{const choice=await dialog.showOpenDialog(w,{title:'Open Project / Import XML',properties:['openFile'],filters:[{name:'Projects',extensions:['lcut','xml','prproj']}]});if(choice.canceled)return null;file=choice.filePaths[0];}return load(file);}
  case 'save':{let file=current;if(x.as||!file){const choice=await dialog.showSaveDialog(w,{title:'Save Lucid Cut Project',defaultPath:current||String(x.project.name).replace(/[\\/:*?"<>|]/g,'_')+'.lcut',filters:[{name:'Lucid Cut Project',extensions:['lcut']}]});if(choice.canceled)return null;file=choice.filePath;}await writeProject(x.project,file);current=file;await addRecent(file);return file;}
  case 'new':current=null;return true;
  case 'autosave':{model.validate(x.project);const copy=structuredClone(x.project);for(const m of copy.media){delete m.url;delete m.thumb;delete m.wave;delete m.proxy;delete m.relativePath;}const tmp=autosave+'.tmp';await fs.writeFile(tmp,JSON.stringify(copy));await fs.rename(tmp,autosave);return true;}
  case 'recover':{const project=model.validate(JSON.parse(await readTextFile(autosave)));await media.hydrate(project,autosave);current=null;return {project,path:null};}
  case 'text-open':{const choice=await dialog.showOpenDialog(w,{title:'Import Captions',properties:['openFile'],filters:[{name:'Captions (SRT, WebVTT)',extensions:['srt','vtt']}]});return choice.canceled?null:readTextFile(choice.filePaths[0]);}
  case 'text-save':{if(!['srt','vtt','csv','xml','edl'].includes(x.extension)||typeof x.text!=='string')throw Error('Invalid text export.');const choice=await dialog.showSaveDialog(w,{defaultPath:String(x.name||'Sequence').replace(/[\\/:*?"<>|]/g,'_')+'.'+x.extension,filters:[{name:x.extension.toUpperCase(),extensions:[x.extension]}]});if(choice.canceled)return null;await fs.writeFile(choice.filePath,x.text);return choice.filePath;}
  case 'export':{model.validate(x.project);const ext={h264:'mp4',mpeg4:'mp4',prores:'mov',wav:'wav',webm:'webm'}[x.options.format];if(!ext)throw Error('Invalid format.');const choice=await dialog.showSaveDialog(w,{title:'Export Media',defaultPath:model.active(x.project).name+'.'+ext,filters:[{name:ext.toUpperCase(),extensions:[ext]}]});if(choice.canceled)return null;if(x.project.media.some(m=>path.resolve(m.path)===path.resolve(choice.filePath)))throw Error('Export cannot overwrite source media. Choose another filename.');return media.export(x.project,x.options,choice.filePath,notify);}
  case 'cancel':media.cancel(x.task);return true;
  case 'preview':{model.validate(x.project);const dest=path.join(media.cache,'sequence-preview-'+Date.now()+'.mp4');await media.export(x.project,{...x.options,format:'h264',range:'entire'},dest,notify);const id=await media.grant(dest);return 'lucid-media://local/'+id;}
  case 'cache-clear':await media.clearCache();return true;
  // One sequence frame through the export engine: returned as PNG data, saved as a file or added to the Library.
  case 'render-frame':case 'export-frame':{model.validate(x.project);let file=null;if(x.action==='export-frame'&&!x.library){const choice=await dialog.showSaveDialog(w,{title:'Export Frame',defaultPath:model.active(x.project).name+' '+Math.round(Number(x.options?.frame)||0)+'.png',filters:[{name:'PNG',extensions:['png']}]});if(choice.canceled)return null;file=choice.filePath;}const dest=path.join(media.cache,'frame-'+Date.now()+'-'+Math.random().toString(36).slice(2)+'.png');try{await media.export(x.project,{...x.options,format:'png'},dest,()=>{});if(x.action==='render-frame')return 'data:image/png;base64,'+(await fs.readFile(dest)).toString('base64');if(x.library){if(!studio)throw Error('Library unavailable.');return studio.library.addFile(dest,{name:model.active(x.project).name+' frame '+Math.round(Number(x.options?.frame)||0)+'.png',source:{app:'cut',task:'sequence-frame'},tags:['Frame']});}await fs.copyFile(dest,file);return file;}finally{await fs.rm(dest,{force:true});}}
  case 'frames-preview':return media.framePreview(x.id,x.times);
  // Lucid Studio: shared Library and frame extraction (ArtCraft Video Frame Extractor).
  case 'library-import':{if(!studio)throw Error('Library unavailable.');const result=[];for(const id of [].concat(x.ids||[]))try{result.push(await media.import(studio.library.file(String(id))))}catch(e){result.push({error:e.message,name:String(id)})}return result;}
  case 'library-add':{if(!studio)throw Error('Library unavailable.');const file=media.paths.get(x.id);if(!file)throw Error('Media offline.');const item=await studio.library.addFile(file,{source:{app:'cut'}});return item;}
  case 'extract-frames':{if(!studio)throw Error('Library unavailable.');return studio.extractFrames(media,x,notify);}
  case 'still':{if(!studio)throw Error('Library unavailable.');return studio.sequenceStill(media,x);}
  case 'collect':{model.validate(x.project);const choice=await dialog.showOpenDialog(w,{title:'Collect Project and Media — choose a destination folder',properties:['openDirectory','createDirectory']});if(choice.canceled)return null;const dest=path.join(choice.filePaths[0],'Lucid-Cut-'+Date.now());await fs.mkdir(path.join(dest,'Media'),{recursive:true});const copy=structuredClone(x.project);for(let i=0;i<copy.media.length;i++){const m=copy.media[i],source=media.paths.get(m.id);if(!source)throw Error('Relink offline media before collecting: '+m.name);const target=path.join(dest,'Media',i+'-'+path.basename(source));await fs.copyFile(source,target);m.path=target;}const file=path.join(dest,'Project.lcut');await writeProject(copy,file);return file;}
  default:throw Error('Unknown Cut command.');
  }
 });
 return media;
}
module.exports={installCut};
