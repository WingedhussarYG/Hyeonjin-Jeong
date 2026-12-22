import {PDFEngine} from './engine.js';
import {pageToolMethods} from './page-tools.js';
import {markMethods} from './marks.js';
import {extraMethods} from './extras.js';
const engine=new PDFEngine();
const allowed=new Set(['setFont','open','create','info','render','add','edit','delete','replace','redact','note','numbers','pageAction','merge','ocrLayer','search','text','forms','fillForms','undo','redo','export','metadata','setMetadata','manuscript',...pageToolMethods,...markMethods,...extraMethods]);
self.onmessage=async e=>{const {id,method,args=[]}=e.data;try{if(!allowed.has(method))throw Error('알 수 없는 PDF 명령입니다.');const result=await engine[method](...args);const transfer=result?.pixels?[result.pixels.buffer]:result instanceof Uint8Array?[result.buffer]:[];self.postMessage({id,result},transfer)}catch(error){self.postMessage({id,error:error.message||String(error)})}};

self.postMessage({ready:true});
