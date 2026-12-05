import {OfficeArchive} from '../compatibility.js';
const all=(doc,name)=>Array.from(doc.getElementsByTagNameNS('*',name));
function resolve(base,target){const path=target.startsWith('/')?target.slice(1):base.slice(0,base.lastIndexOf('/')+1)+target,out=[];for(const part of path.split('/')){if(part==='..'){if(!out.length)throw Error('문서 관계 경로가 잘못되었습니다.');out.pop()}else if(part&&part!=='.')out.push(part)}return out.join('/')}
function relations(xml){return new Map(all(xml,'Relationship').filter(r=>r.getAttribute('TargetMode')!=='External').map(r=>[r.getAttribute('Id'),{type:r.getAttribute('Type'),target:r.getAttribute('Target')}]))}
export async function readCalcMemos(bytes){
 const archive=new OfficeArchive(bytes);if(!archive.entries.has('xl/workbook.xml'))return null;archive.textBudget=32*1048576;archive.textFiles=2000;
 const book=await archive.xml('xl/workbook.xml'),rels=relations(await archive.xml('xl/_rels/workbook.xml.rels')),notes=[];
 for(const [index,sheet] of all(book,'sheet').entries()){
  const rid=Array.from(sheet.attributes).find(a=>a.localName==='id')?.value,rel=rels.get(rid);if(!rel)throw Error('시트 관계를 읽지 못했습니다.');const path=resolve('xl/workbook.xml',rel.target),split=path.lastIndexOf('/'),relPath=path.slice(0,split+1)+'_rels/'+path.slice(split+1)+'.rels';if(!archive.entries.has(relPath))continue;
  const sheetRels=relations(await archive.xml(relPath));for(const item of sheetRels.values()){if(!item.type?.endsWith('/comments'))continue;const comments=await archive.xml(resolve(path,item.target)),authors=all(comments,'author').map(e=>e.textContent);for(const c of all(comments,'comment')){const range=c.getAttribute('ref'),author=authors[Number(c.getAttribute('authorId'))];if(!/^[A-Z]{1,3}[1-9]\d*$/.test(range||'')||author===undefined)throw Error('메모의 셀 또는 작성자 정보가 손상되었습니다.');const text=all(c,'text')[0];notes.push({sheet:index,range,author,text:text?all(text,'t').map(t=>t.textContent).join(''):'',anchor:sheet.getAttribute('name')+'!'+range});if(notes.length>20000)throw Error('메모가 너무 많아 안전하게 검증할 수 없습니다.')}}
 }return notes;
}
export function verifyCalcMemos(expected,actual){const key=n=>[n.anchor,n.text.replace(/\r\n?/g,'\n'),n.author];if(JSON.stringify(expected.map(key).sort())!==JSON.stringify((actual||[]).map(key).sort()))throw Error('XLSX 저장 파일에서 메모 내용·작성자·셀 연결이 일치하지 않습니다. ODS로 저장하세요.');return true}
