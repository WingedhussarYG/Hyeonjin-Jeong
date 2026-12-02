// Preload for the Office pages (Writer, Calc, Impress): file bridges plus Library access.
const {contextBridge,ipcRenderer}=require('electron');
contextBridge.exposeInMainWorld('lucidDesktop',{
 openProgram:data=>ipcRenderer.invoke('lucid:open-program',data),
 saveFile:data=>ipcRenderer.invoke('lucid:save',data),
 readRecovery:()=>ipcRenderer.invoke('lucid:recovery-read'),
 writeRecovery:data=>ipcRenderer.invoke('lucid:recovery-write',data),
 onOpenFile:handler=>{ipcRenderer.on('lucid:open-file',(_e,data)=>handler(data));ipcRenderer.send('lucid:ready')}
});
contextBridge.exposeInMainWorld('lucidStudio',{version:'1.2.0',library:{list:q=>ipcRenderer.invoke('library:list',q),read:id=>ipcRenderer.invoke('library:read',{id}),add:(name,bytes,meta={})=>ipcRenderer.invoke('library:add-bytes',{name,bytes,...meta})},open:(program,options={})=>ipcRenderer.invoke('studio:open',{program,...options})});

contextBridge.exposeInMainWorld('lucidLanguage',{
  get:()=>ipcRenderer.invoke('language:get'),
  set:value=>ipcRenderer.invoke('language:set',value),
  onChange:handler=>{const listener=(_event,id)=>handler(id);ipcRenderer.on('language:changed',listener);return ()=>ipcRenderer.removeListener('language:changed',listener);}
});
