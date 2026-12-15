const KEY='f20-v4-visitor-layout-v1', NS='http://www.w3.org/2000/svg';
const clone=structuredClone, length=w=>Math.hypot(w.b[0]-w.a[0],w.b[1]-w.a[1]);
const round=n=>+n.toFixed(3);
const valid=(n,min,max)=>typeof n==='number'&&Number.isFinite(n)&&n>=min-1e-8&&n<=max+1e-8;
const types={opening:'Проём',door:'Дверь',window:'Окно'};
const svgNode=(root,tag,attrs)=>{const n=document.createElementNS(NS,tag);for(const [k,v] of Object.entries(attrs))n.setAttribute(k,v);root.append(n);return n;};
const edge=(g,a,b,attrs={})=>svgNode(g,'line',{x1:a[0]*100,y1:a[1]*100,x2:b[0]*100,y2:b[1]*100,...attrs});
const inside=(p,pol)=>{let hit=false;for(let i=0,j=pol.length-1;i<pol.length;j=i++){const a=pol[i],b=pol[j];if((a[1]>p[1])!==(b[1]>p[1])&&p[0]<(b[0]-a[0])*(p[1]-a[1])/(b[1]-a[1])+a[0])hit=!hit;}return hit;};
const nearest=(p,a,b)=>{const dx=b[0]-a[0], dz=b[1]-a[1], den=dx*dx+dz*dz;const t=den?Math.max(0,Math.min(1,((p[0]-a[0])*dx+(p[1]-a[1])*dz)/den)):0;return {p:[a[0]+t*dx,a[1]+t*dz],t};};
const dist=(a,b)=>Math.hypot(b[0]-a[0],b[1]-a[1]);
const uid=prefix=>prefix+'-'+(crypto.randomUUID?.()??Math.random().toString(36).slice(2));
function verify(walls, floor){
 if(!Array.isArray(walls)||walls.length>200)return false;
 const ids=new Set(), coord=p=>Array.isArray(p)&&p.length===2&&p.every(n=>valid(n,-25,35));
 for(const w of walls){
  if(!w||typeof w.id!=='string'||!/^[-\w]{1,70}$/.test(w.id)||ids.has(w.id)||!coord(w.a)||!coord(w.b)||!valid(length(w),.2,38)||!valid(w.thickness,.03,1.3)||!Array.isArray(w.openings)||w.openings.length>30)return false;
  ids.add(w.id);
  let stop=-.001;
  for(const o of [...w.openings].sort((a,b)=>(a?.offset??0)-(b?.offset??0))){
   if(!o||!Object.hasOwn(types,o.type)||typeof o.id!=='string'||!/^[-\w]{1,70}$/.test(o.id)||ids.has(o.id)||!valid(o.offset,Math.max(0,stop),length(w))||!valid(o.width,.1,length(w)-o.offset+.004)||!valid(o.bottom,0,floor.height)||!valid(o.height,.1,floor.height-o.bottom+.004))return false;
   ids.add(o.id);stop=o.offset+o.width-.003;
  }
 }
 return true;
}
const digits=n=>Number(n.toFixed(3)).toString();
const compactScreen='(max-width:820px), (pointer:coarse) and (max-width:1100px)';
// Prefer the tapped free space; otherwise use the largest free part of the wall.
function freeSpan(w,at=null){
 let start=0;
 const spans=[];
 for(const o of [...w.openings].sort((a,b)=>a.offset-b.offset).concat({offset:length(w),width:0})){
  if(o.offset-start>=.1)spans.push([start,o.offset]);
  start=o.offset+o.width;
 }
 const [a,b]=spans.find(([l,r])=>at!==null&&at>=l&&at<=r&&r-l>=.7)||
  spans.sort((x,y)=>(y[1]-y[0])-(x[1]-x[0]))[0]||[0,length(w)];
 const width=Math.min(.9,b-a);
 const offset=Math.min(b-width,Math.max(a,(at!==null&&at>=a&&at<=b?at:(a+b)/2)-width/2));
 return {offset,width,full:!spans.length};
}

// Keep one set of real inputs and handlers. Return each one to its native desktop
// location on a breakpoint change; never duplicate IDs or editable values.
function compactControls(panel,$){
 const narrow=matchMedia(compactScreen);
 const shell=document.createElement('div');
 shell.className='edit-mobile';
 shell.innerHTML=`
 <div class="ed-head">
  <strong></strong>
  <button type="button" data-page="main" aria-label="Закрыть настройки" title="Закрыть"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5l14 14M5 19 19 5"/></svg></button>
 </div>
 <div data-slot="editStatus"></div>
 <div data-sheet="main">
  <div class="ed-tools">
   <div data-slot="draw"></div>
   <div data-slot="editUndo"></div><div data-slot="editRedo"></div>
   <button type="button" data-page="more" aria-label="Другие действия" title="Другие действия"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4.5 12h.2M12 12h.2M19.5 12h.2" stroke-width="3.5"/></svg></button>
  </div>
  <div class="ed-selected">
   <button type="button" data-page="size">Размеры</button>
   <button type="button" data-page="holes" title="Двери, окна и проёмы">Двери и окна</button>
   <div data-slot="removeWall"></div>
  </div>
 </div>
 <div data-sheet="size" class="ed-grid">
  <div data-slot="wallLength"></div><div data-slot="wallT"></div>
  <button type="button" data-page="coords">Координаты</button>
 </div>
 <div data-sheet="coords" class="ed-grid">
  <div data-slot="wallAX"></div><div data-slot="wallAZ"></div><div data-slot="wallBX"></div><div data-slot="wallBZ"></div>
  <button type="button" data-page="size">Размеры</button>
 </div>
 <div data-sheet="holes" class="ed-grid">
  <div data-slot="editOpening"></div><div data-slot="openType"></div>
  <div data-slot="openOffset"></div><div data-slot="openW"></div>
  <div data-slot="openH"></div><div data-slot="openBottom"></div>
  <div data-slot="removeOpening"></div><div data-slot="applyOpening"></div>
 </div>
 <div data-sheet="more" class="ed-grid">
  <label>Стена на плане<span data-slot="editWall"></span></label>
  <button type="button" id="editFit">Весь план</button><div data-slot="editReset"></div>
  <small>Эскиз не подтверждает возможность демонтажа. Правки видны только в этом браузере.</small>
 </div>`;
 panel.append(shell);
 const header=shell.querySelector('.ed-head'), main=shell.querySelector('[data-sheet="main"]');
 const pages={main:'',size:'Размеры стены',coords:'Координаты стены',holes:'Двери, окна и проёмы',more:'Другие действия'};
 const undoPath='<svg aria-hidden="true" viewBox="0 0 24 24"><path d="m8 4-5 5 5 5M3 9h11a6 6 0 1 1 0 12h-2"/></svg>';
 const draw=panel.querySelector('[data-edit-tool="draw"]');
 const restore=[];
 const setPage=page=>{
  if(!narrow.matches)return;
  for(const sheet of shell.querySelectorAll('[data-sheet]'))sheet.hidden=sheet.dataset.sheet!==page;
  if(page==='size'||page==='coords')shell.querySelector('[data-sheet="'+page+'"]').append($('applyWall'));
  header.hidden=page==='main';header.querySelector('strong').textContent=pages[page];
  shell.dataset.page=page;$('editStatus').hidden=page!=='main';panel.scrollTop=0;
 };
 function adapt(){
  if(!narrow.matches){
   while(restore.length)restore.pop()();
   $('editStatus').hidden=false;
   panel.classList.remove('edit-compact');
   return;
  }
  if(restore.length)return;
  panel.classList.add('edit-compact');
  for(const slot of shell.querySelectorAll('[data-slot]')){
   const id=slot.dataset.slot, control=id==='draw'?draw:$(id);
   const node=id==='editWall'?control:(control.closest('label')||control);
   const anchor=document.createComment(id);node.replaceWith(anchor);slot.append(node);
   restore.push(()=>anchor.replaceWith(node));
  }
  const apply=$('applyWall'),marker=document.createComment('applyWall');
  apply.replaceWith(marker);shell.querySelector('[data-sheet="size"]').append(apply);
  restore.push(()=>marker.replaceWith(apply));
  for(const [b,label] of [[draw,'+ Стена'],[$('removeWall'),'Убрать'],[$('removeOpening'),'Убрать'],[apply,'Применить'],[$('applyOpening'),'Сохранить'],[$('editUndo'),undoPath],[$('editRedo'),undoPath]]){
   const old=b.innerHTML;
   if(b!==draw){b.setAttribute('aria-label',b.textContent);b.title=b.textContent;}
   b.innerHTML=label;
   restore.push(()=>{b.innerHTML=old;b.removeAttribute('aria-label');b.removeAttribute('title');});
  }
  for(const [id,title] of [['openOffset','От начала, м'],['openBottom','От пола, м']]){
   const node=$(id).closest('label').firstChild,before=node.textContent;
   node.textContent=title;restore.push(()=>{node.textContent=before;});
  }
  const bottom=$('openBottom').closest('label');
  restore.push(()=>{bottom.hidden=false;$('applyOpening').disabled=false;});
  setPage('main');
 }
 adapt();
 return {narrow,adapt,setPage,get page(){return narrow.matches?shell.dataset.page:'main';},
  sync(w,tool){
   if(!narrow.matches)return;
   if(!w&&!['main','more'].includes(shell.dataset.page))setPage('main');
   main.querySelector('.ed-selected').hidden=!w||tool==='draw';
   draw.textContent=tool==='draw'?'Отменить рисование':'+ Стена';
  },
  opening(){if(narrow.matches)$('openBottom').closest('label').hidden=$('openType').value!=='window';}
 };
}
export function makeEditor({floors,map,panel,changed,view}){
 let edits=[null,null], history=[[],[]], future=[[],[]], i=1, active=false, tool='pick', sel='', pending=null, svgLayer=null, drag=null, ignoreClick=false;
 let persistent=true;
 try{
  const raw=localStorage.getItem(KEY);
  if(raw&&raw.length<220000){const data=JSON.parse(raw);
   if(Array.isArray(data)&&data.length===2)edits=data.map((w,j)=>verify(w,floors[j])?w:null);
  }
 }catch{persistent=false;}
 const $=id=>panel.querySelector('#'+id);
 const compact=compactControls(panel,$);
 const status=s=>{ $('editStatus').textContent=s;$('editStatus').hidden=false; };
 let lastHit=null;
 const level=j=>j-1;
 function get(j){
  const k=level(j);return edits[k]===null?floors[k]:{...floors[k],walls:edits[k],finishBaseWalls:floors[k].walls};
 }
 function save(){try{localStorage.setItem(KEY,JSON.stringify(edits));persistent=true;}catch{persistent=false;}}
 function picked(){return get(i+1).walls.find(w=>w.id===sel);}
 function commit(walls,msg){
  if(!verify(walls,floors[i])){status('Проверьте размеры: проём должен целиком помещаться в стене и не пересекать другие проёмы.');return false;}
  history[i].push(edits[i]);if(history[i].length>35)history[i].shift();
  edits[i]=JSON.stringify(walls)===JSON.stringify(floors[i].walls)?null:walls;
  future[i]=[];save();compact.setPage('main');lastHit=null;changed();status(msg+(persistent?'':' Копия сохранена только до закрытия страницы.'));return true;
 }
 function switchHistory(back){
  const source=(back?history:future)[i], target=(back?future:history)[i];if(!source.length)return;
  target.push(edits[i]);edits[i]=source.pop();pending=null;tool='pick';lastHit=null;save();changed();status(back?'Изменение отменено.':'Изменение возвращено.');
 }
 function mutate(fn,msg){const walls=clone(get(i+1).walls);fn(walls,walls.find(w=>w.id===sel));return commit(walls,msg);}
 function snap(p){
  let d=.27,q=null;
  for(const w of get(i+1).walls){if(tool==='pick'&&sel===w.id&&drag)continue;
   for(const pos of [w.a,w.b,nearest(p,w.a,w.b).p]){const n=dist(p,pos);if(n<d){d=n;q=[...pos];}}
  }
  return q?q.map(round):p.map(n=>round(Math.round(n*20)/20));
 }
 function inFloor(p){
  const floor=get(i+1);
  return floor.areas.some(a=>inside(p,a.polygon)||a.polygon.some((v,j)=>dist(p,nearest(p,v,a.polygon[(j+1)%a.polygon.length]).p)<=.11));
 }
 function wallIn(a,b){return Array.from({length:21},(_,j)=>j/20).every(t=>inFloor(a.map((x,k)=>x+(b[k]-x)*t)));}
 function select(id,hit=null){
  sel=id;pending=null;tool='pick';lastHit=hit;
  compact.setPage('main');
  const w=picked();
  changed();
  if(compact.narrow.matches&&w){
   const at=hit===null?null:w.openings.find(o=>hit>=o.offset&&hit<=o.offset+o.width);
   if(!at)$('openType').value='door';
   $('editOpening').value=at?.id||'';populateOpening();
   status('Стена '+($('editWall').selectedIndex)+' · '+digits(length(w)).replace('.',',')+' м · толщина '+digits(w.thickness*100).replace('.',',')+' см');
  }else status(id?'Стена выбрана.':'Коснитесь стены или добавьте новую.');
 }
 function coords(e){
  const m=map.getScreenCTM();if(!m)return null;
  const p=new DOMPoint(e.clientX,e.clientY).matrixTransform(m.inverse());return [p.x/100,p.y/100];
 }
 function pickAt(p){
  const m=map.getScreenCTM();let near=null,best=Infinity;
  for(const w of get(i+1).walls){
   const q=nearest(p,w.a,w.b);const d=dist(q.p,p),radius=Math.max(w.thickness/2+.055,compact.narrow.matches?Math.min(1,17/(100*Math.abs(m?.a||1))):Math.min(.46,13/(100*Math.abs(m?.a||1))));
   if(d<=radius&&d<best){best=d;near=w;}
  }
  return near;
 }
 function sync(){
  const all=get(i+1).walls,w=picked(), selected=$('editWall'), oldOpening=$('editOpening').value;
  selected.replaceChildren(new Option('Выберите стену…',''),...all.map((x,j)=>new Option((x.id.startsWith('new-')?'Новая стена ':'Стена ')+(j+1),x.id)));
  selected.value=w?.id??''; $('wallFields').hidden=!w; $('removeWall').disabled=!w;
  $('editUndo').disabled=!history[i].length;$('editRedo').disabled=!future[i].length;$('editReset').disabled=edits[i]===null;
  if(w){
   for(const [id,value] of [['wallT',w.thickness],['wallLength',length(w)],['wallAX',w.a[0]],['wallAZ',w.a[1]],['wallBX',w.b[0]],['wallBZ',w.b[1]]])$(id).value=digits(value);
  }
  const openings=$('editOpening');openings.replaceChildren(new Option('Добавить…',''),...(w?.openings??[]).map((o,j)=>new Option(types[o.type]+' '+(j+1),o.id)));
  if(w?.openings.some(o=>o.id===oldOpening))openings.value=oldOpening;
  compact.sync(w,tool);populateOpening();
  for(const b of panel.querySelectorAll('[data-edit-tool]'))b.setAttribute('aria-pressed',String(tool===b.dataset.editTool));
 }
 function populateOpening(){
  const w=picked(),o=w?.openings.find(o=>o.id===$('editOpening').value);
  if(o)$('openType').value=o.type;
  const t=$('openType').value;
  const gap=w?freeSpan(w,lastHit):null;
  $('openOffset').value=digits(o?.offset??gap?.offset??0);
  $('openW').value=digits(o?.width??gap?.width??.9);
  $('openH').value=digits(o?.height??(t==='window'?1.25:2.1));
  $('openBottom').value=digits(o?.bottom??(t==='window'?.9:0));
  $('removeOpening').disabled=!o;compact.opening();
  if(compact.narrow.matches){
   $('applyOpening').disabled=!!(!o&&gap?.full);
   if(compact.page==='holes'){
    $('editStatus').hidden=true;
    if(!o&&gap?.full)status('Нет свободного места. Выберите существующий элемент.');
   }
  }
  previewOpening();
 }
 let base=null, zoom=1, corner=[0,0], pinch=null, pan=null;
 const fingers=new Map();
 function previewOpening(){
  if(!svgLayer)return;
  svgLayer.querySelector('.ed-opening')?.remove();
  const w=picked();if(!w||compact.page!=='holes')return;
  const start=$('openOffset').valueAsNumber,end=start+$('openW').valueAsNumber;
  if(!valid(start,0,length(w))||!valid(end,start+.1,length(w)+.004))return;
  const at=d=>w.a.map((v,k)=>v+(w.b[k]-v)*d/length(w));
  const group=svgNode(svgLayer,'g',{class:'ed-opening'});
  edge(group,at(start),at(end),{stroke:'#246650','stroke-width':6,'vector-effect':'non-scaling-stroke'});
  svgNode(group,'circle',{cx:w.a[0]*100,cy:w.a[1]*100,r:4/Math.abs(map.getScreenCTM()?.a||1),fill:'#246650'});
 }
 function scaleMarks(){
  if(!svgLayer||!compact.narrow.matches)return;
  const scale=Math.abs(map.getScreenCTM()?.a||1);
  for(const circle of svgLayer.querySelectorAll('circle[data-edit-radius]'))circle.setAttribute('r',Number(circle.dataset.editRadius)/scale);
 }
 function setFrame(x,y,factor){
  if(!base)return;
  zoom=Math.min(5,Math.max(1,factor));
  corner=[x,y].map((v,k)=>Math.max(base[k],Math.min(base[k]+base[k+2]*(1-1/zoom),v)));
  map.setAttribute('viewBox',[...corner,base[2]/zoom,base[3]/zoom].join(' '));
  scaleMarks();$('editFit').disabled=zoom===1;
 }
 function fit(){if(base)setFrame(base[0],base[1],1);}
 function clearTouch(){
  drag?.line?.remove();drag=null;
  fingers.clear();pinch=pan=null;ignoreClick=false;
 }
 function resetFrame(){clearTouch();base=null;zoom=1;lastHit=null;}
 function screenPoint(p){return coords({clientX:p[0],clientY:p[1]});}
 function centered(point,anchor,factor){
  if(!base||!anchor)return;
  const pt=screenPoint(point);if(!pt)return;
  const z=Math.min(5,Math.max(1,factor));
  const center=corner.map((v,k)=>v+base[k+2]/zoom/2);
  const xy=center.map((v,k)=>anchor[k]*100-(pt[k]*100-v)*zoom/z-base[k+2]/z/2);
  setFrame(xy[0],xy[1],z);
 }
 function pair(){
  const [a,b]=fingers.values();return {mid:[(a[0]+b[0])/2,(a[1]+b[1])/2],distance:Math.max(1,dist(a,b))};
 }
 compact.narrow.addEventListener?.('change',()=>{
  resetFrame();compact.adapt();
  if(active){changed();status('Коснитесь стены или добавьте новую.');}
 });
 if(typeof ResizeObserver!=='undefined')new ResizeObserver(()=>{if(active){scaleMarks();previewOpening();}}).observe(map);
 function draw(){
  if(compact.narrow.matches){
   if(!base){base=map.getAttribute('viewBox').split(/[ ,]+/).map(Number);corner=base.slice(0,2);}
   setFrame(...corner,zoom);
  }
  sync();
  svgLayer=svgNode(map,'g',{'class':'edit-geometry','aria-hidden':'true','pointer-events':'none'});
  const w=picked(),radius=Math.max(15,Math.min(50,9/Math.abs(map.getScreenCTM()?.a||1)));
  if(w){
   edge(svgLayer,w.a,w.b,{stroke:'#ce8042','stroke-width':Math.max(9,w.thickness*100),'stroke-opacity':'.62'});
   for(const key of ['a','b']){
    const g={cx:w[key][0]*100,cy:w[key][1]*100,r:radius,'data-grip':key,'pointer-events':'all'};
    if(compact.narrow.matches)svgNode(svgLayer,'circle',{...g,'data-edit-radius':19,fill:'transparent'});
    svgNode(svgLayer,'circle',{...g,class:'edit-grip','data-edit-radius':8});
   }
  }
  if(pending)svgNode(svgLayer,'circle',{cx:pending[0]*100,cy:pending[1]*100,r:radius,class:'edit-start','data-edit-radius':8});
  scaleMarks();previewOpening();
 }
 function drawing(e){
  if(!active)return;
  if(ignoreClick){ignoreClick=false;return;}
  const p=coords(e);if(!p)return;
  if(compact.page!=='main'){openPage('main');return;}
  if(tool==='pick'){const w=pickAt(p);select(w?.id??'',w?nearest(p,w.a,w.b).t*length(w):null);return;}
  const q=snap(p);
  if(!inFloor(q)){status('Выберите точку внутри контура этажа.');return;}
  if(!pending){pending=q;changed();status('Отметьте второй конец стены.');return;}
  const a=pending,b=q;
  if(dist(a,b)<.2||!wallIn(a,b)){status('Стена должна быть длиннее 20 см и не выходить за контур этажа.');return;}
  if(get(i+1).walls.some(w=>(dist(a,w.a)<.08&&dist(b,w.b)<.08)||(dist(b,w.a)<.08&&dist(a,w.b)<.08))){status('Здесь уже есть стена.');return;}
  const id=uid('new');sel=id;pending=null;tool='pick';
  mutate(walls=>walls.push({id,a,b,thickness:.12,openings:[]}),'Стена добавлена. Можно посмотреть её в 3D.');
 }
 map.addEventListener('click',drawing);
 map.addEventListener('pointerdown',e=>{
  if(!active||e.button!==0)return;
  const here=[e.clientX,e.clientY];
  if(compact.narrow.matches){
   if(!fingers.size)ignoreClick=false;
   fingers.set(e.pointerId,here);map.setPointerCapture?.(e.pointerId);
   if(fingers.size>1){
    drag?.line?.remove();drag=null;pan=null;ignoreClick=true;
    const p=pair();pinch={zoom,distance:p.distance,anchor:screenPoint(p.mid)};return;
   }
   pan={start:here,anchor:screenPoint(here)};
  }
  const k=e.target.dataset?.grip;if(tool!=='pick'||!k||compact.page!=='main')return;
  drag={id:e.pointerId,k,p:null,start:here,line:edge(svgLayer,picked().a,picked().b,{stroke:'#ad5627','stroke-width':9,'stroke-dasharray':'22 12'})};
  map.setPointerCapture?.(e.pointerId);e.preventDefault();
 });
 map.addEventListener('pointermove',e=>{
  if(fingers.has(e.pointerId)){
   const here=[e.clientX,e.clientY];fingers.set(e.pointerId,here);
   if(pinch&&fingers.size>1){
    const p=pair();centered(p.mid,pinch.anchor,pinch.zoom*p.distance/pinch.distance);return;
   }
   if(!drag&&pan&&dist(here,pan.start)>6){
    ignoreClick=true;if(zoom>1)centered(here,pan.anchor,zoom);return;
   }
  }
  if(drag?.id!==e.pointerId)return;const p=coords(e);if(!p)return;
  if(!drag.p&&dist(drag.start,[e.clientX,e.clientY])<4)return;
  const q=snap(p);drag.p=q;drag.line.setAttribute(drag.k==='a'?'x1':'x2',q[0]*100);drag.line.setAttribute(drag.k==='a'?'y1':'y2',q[1]*100);
 });
 function endDrag(e){
  if(fingers.delete(e.pointerId)){
   pinch=null;pan=null;
   if(fingers.size===1){const [start]=fingers.values();pan={start,anchor:screenPoint(start)};}
   if(e.type==='pointercancel')ignoreClick=true;
  }
  if(drag?.id!==e.pointerId)return;
  const current=drag,w=picked();drag=null;current.line.remove();
  if(!w||!current.p||e.type==='pointercancel')return;
  ignoreClick=true;if(!compact.narrow.matches)setTimeout(()=>{ignoreClick=false;},0);
  const a=current.k==='a'?current.p:w.a,b=current.k==='b'?current.p:w.b;
  if(!wallIn(a,b)){status('Стена не должна выходить за контур этажа.');return;}
  mutate((_,wall)=>{wall.a=a;wall.b=b;},'Граница стены изменена.');
 }
 map.addEventListener('pointerup',endDrag);map.addEventListener('pointercancel',endDrag);
 map.addEventListener('lostpointercapture',e=>{if(fingers.has(e.pointerId)||drag?.id===e.pointerId)clearTouch();});
 window.addEventListener('blur',clearTouch);
 function openPage(page){
  compact.setPage(page);
  if(page==='main'){
   sync();
   if(tool==='draw')status(pending?'Отметьте второй конец стены.':'Отметьте первый конец новой стены.');
   else status(picked()?'Потяните за край стены или выберите действие.':'Коснитесь стены или добавьте новую.');
  }
  if(page==='holes')populateOpening();
  previewOpening();
 }
 panel.addEventListener('keydown',e=>{
  if(e.key==='Escape'&&compact.page!=='main'){e.stopPropagation();openPage('main');}
 });
 panel.addEventListener('click',e=>{
  const b=e.target.closest('button');if(!b)return;
  if(b.dataset.page){openPage(b.dataset.page);return;}
  if(b.id==='editFit'){fit();openPage('main');return;}
  if(b.dataset.editTool){
   tool=compact.narrow.matches&&tool==='draw'?'pick':b.dataset.editTool;pending=null;
   if(tool==='draw'){sel='';lastHit=null;}
   changed();status(tool==='draw'?'Отметьте первый конец новой стены.':'Выберите стену на плане.');return;
  }
  const w=picked();
  switch(b.id){
   case 'editView': view();return;
   case 'editUndo': switchHistory(true);return;
   case 'editRedo': switchHistory(false);return;
   case 'editReset': if(confirm('Удалить правки этого этажа и вернуть исходную планировку?')){sel='';tool='pick';pending=null;fit();commit(floors[i].walls,'Исходная планировка этажа восстановлена.');}return;
   case 'removeWall': if(w){const id=sel;sel='';mutate(walls=>walls.splice(walls.findIndex(x=>x.id===id),1),'Стена убрана. Действие можно отменить.');}return;
   case 'applyWall': {
    if(!w)return;const n=id=>$(id).valueAsNumber,thickness=n('wallT'),run=n('wallLength');
    let a=[n('wallAX'),n('wallAZ')], z=[n('wallBX'),n('wallBZ')];
    if(![...a,...z,thickness,run].every(Number.isFinite)){status('Заполните все размеры стены.');return;}
    if([...a,...z].every((v,k)=>Math.abs(v-[...w.a,...w.b][k])<.001)&&Math.abs(length(w)-run)>.001){
     const old=length(w);z=w.b.map((v,k)=>round(a[k]+(v-w.a[k])*run/old));
    }
    if(!valid(dist(a,z),.2,38)||!valid(thickness,.03,1.3)||!wallIn(a,z)){status('Проверьте длину, расположение и толщину стены от 0,03 до 1,30 м.');return;}
    mutate((_,wall)=>{wall.thickness=thickness;wall.a=a;wall.b=z;},'Размеры стены обновлены.');return;
   }
   case 'applyOpening': {
    if(!w)return;const id=$('editOpening').value||uid('hole'),t=$('openType').value;
    const o={id,type:t,offset:$('openOffset').valueAsNumber,width:$('openW').valueAsNumber,height:$('openH').valueAsNumber,bottom:t==='window'?$('openBottom').valueAsNumber:0};
    if(mutate((_,wall)=>{wall.openings=wall.openings.filter(x=>x.id!==id);wall.openings.push(o);},'Элемент «'+types[t].toLowerCase()+'» сохранён на плане.')){
     $('editOpening').value=id;populateOpening();
    }return;
   }
   case 'removeOpening': if(w&&$('editOpening').value)mutate((_,wall)=>{wall.openings=wall.openings.filter(o=>o.id!==$('editOpening').value);},'Проём убран.');return;
  }
 });
 $('editWall').addEventListener('change',()=>select($('editWall').value));
 $('editOpening').addEventListener('change',populateOpening);
 for(const field of ['openW','openOffset'])$(field).addEventListener('input',previewOpening);
 $('openType').addEventListener('change',()=>{
  const windowType=$('openType').value==='window';
  $('openH').value=windowType?'1.25':'2.1';$('openBottom').value=windowType?'0.9':'0';
  compact.opening();previewOpening();
 });
 return {get,draw,has:j=>edits[level(j)]!==null,set(j,on){
  if(i!==level(j)||!on||!active){sel='';pending=null;tool='pick';resetFrame();compact.setPage('main');}
  i=level(j);active=on;panel.hidden=!on;
  if(on)status(compact.narrow.matches?'Коснитесь стены. Два пальца меняют масштаб.':'Выберите стену или начните рисовать новую.');
 }};
}
