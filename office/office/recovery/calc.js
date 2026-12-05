import {address,columnName} from './files.js';

// Keep the original formula in the workbook. Expressions outside this subset
// retain their saved result and will be recalculated by the full engine.
export function sheetValues(cells){
 const known=new Map(),visiting=new Set();
 function numeric(ref){const value=read(ref);if(value===null)throw Error('unsupported reference');if(value==='')return 0;const n=Number(value);if(!Number.isFinite(n))throw Error('text operand');return n;}
 function formula(expression){
  const source=expression.trim().toUpperCase(),tokens=source.match(/\s+|(?:\d+\.?\d*|\.\d+)(?:E[+-]?\d+)?|\$?[A-Z]+\$?\d+|[A-Z]+|[()+\-*/^%,;:]/g);
  if(!tokens||tokens.join('')!==source||tokens.length>384)throw Error('unsupported expression');
  const seq=tokens.filter(t=>t.trim());let i=0,budget=8192;
  const take=t=>{if(seq[i]!==t)return false;i++;return true;};
  function atom(depth){
   if(depth>32)throw Error('expression too deep');
   if(take('+'))return atom(depth+1);if(take('-'))return -atom(depth+1);
   if(take('(')){const n=sum(depth+1);if(!take(')'))throw Error('unclosed expression');return n;}
   const token=seq[i++];if(!token)throw Error('operand expected');
   if(/^\d|^\./.test(token))return Number(token);
   if(address(token))return numeric(address(token).name);
   if(!['SUM','AVERAGE','MIN','MAX','COUNT'].includes(token)||!take('('))throw Error('unsupported function');
   const args=[];
   if(!take(')')){
    do{
     const start=address(seq[i]||''),end=address(seq[i+2]||'');
     if(start&&seq[i+1]===':'&&end){
      i+=3;const w=Math.abs(start.col-end.col)+1,h=Math.abs(start.row-end.row)+1;
      if((budget-=w*h)<0)throw Error('range too large');
      for(let row=Math.min(start.row,end.row);row<=Math.max(start.row,end.row);row++)for(let col=Math.min(start.col,end.col);col<=Math.max(start.col,end.col);col++){
       const value=read(columnName(col)+row);if(value===null)throw Error('unsupported reference');if(value!==''&&Number.isFinite(Number(value)))args.push(Number(value));
      }
     }else if(start&&[',',';',')'].includes(seq[i+1])){i++;const value=read(start.name);if(value===null)throw Error('unsupported reference');if(value!==''&&Number.isFinite(Number(value)))args.push(Number(value));}
     else args.push(sum(depth+1));
    }while(take(',')||take(';'));
    if(!take(')'))throw Error('unclosed function');
   }
   const total=args.reduce((n,x)=>n+x,0);
   if(token==='SUM')return total;if(token==='COUNT')return args.length;
   if(token==='AVERAGE')return total/args.length;
   return args.length?(token==='MIN'?Math.min(...args):Math.max(...args)):0;
  }
  function power(depth){let n=atom(depth);while(take('%'))n/=100;if(take('^'))n=n**power(depth+1);return n;}
  function product(depth){let n=power(depth);while(seq[i]==='*'||seq[i]==='/'){const op=seq[i++],x=power(depth);n=op==='*'?n*x:n/x;}return n;}
  function sum(depth){let n=product(depth);while(seq[i]==='+'||seq[i]==='-'){const op=seq[i++],x=product(depth);n=op==='+'?n+x:n-x;}return n;}
  const result=sum(0);if(i!==seq.length||!Number.isFinite(result))throw Error('unsupported expression');return Number(result.toPrecision(15));
 }
 function read(ref){
  if(known.has(ref))return known.get(ref);
  if(visiting.has(ref)||visiting.size>64)throw Error('circular reference');
  const cell=cells.get(ref);
  if(!cell)return '';
  if(!cell.formula)return cell.shown;
  visiting.add(ref);
  try{const value=formula(cell.raw.slice(1));known.set(ref,value);return value;}
  catch{const value=cell.shown!==''?cell.shown:null;known.set(ref,value);return value;}
  finally{visiting.delete(ref);}
 }
 return ref=>{try{return read(ref)}catch{return null;}};
}
