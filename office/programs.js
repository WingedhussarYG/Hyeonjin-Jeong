export const programs=Object.freeze({
 writer:{name:'Writer',description:'문서 · PDF',accept:'.hwp,.hwpx,.hml,.doc,.docx,.docm,.dot,.dotx,.dotm,.odt,.ott,.rtf,.txt,.html,.htm,.fodt,.xml,.wps,.wpd,.abw,.sxw,.stw,.uot,.pdf,.pages'},
 calc:{name:'Calc',description:'스프레드시트',accept:'.xlsx,.xls,.xlsm,.xlsb,.xltx,.xltm,.xlt,.ods,.ots,.fods,.csv,.tsv,.numbers'},
 impress:{name:'Impress',description:'프레젠테이션',accept:'.pptx,.ppt,.pptm,.potx,.potm,.pot,.ppsx,.pps,.ppsm,.odp,.otp,.fodp,.key'}
});
export function programForFile(name){const ext='.'+String(name).split('.').pop().toLowerCase();return Object.keys(programs).find(k=>programs[k].accept.split(',').includes(ext))||'writer'}
export function currentProgram(){const key=location.pathname.match(/\/(writer|calc|impress)\.html$/)?.[1]||new URLSearchParams(location.search).get('app');return Object.hasOwn(programs,key)?key:'writer'}
export function programURL(key,transfer){if(key==='suite')return './';if(!Object.hasOwn(programs,key))throw Error('알 수 없는 프로그램입니다.');return './'+key+'.html'+(transfer?'?transfer='+encodeURIComponent(transfer):'')}
export function launchProgram(key,transfer){
 const url=programURL(key,transfer);
 if(window.lucidDesktop){if(key==='suite')return; // the launcher window is always available on the desktop
  return window.lucidDesktop.openProgram({program:key,transfer});}
 // A fresh top-level browsing context; no opener or shared document model.
 window.open(url,'_blank','popup=yes,width=1400,height=960,noopener,noreferrer');
}
export function offerTransfer(key,bytes,name,host){
 host.show(programs[key].name+'에서 열기','<p>이 파일을 해당 프로그램의 새 창에서 엽니다. 현재 문서는 유지됩니다.</p><button id="open-program-file" class="action">새 창에서 열기</button>');
 document.getElementById('open-program-file').onclick=()=>{
  if(window.lucidDesktop){window.lucidDesktop.openProgram({program:key,file:{name,bytes}}).catch(host.error);document.getElementById('modal').close();return;}
  const token=crypto.randomUUID(),channel=new BroadcastChannel('lucid-transfer-'+token);let sent=false;
  const timer=setTimeout(()=>{channel.close();if(!sent)host.toast('새 창을 열지 못했습니다. 팝업을 허용한 뒤 다시 시도하세요.')},180000);
  channel.onmessage=e=>{if(e.data?.type==='ready'&&!sent){sent=true;channel.postMessage({type:'document',name,bytes});}else if(e.data?.type==='done'){clearTimeout(timer);channel.close()}else if(e.data?.type==='error'){clearTimeout(timer);channel.close();host.error(Error(e.data.message))}};
  launchProgram(key,token);document.getElementById('modal').close();
 };
}
export function acceptTransfer(open,error){
 const token=new URLSearchParams(location.search).get('transfer');if(!token||!/^[0-9a-f-]{36}$/.test(token))return;
 const channel=new BroadcastChannel('lucid-transfer-'+token);let received=false;
 const timer=setTimeout(()=>{channel.close();if(!received)error(Error('파일 전달 시간이 만료됐습니다. 문서 열기로 파일을 다시 선택하세요.'))},180000);
 channel.onmessage=async e=>{const m=e.data;if(received||m?.type!=='document')return;received=true;try{await open(m.bytes,m.name);channel.postMessage({type:'done'})}catch(e){channel.postMessage({type:'error',message:e.message});error(e)}finally{clearTimeout(timer);channel.close();const url=new URL(location.href);url.searchParams.delete('transfer');history.replaceState(null,'',url)}};channel.postMessage({type:'ready'});
}
