// Photoshop-style tool groups for the Lucid editors' toolbars (Pixel, Vector, Press).
// One button per group shows the group's current tool; a corner triangle marks groups with more
// tools. Click-and-hold, right-click or clicking the triangle opens the flyout (■ marks the current
// tool, each row shows its shortcut). The group key selects the group's current tool; Shift+key
// cycles through the group. The last tool used in each group is remembered.
//   tools:  the editor's table of [id, name, iconName, key]
//   groups: [{tools:[id,…], key:'L', divider:true}]   (divider = separator line before the group)
const STYLE=`
.lt-group{position:relative}
.lt-group.has-more::after{content:'';position:absolute;right:2px;bottom:2px;width:0;height:0;border-left:5px solid transparent;border-bottom:5px solid currentColor;opacity:.62;pointer-events:none}
.lt-corner{position:absolute;right:0;bottom:0;width:11px;height:11px;cursor:pointer}
.lt-flyout{position:fixed;z-index:10000;min-width:240px;padding:6px 0;background:#4b4c51;border:1px solid #2a2b2e;border-radius:6px;box-shadow:0 10px 28px rgba(0,0,0,.45);color:#f1f1f1;font:13px/1.2 system-ui,-apple-system,"Segoe UI",sans-serif;user-select:none}
.lt-flyout button{display:grid;grid-template-columns:14px 22px 1fr auto;align-items:center;gap:8px;width:100%;height:34px;padding:0 16px 0 10px;border:0;background:transparent;color:inherit;font:inherit;text-align:left;cursor:default}
.lt-flyout button:hover,.lt-flyout button:focus-visible{background:#2d6fd6;outline:none}
.lt-flyout .lt-mark{width:6px;height:6px;justify-self:center;background:currentColor;visibility:hidden}
.lt-flyout button.current .lt-mark{visibility:visible}
.lt-flyout .lt-ico{display:grid;place-items:center}.lt-flyout .lt-ico svg{width:18px;height:18px}
.lt-flyout .lt-key{opacity:.75;padding-left:18px}
`;
export function createToolGroups({tools,groups,icon,app,toolClass='tool',dividerHTML='<div class="tool-divider"></div>'}){
 const byId=new Map(tools.map(t=>[t[0],t]));
 const list=groups.map(g=>({...g,tools:g.tools.filter(id=>byId.has(id))})).filter(g=>g.tools.length);
 const storeKey=`lucid-tool-groups:${app}`;let saved={};try{saved=JSON.parse(localStorage.getItem(storeKey)||'{}')||{}}catch{}
 list.forEach((g,i)=>{g.index=i;g.current=g.tools.includes(saved[i])?saved[i]:g.tools[0]});
 const groupOf=id=>list.find(g=>g.tools.includes(id));
 const keyLabel=(g,id)=>(byId.get(id)?.[3])||g.key||'';
 const title=(g,id)=>{const t=byId.get(id),k=keyLabel(g,id);return `${t[1]}${k?` (${k})`:''}${g.tools.length>1?' — hold or right-click for more tools':''}`};
 let root=null,flyout=null,holdTimer=null,setTool=null;
 const buttonHTML=g=>{const t=byId.get(g.current);return `<button class="${toolClass} lt-group ${g.tools.length>1?'has-more':''}" data-tool="${t[0]}" data-group="${g.index}" title="${title(g,t[0])}" aria-label="${t[1]}" aria-pressed="false" ${g.tools.length>1?'aria-haspopup="menu"':''}>${icon(t[2])}${g.tools.length>1?'<span class="lt-corner" data-corner></span>':''}</button>`};
 function html(){return list.map(g=>(g.divider?dividerHTML:'')+buttonHTML(g)).join('')}
 function remember(){try{localStorage.setItem(storeKey,JSON.stringify(Object.fromEntries(list.map(g=>[g.index,g.current]))))}catch{}}
 function close(){flyout?.remove();flyout=null;document.removeEventListener('pointerdown',outside,true);document.removeEventListener('keydown',keys,true)}
 function outside(e){if(flyout&&!flyout.contains(e.target))close()}
 function keys(e){if(!flyout)return;const items=[...flyout.querySelectorAll('button')],i=items.indexOf(document.activeElement);if(e.key==='Escape'){e.preventDefault();e.stopPropagation();close()}else if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();e.stopPropagation();items[(i+(e.key==='ArrowDown'?1:-1)+items.length)%items.length]?.focus()}else if(e.key==='Enter'&&i>=0){e.preventDefault();e.stopPropagation();items[i].click()}}
 function open(g,button){
  close();if(g.tools.length<2)return;
  flyout=document.createElement('div');flyout.className='lt-flyout';flyout.setAttribute('role','menu');
  flyout.innerHTML=g.tools.map(id=>{const t=byId.get(id);return `<button role="menuitemradio" aria-checked="${id===g.current}" class="${id===g.current?'current':''}" data-pick="${id}"><span class="lt-mark"></span><span class="lt-ico">${icon(t[2])}</span><span>${t[1]}</span><span class="lt-key">${keyLabel(g,id)}</span></button>`}).join('');
  document.body.append(flyout);
  const r=button.getBoundingClientRect(),h=flyout.offsetHeight,w=flyout.offsetWidth;
  flyout.style.left=Math.min(r.right+4,innerWidth-w-4)+'px';flyout.style.top=Math.max(4,Math.min(r.top,innerHeight-h-4))+'px';
  flyout.addEventListener('click',e=>{const b=e.target.closest('[data-pick]');if(!b)return;pick(b.dataset.pick);close()});
  setTimeout(()=>{document.addEventListener('pointerdown',outside,true);document.addEventListener('keydown',keys,true)},0);
  flyout.querySelector('.current')?.focus();
 }
 function pick(id){const g=groupOf(id);if(g){g.current=id;remember()}setTool?.(id)}
 // Keeps every group button in step with the editor's active tool (call before marking selection).
 function sync(active){
  if(!root)return;
  for(const g of list){
   if(g.tools.includes(active)&&g.current!==active){g.current=active;remember()}
   const b=root.querySelector(`[data-group="${g.index}"]`);if(!b||b.dataset.tool===g.current)continue;
   const t=byId.get(g.current);b.dataset.tool=t[0];b.title=title(g,t[0]);b.setAttribute('aria-label',t[1]);
   const corner=b.querySelector('[data-corner]');b.innerHTML=icon(t[2]);if(corner)b.append(corner);
  }
 }
 function mount(toolbar,select){
  root=toolbar;setTool=select;
  if(!document.getElementById('lt-group-style')){const s=document.createElement('style');s.id='lt-group-style';s.textContent=STYLE;document.head.append(s)}
  let held=false;
  toolbar.addEventListener('pointerdown',e=>{const b=e.target.closest('[data-group]');if(!b||e.button!==0)return;const g=list[+b.dataset.group];held=false;clearTimeout(holdTimer);
   if(e.target.closest('[data-corner]')){held=true;e.preventDefault();open(g,b);return}
   holdTimer=setTimeout(()=>{held=true;open(g,b)},420)},true);
  const cancel=()=>clearTimeout(holdTimer);toolbar.addEventListener('pointerup',cancel,true);toolbar.addEventListener('pointerleave',cancel,true);
  // A click after a long press only opened the flyout; it must not also select the tool.
  toolbar.addEventListener('click',e=>{if(held&&e.target.closest('[data-group]')){e.stopImmediatePropagation();e.preventDefault();held=false}},true);
  toolbar.addEventListener('contextmenu',e=>{const b=e.target.closest('[data-group]');if(!b)return;e.preventDefault();open(list[+b.dataset.group],b)});
 }
 // Tool shortcuts. A group key ('L', 'Shift+R') selects the group's current tool; Shift + a plain
 // group key cycles through the group (unless that chord belongs to a tool); any other tool key
 // ('Shift+C', '+', 'L' for Illustrator's Ellipse inside the Rectangle group) selects that tool.
 function key(e,active){
  if(e.ctrlKey||e.metaKey||e.altKey||!e.key||e.key.length!==1)return null;
  const k=e.key.toLowerCase(),chord=(e.shiftKey?'shift+':'')+k,lower=v=>(v||'').toLowerCase();
  let g=list.find(g=>lower(g.key)===chord);if(g)return g.current;
  if(e.shiftKey&&!tools.some(t=>lower(t[3])===chord)){g=list.find(g=>lower(g.key)===k);if(g){const i=g.tools.indexOf(g.tools.includes(active)?active:g.current);return g.tools[(i+1)%g.tools.length]}}
  const direct=tools.find(t=>lower(t[3])===chord||(!/[a-z0-9]/.test(k)&&lower(t[3])===k));
  return direct?.[0]||null;
 }
 return {html,mount,sync,key,open:(i,b)=>open(list[i],b),close,groups:list};
}
