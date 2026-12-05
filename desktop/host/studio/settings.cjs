// Studio preferences, stored as JSON in the Lucid Studio data folder.
const fs=require('node:fs/promises'),path=require('node:path');
const DEFAULTS={sounds:true,copyExportsToLibrary:false,theme:'dark',language:'ko',recentApps:[],onboarded:false,openMode:'window',windowBounds:{}};
const PUBLIC=Object.keys(DEFAULTS);
class Settings {
 constructor(dir){this.file=path.join(dir,'studio-settings.json');this.data={...DEFAULTS}}
 async init(){try{const saved=JSON.parse(await fs.readFile(this.file,'utf8'));for(const k of PUBLIC)if(k in saved)this.data[k]=saved[k]}catch{}return this}
 async get(key){return this.data[key]}
 snapshot(){const out={};for(const k of PUBLIC)out[k]=this.data[k];return out}
 async set(patch={}){for(const [k,v] of Object.entries(patch)){if(!PUBLIC.includes(k))continue;if(k==='openMode'&&v!=='window'&&v!=='tab')continue;this.data[k]=v}await this.write();return this.snapshot()}
 async write(){await fs.mkdir(path.dirname(this.file),{recursive:true});await fs.writeFile(this.file+'.tmp',JSON.stringify(this.data,null,1));await fs.rename(this.file+'.tmp',this.file)}
}
module.exports={Settings,DEFAULTS};
