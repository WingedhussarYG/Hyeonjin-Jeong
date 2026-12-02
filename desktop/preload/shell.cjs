// Preload for the launcher shell (lucid://shell/).
const {contextBridge,ipcRenderer,webUtils}=require('electron');
const on=(channel,fn)=>{const l=(_e,d)=>fn(d);ipcRenderer.on(channel,l);return()=>ipcRenderer.removeListener(channel,l)};
const call=(c,d)=>ipcRenderer.invoke(c,d);
contextBridge.exposeInMainWorld('studio',{
 info:()=>call('studio:info'),programs:()=>call('studio:programs'),tabs:()=>call('studio:tabs'),
 open:(program,options={})=>call('studio:open',{program,...options}),activate:id=>call('studio:activate',{id}),closeTab:id=>call('studio:close-tab',{id}),
 layout:rect=>call('studio:layout',rect),openFiles:()=>call('studio:open-files'),openPaths:paths=>call('studio:open-paths',{paths}),
 onTabs:fn=>on('studio:tabs',fn),onToast:fn=>on('studio:toast',fn),onCommand:fn=>on('studio:command',fn),onNeedEngine:fn=>on('studio:need-engine',fn),
 library:{list:q=>call('library:list',q),import:()=>call('library:import'),importPaths:paths=>call('library:import-paths',{paths}),add:(name,bytes,meta={})=>call('library:add-bytes',{name,bytes,...meta}),update:(id,patch)=>call('library:update',{id,patch}),remove:ids=>call('library:remove',{ids}),folder:(action,data={})=>call('library:folder',{action,...data}),export:ids=>call('library:export',{ids}),reveal:id=>call('library:reveal',{id}),send:(ids,program)=>call('library:send',{ids,program}),copyImage:id=>call('library:copy-image',{id}),url:id=>'/__library/'+id,onChange:fn=>on('studio:library-changed',fn)},
 settings:{get:()=>call('settings:get'),set:patch=>call('settings:set',patch)},
 office:{engine:()=>call('office:engine'),install:mode=>call('office:install-engine',{mode}),auto:()=>call('office:auto-engine')},
 pathForFile:file=>webUtils.getPathForFile(file)
});

contextBridge.exposeInMainWorld('lucidLanguage',{
  get:()=>ipcRenderer.invoke('language:get'),
  set:value=>ipcRenderer.invoke('language:set',value),
  onChange:handler=>{const listener=(_event,id)=>handler(id);ipcRenderer.on('language:changed',listener);return ()=>ipcRenderer.removeListener('language:changed',listener);}
});
