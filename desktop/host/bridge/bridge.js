// Lucid Studio bridge, injected into Pixel / Vector / Press / Cut by the launcher.
// Adds the shared Library drawer (ArtCraft gallery picker + drag-to-canvas) and receives
// files sent from other programs. It talks to the editors only through their public
// file entry points (drop / place inputs), so the editors keep working stand-alone.
(()=>{
 const S=window.lucidStudio;if(!S||window.__lucidBridge)return;window.__lucidBridge=true;
 const host=location.hostname;
 const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const accepts={pixel:['image','document'],vector:['image','document'],press:['image','document'],cut:['video','audio','image']}[host]||['image'];
 const placeInput={pixel:'#placeInput',vector:'#placeInput',press:'#assetInput'}[host];

 function filesFrom(list){return list.map(f=>f instanceof File?f:new File([f.bytes],f.name,{type:f.mime||''}))}
 // Open as new documents: replay the editor's own window drop handler.
 function dropFiles(files){const dt=new DataTransfer();for(const f of files)dt.items.add(f);const opts={bubbles:true,cancelable:true,dataTransfer:dt};const target=document.querySelector('#canvasWrap,#stage,#viewport,main')||document.body;for(const type of ['dragenter','dragover','drop'])target.dispatchEvent(new DragEvent(type,opts))}
 // Place into the current document through the editor's Place/Asset input.
 function placeFiles(files){const input=placeInput&&document.querySelector(placeInput);if(!input)return dropFiles(files);const dt=new DataTransfer();for(const f of (input.multiple?files:files.slice(0,1)))dt.items.add(f);input.files=dt.files;input.dispatchEvent(new Event('change',{bubbles:true}));if(!input.multiple&&files.length>1)setTimeout(()=>placeFiles(files.slice(1)),600)}
 function hasDocument(){return host==='pixel'?!!document.querySelector('#tabs .tab, .doc-tab, [data-doc]'):host==='vector'?!!document.querySelector('[data-doc], .doc-tab'):host==='press'}
 async function libraryFiles(ids){const out=[];for(const id of ids){const item=await S.library.get(id);out.push(new File([await S.library.read(id)],item.file,{type:item.mime}))}return out}

 S.onDeliver(async msg=>{try{
  if(host==='cut'){if(msg.media?.length)window.dispatchEvent(new CustomEvent('lucid-studio-media',{detail:msg.media}));return}
  if(msg.files?.length){const files=filesFrom(msg.files);if(msg.place||(hasDocument()&&files.every(f=>/^image\//.test(f.type))&&host!=='pixel'))placeFiles(files);else dropFiles(files)}
 }catch(e){console.error(e)}});

 // ---- Library drawer -------------------------------------------------------------------
 const root=document.createElement('div');root.id='lucid-bridge';root.innerHTML=`<button class="lb-tab" title="Lucid Library (Ctrl+Alt+B)">LIBRARY</button><aside class="lb-drawer" hidden><header><b>Library</b><span class="lb-sp"></span><button data-act="import" title="파일을 라이브러리에 추가">＋</button><button data-act="close" title="닫기">✕</button></header><div class="lb-filter"><input type="search" placeholder="검색"><select>${['all',...accepts,'model'].map(k=>`<option value="${k}">${{all:'전체',image:'이미지',video:'영상',audio:'오디오',document:'문서',model:'3D'}[k]}</option>`).join('')}</select></div><div class="lb-grid"></div><footer>${host==='cut'?'항목을 누르면 프로젝트에 가져옵니다. 끌어서 타임라인에 놓을 수도 있습니다.':'더블클릭: 새 문서로 열기 · 배치: 현재 문서에 넣기 · 끌어다 놓기 지원'}</footer></aside>`;
 document.documentElement.append(root);
 const drawer=root.querySelector('.lb-drawer'),grid=root.querySelector('.lb-grid'),search=root.querySelector('input'),kind=root.querySelector('select');
 let items=[],prefetched=new Map();
 async function refresh(){const r=await S.library.list({kind:kind.value==='all'?null:kind.value,search:search.value});items=r.items.filter(i=>kind.value!=='all'||accepts.includes(i.kind)||i.kind==='model'&&host==='press');grid.innerHTML=items.length?items.slice(0,300).map(i=>`<div class="lb-item" data-id="${i.id}" draggable="true" title="${esc(i.name)}">${i.kind==='image'?`<img loading="lazy" src="/__library/${i.id}" alt="">`:i.kind==='video'?`<video muted preload="metadata" src="/__library/${i.id}#t=0.1"></video>`:`<span class="lb-ph">${esc(i.kind)}</span>`}<span class="lb-name">${esc(i.name)}</span>${host==='cut'?'':`<span class="lb-acts"><button data-open="${i.id}">열기</button>${placeInput?`<button data-place="${i.id}">배치</button>`:''}</span>`}</div>`).join(''):'<p class="lb-empty">라이브러리가 비어 있습니다.</p>'}
 function toggle(open=drawer.hidden){drawer.hidden=!open;root.classList.toggle('open',open);if(open)refresh()}
 root.querySelector('.lb-tab').onclick=()=>toggle();
 search.oninput=()=>{clearTimeout(search._t);search._t=setTimeout(refresh,150)};kind.onchange=refresh;
 S.library.onChange(()=>{if(!drawer.hidden)refresh()});
 root.addEventListener('click',async e=>{const b=e.target.closest('button');try{
  if(b?.dataset.act==='close')return toggle(false);if(b?.dataset.act==='import'){await S.library.import();return refresh()}
  if(b?.dataset.open){dropFiles(await libraryFiles([b.dataset.open]));return}
  if(b?.dataset.place){placeFiles(await libraryFiles([b.dataset.place]));return}
  const it=e.target.closest('.lb-item');if(it&&host==='cut')return S.library.send([it.dataset.id],'cut');
 }catch(err){alert(err.message||err)}});
 root.addEventListener('dblclick',async e=>{const it=e.target.closest('.lb-item');if(it&&host!=='cut')dropFiles(await libraryFiles([it.dataset.id]))});
 // Drag from the drawer into the editor: the File is prepared on pointerdown because
 // dragstart must fill the DataTransfer synchronously.
 root.addEventListener('pointerdown',e=>{const it=e.target.closest('.lb-item');if(it&&host!=='cut'&&!prefetched.has(it.dataset.id))libraryFiles([it.dataset.id]).then(f=>prefetched.set(it.dataset.id,f[0])).catch(()=>{})});
 root.addEventListener('dragstart',e=>{const it=e.target.closest('.lb-item');if(!it)return;e.dataTransfer.effectAllowed='copy';if(host==='cut'){e.dataTransfer.setData('text/lucid-library',it.dataset.id);return}const f=prefetched.get(it.dataset.id);if(f)e.dataTransfer.items.add(f);else e.dataTransfer.setData('text/lucid-library',it.dataset.id)});
 // A drop of a not-yet-prefetched library item still works: resolve it and replay.
 window.addEventListener('drop',async e=>{const id=e.dataTransfer?.getData('text/lucid-library');if(!id||e.dataTransfer.files.length)return;e.preventDefault();e.stopImmediatePropagation();try{if(host==='cut')await S.library.send([id],'cut');else dropFiles(await libraryFiles([id]))}catch(err){console.error(err)}},true);
 window.addEventListener('dragover',e=>{if(e.dataTransfer?.types.includes('text/lucid-library'))e.preventDefault()},true);
 window.addEventListener('keydown',e=>{if((e.ctrlKey||e.metaKey)&&e.altKey&&e.code==='KeyB'){e.preventDefault();toggle()}},true);
 window.lucidBridge={dropFiles,placeFiles,toggle,libraryFiles};
})();
