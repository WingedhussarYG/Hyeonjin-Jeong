// Program registry. The list itself lives in programs.json (this folder),
// the one file both the desktop host and the web launcher read.
// kind: suite = lucid://<id>/ editor; office = page served from the local Office origin.
const list=require('./programs.json');
const programs=list.map(p=>({...p,accept:p.accept?new RegExp(p.accept,'i'):null}));
const byId=Object.fromEntries(programs.map(p=>[p.id,p]));
const suiteHosts=['shell',...programs.filter(p=>p.kind==='suite').map(p=>p.id)];
// Which program opens a file: explicit extension first, then the library kind.
function programFor(name,kind){
 for(const p of programs)if(p.accept?.test(name))return p.id;
 return {image:'pixel',video:'cut',audio:'cut',model:'stage',splat:'stage'}[kind]||null;
}
function publicPrograms(){return list.map(p=>({...p}))}
module.exports={programs,byId,suiteHosts,programFor,publicPrograms};
