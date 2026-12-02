const fs=require('node:fs');
const path=require('node:path');
const supported=new Set(['ko','en-GB','de','fr','es','ja','zh-CN']);
const cached=new Map();
let directory=path.join(__dirname,'bridge');
function useDirectory(value){directory=value;cached.clear();}
function dictionary(id){
  if(!supported.has(id)) id='ko';
  if(!cached.has(id))cached.set(id,JSON.parse(fs.readFileSync(path.join(directory,'strings-'+id.toLowerCase()+'.json'),'utf8')));
  return cached.get(id);
}
function text(value,id){
  if(typeof value!=='string')return value;
  const d=dictionary(id);
  if(Object.hasOwn(d,value))return d[value];
  for(const [key,translation] of Object.entries(d)){
    if(!key.includes('⟦v⟧')||key.replaceAll('⟦v⟧','').length<5)continue;
    const pattern=key.split('⟦v⟧').map(s=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')).join('(.{0,512}?)');
    const m=new RegExp('^'+pattern+'$','u').exec(value);
    if(m){let index=1;return translation.replace(/⟦v⟧/g,()=>m[index++]??'');}
  }
  return value;
}
function menu(items,id){
  const roles={quit:'Quit',minimize:'Minimise',togglefullscreen:'Toggle full screen',undo:'Undo',redo:'Redo',copy:'Copy',paste:'Paste',cut:'Cut',selectAll:'Select all',close:'Close'};
  return items.map(item=>({...item,...(item.label||roles[item.role]?{label:text(item.label||roles[item.role],id)}:{}),...(item.submenu?{submenu:menu(item.submenu,id)}:{})}));
}
function connect({ipcMain,settings,senderHost,buildMenu,webContents}){
  ipcMain.handle('language:get',e=>{senderHost(e);return settings.data.language;});
  let pending=Promise.resolve();
  ipcMain.handle('language:set',(e,id)=>{
    senderHost(e);if(!supported.has(id))throw Error('Unsupported locale');
    const apply=async()=>{await settings.set({language:id});buildMenu();for(const wc of webContents.getAllWebContents())if(!wc.isDestroyed())wc.send('language:changed',id);return id;};
    pending=pending.then(apply,apply);return pending;
  });
}
function dialogs(dialog,getLocale){
  if(typeof dialog.showErrorBox==='function'){
    const show=dialog.showErrorBox.bind(dialog);
    dialog.showErrorBox=(title,content)=>show(text(title,getLocale()),text(content,getLocale()));
  }
  for(const name of ['showMessageBox','showMessageBoxSync','showOpenDialog','showSaveDialog']){
    const original=dialog[name].bind(dialog);
    dialog[name]=(...args)=>{
      const i=args.length-1,o=args[i];if(o && typeof o==='object'){
        const id=getLocale(),opts={...o};
        for(const key of ['title','message','detail','buttonLabel'])if(typeof o[key]==='string')opts[key]=text(o[key],id);
        if(o.buttons)opts.buttons=o.buttons.map(b=>text(b,id));
        if(o.filters)opts.filters=o.filters.map(f=>({...f,name:text(f.name,id)}));
        args[i]=opts;
      }
      return original(...args);
    };
  }
}
module.exports={menu,connect,dialogs,useDirectory};

function installMenus(Menu,getLocale){
  const build=Menu.buildFromTemplate.bind(Menu);
  Menu.buildFromTemplate=template=>build(menu(template,getLocale()));
}
module.exports.installMenus=installMenus;
