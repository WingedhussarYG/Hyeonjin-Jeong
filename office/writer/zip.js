// Rewrite a ZIP without decompressing unchanged images or embedded objects.
// The input has already passed OfficeArchive's bounded central-directory parser.
const encoder=new TextEncoder();
const table=Uint32Array.from({length:256},(_,n)=>{for(let i=0;i<8;i++)n=n&1?0xedb88320^(n>>>1):n>>>1;return n>>>0});
function crc32(bytes){let n=0xffffffff;for(const b of bytes)n=table[(n^b)&255]^(n>>>8);return (n^0xffffffff)>>>0}
export async function rewriteZip(archive,replacements){
 const local=[],central=[];let offset=0,count=0,total=0;
 const src=archive.bytes,view=new DataView(src.buffer,src.byteOffset,src.byteLength);
 for(const [name,e] of archive.entries){
  if(e.flags&1)throw Error('암호화된 내부 파일은 직접 수정할 수 없습니다.');
  const nameBytes=encoder.encode(name);let bytes,method,crc,size;
  if(replacements.has(name)){
   const raw=typeof replacements.get(name)==='string'?encoder.encode(replacements.get(name)):replacements.get(name);
   size=raw.length;crc=crc32(raw);method=name==='mimetype'?0:8;
   bytes=method?new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer()):raw;
  }else{
   const start=e.offset+30+view.getUint16(e.offset+26,true)+view.getUint16(e.offset+28,true);
   if(start+e.compressed>src.length)throw Error('문서 압축 데이터가 잘렸습니다.');
   bytes=src.subarray(start,start+e.compressed);method=e.method;size=e.size;crc=view.getUint32(e.offset+14,true);
   // Engine exports have CRCs in local headers (no streaming data descriptors).
   if(e.flags&8)throw Error('이 문서의 스트리밍 압축 구조를 수정할 수 없습니다.');
  }
  total+=size;if(total>256*1048576)throw Error('메모 편집은 내부 데이터 256MB 이하 문서에서 지원합니다.');
  const h=new Uint8Array(30+nameBytes.length),v=new DataView(h.buffer);
  v.setUint32(0,0x04034b50,true);v.setUint16(4,20,true);v.setUint16(6,2048,true);v.setUint16(8,method,true);v.setUint32(14,crc,true);v.setUint32(18,bytes.length,true);v.setUint32(22,size,true);v.setUint16(26,nameBytes.length,true);h.set(nameBytes,30);
  const c=new Uint8Array(46+nameBytes.length),cv=new DataView(c.buffer);cv.setUint32(0,0x02014b50,true);cv.setUint16(4,20,true);cv.setUint16(6,20,true);cv.setUint16(8,2048,true);cv.setUint16(10,method,true);cv.setUint32(16,crc,true);cv.setUint32(20,bytes.length,true);cv.setUint32(24,size,true);cv.setUint16(28,nameBytes.length,true);cv.setUint32(42,offset,true);c.set(nameBytes,46);
  local.push(h,bytes);central.push(c);offset+=h.length+bytes.length;count++;
 }
 const length=central.reduce((n,b)=>n+b.length,0),end=new Uint8Array(22),ev=new DataView(end.buffer);ev.setUint32(0,0x06054b50,true);ev.setUint16(8,count,true);ev.setUint16(10,count,true);ev.setUint32(12,length,true);ev.setUint32(16,offset,true);
 const out=new Uint8Array(offset+length+22);let p=0;for(const b of [...local,...central,end]){out.set(b,p);p+=b.length}return out;
}
