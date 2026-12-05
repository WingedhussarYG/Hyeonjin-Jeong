// Preload for lucid://<program>/ editor pages: file, font, workspace and media bridges plus the Studio API.
const {contextBridge,ipcRenderer}=require('electron');
const on=(channel,fn)=>{const l=(_e,d)=>fn(d);ipcRenderer.on(channel,l);return()=>ipcRenderer.removeListener(channel,l)};
contextBridge.exposeInMainWorld('lucidDesktop',{version:'studio-1.2.0',saveFile:input=>ipcRenderer.invoke('save-file',input),fonts:input=>ipcRenderer.invoke('fonts',input),workspace:input=>ipcRenderer.invoke('workspace',input),exportStored:id=>ipcRenderer.invoke('export-stored',id)});
contextBridge.exposeInMainWorld('lucidCut',{invoke:input=>ipcRenderer.invoke('cut',input),onCommand:fn=>on('cut-command',fn),onProgress:fn=>on('cut-progress',fn)});
contextBridge.exposeInMainWorld('lucidStudio',{
 version:'1.2.0',
 programs:()=>ipcRenderer.invoke('studio:programs'),
 open:(program,options={})=>ipcRenderer.invoke('studio:open',{program,...options}),
 library:{list:q=>ipcRenderer.invoke('library:list',q),get:id=>ipcRenderer.invoke('library:get',{id}),read:id=>ipcRenderer.invoke('library:read',{id}),add:(name,bytes,meta={})=>ipcRenderer.invoke('library:add-bytes',{name,bytes,...meta}),import:()=>ipcRenderer.invoke('library:import'),update:(id,patch)=>ipcRenderer.invoke('library:update',{id,patch}),export:ids=>ipcRenderer.invoke('library:export',{ids}),send:(ids,program)=>ipcRenderer.invoke('library:send',{ids,program}),copyImage:id=>ipcRenderer.invoke('library:copy-image',{id}),url:id=>'/__library/'+id,onChange:fn=>on('studio:library-changed',fn)},
 settings:()=>ipcRenderer.invoke('settings:get'),
 onDeliver:fn=>on('studio:deliver',fn)
});

contextBridge.exposeInMainWorld('lucidLanguage',{
  get:()=>ipcRenderer.invoke('language:get'),
  set:value=>ipcRenderer.invoke('language:set',value),
  onChange:handler=>{const listener=(_event,id)=>handler(id);ipcRenderer.on('language:changed',listener);return ()=>ipcRenderer.removeListener('language:changed',listener);}
});
