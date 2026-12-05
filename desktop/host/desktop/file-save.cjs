const fs=require('node:fs/promises'),path=require('node:path'),{randomUUID}=require('node:crypto');
// Tokens bind a selected destination to one renderer. Failed or abandoned writes
// only remove our temporary file; an existing destination remains intact.
class FileSaves {
 constructor({choose}){this.choose=choose;this.jobs=new Map();}
 async request(owner,x={}){
  if(x.action==='begin'){
   if(!Number.isSafeInteger(x.size)||x.size<=0)throw Error('Invalid output size.');
   const name=path.basename(String(x.name||'Untitled')).replace(/[\\/:*?"<>|\x00-\x1f]/g,'_'),ext=path.extname(name).slice(1).toLowerCase();
   if(!/^[a-z0-9]+$/.test(ext))throw Error('Choose a filename with a supported extension.');
   let destination=await this.choose(name,ext);if(!destination)return null;
   if(path.extname(destination).toLowerCase()!=='.'+ext)destination=destination.replace(/\.(png|jpe?g|webp|psd|psb|lpx|lvx|lpd|svg|pdf|zip|epub)$/i,'')+'.'+ext;
   const id=randomUUID(),temporary=path.join(path.dirname(destination),'.lucid-save-'+id+'.tmp');
   const handle=await fs.open(temporary,'wx');this.jobs.set(id,{owner,destination,temporary,handle,size:x.size,written:0,pending:Promise.resolve()});return {id};
  }
  const job=this.jobs.get(x.id);if(!job||job.owner!==owner)throw Error('Save operation is no longer available.');
  const task=job.pending.then(async()=>{
   if(!this.jobs.has(x.id))throw Error('Save operation is closed.');
   if(x.action==='write'){
    const data=x.bytes instanceof ArrayBuffer?Buffer.from(x.bytes):ArrayBuffer.isView(x.bytes)?Buffer.from(x.bytes.buffer,x.bytes.byteOffset,x.bytes.byteLength):null;
    if(!data||!data.length||data.length>8*1024*1024||job.written+data.length>job.size)throw Error('Invalid save chunk.');
    let offset=0;while(offset<data.length){const {bytesWritten}=await job.handle.write(data,offset,data.length-offset,null);if(!bytesWritten)throw Error('Could not write the output file.');offset+=bytesWritten;}job.written+=data.length;return {written:job.written};
   }
   if(x.action==='commit'){
    if(job.written!==job.size)throw Error('The output file is incomplete.');
    await job.handle.sync();await job.handle.close();job.handle=null;
    await fs.rename(job.temporary,job.destination);this.jobs.delete(x.id);return {saved:true};
   }
   if(x.action==='abort'){await this.remove(x.id,job);return true;}
   throw Error('Unknown save operation.');
  });
  job.pending=task.catch(()=>{});
  try{return await task;}catch(error){await this.remove(x.id,job);throw error;}
 }
 async remove(id,job){this.jobs.delete(id);await job.handle?.close().catch(()=>{});await fs.rm(job.temporary,{force:true}).catch(()=>{});}
 async abandon(owner){for(const [id,job]of this.jobs)if(job.owner===owner){await job.pending;await this.remove(id,job);}}
}
module.exports={FileSaves};
