const methods={undo:'undo',redo:'redo',cut:'cut',copy:'copy',paste:'paste','select-all':'selectAll'};
function nativeEdit(webContents,command){
 if(!Object.hasOwn(methods,command))throw Error('Unknown editing command.');
 webContents[methods[command]]();
 return true;
}
function editMenu(getWindow){
 return [['Undo','undo','CmdOrCtrl+Z'],['Redo','redo','CmdOrCtrl+Shift+Z'],null,['Cut','cut','CmdOrCtrl+X'],['Copy','copy','CmdOrCtrl+C'],['Paste','paste','CmdOrCtrl+V'],['Select All','select-all','CmdOrCtrl+A']].map(row=>row?{
  label:row[0],accelerator:row[2],click:()=>{
   const w=getWindow();if(!w||w.isDestroyed())return;
   if(w.webContents.getURL().startsWith('lucid://cut/'))w.webContents.send('cut-command',row[1]);
   else nativeEdit(w.webContents,row[1]);
  }
 }:{type:'separator'});
}
module.exports={editMenu,nativeEdit};
