const KEY='f20-v4-visitor-layout-v1', NS='http://www.w3.org/2000/svg';
// Wall data are plain JSON; older WebViews need not support structuredClone.
const clone=value=>typeof structuredClone==='function'?structuredClone(value):JSON.parse(JSON.stringify(value));
const length=w=>Math.hypot(w.b[0]-w.a[0],w.b[1]-w.a[1]);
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
   if(!o||!Object.prototype.hasOwnProperty.call(types,o.type)||typeof o.id!=='string'||!/^[-\w]{1,70}$/.test(o.id)||ids.has(o.id)||!valid(o.offset,Math.max(0,stop),length(w))||!valid(o.width,.1,length(w)-o.offset+.004)||!valid(o.bottom,0,floor.height)||!valid(o.height,.1,floor.height-o.bottom+.004))return false;
   ids.add(o.id);stop=o.offset+o.width-.003;
  }
 }
 return true;
}
// Only collinear spans count: a shared endpoint, a crossing or a T is valid.
// A small alignment tolerance covers the millimetre offsets in the source plan.
function overlap(a,b){
 const dx=a.b[0]-a.a[0],dz=a.b[1]-a.a[1],run=length(a);
 if(run<.2-1e-8)return 0;
 const lineDist=p=>Math.abs((p[0]-a.a[0])*dz-(p[1]-a.a[1])*dx)/run;
 if(lineDist(b.a)>.011||lineDist(b.b)>.011)return 0;
 const project=p=>((p[0]-a.a[0])*dx+(p[1]-a.a[1])*dz)/run;
 const l=project(b.a),r=project(b.b);
 return Math.max(0,Math.min(run,Math.max(l,r))-Math.max(0,Math.min(l,r)));
}
function newOverlap(walls,before){
 const previous=new Map(before.map(w=>[w.id,w]));
 for(const w of walls){
  const was=previous.get(w.id);
  if(was&&dist(w.a,was.a)<1e-8&&dist(w.b,was.b)<1e-8)continue;
  for(const other of walls){
   if(other===w)continue;
   const shared=overlap(w,other);
   if(shared>.002&&(!was||shared>overlap(was,other)+.0001))return true;
  }
 }
 return false;
}
function readEdits(raw,floors){
 if(!raw)return [null,null];
 if(raw.length>=220000)throw new Error('Stored layout is too large');
 const data=JSON.parse(raw);
 if(!Array.isArray(data)||data.length!==2)throw new Error('Unknown layout');
 return data.map((w,j)=>verify(w,floors[j])?w:null);
}
const digits=n=>Number(n.toFixed(3)).toString();
const compactScreen='(max-width:820px), (pointer:coarse) and (max-width:1100px)';

// Place a new element only in the bay the visitor touched. A tap inside an
// existing door/window must never silently move a new one across the room.
function freeSpan(w,at){
 let start=0;
 const L=length(w);
 for(const o of [...w.openings].sort((a,b)=>a.offset-b.offset).concat({offset:L,width:0})){
  if(at>=start&&at<=o.offset){
   const width=round(Math.min(.9,o.offset-start));
   if(width<.1)return null;
   return {width,offset:round(Math.max(start,Math.min(o.offset-width,at-width/2)))};
  }
  start=o.offset+o.width;
 }
 return null;
}
const pointAt=(w,offset)=>w.a.map((v,k)=>v+(w.b[k]-v)*offset/length(w));
const display=v=>digits(v).replace('.',',');
const coordIds=['wallAX','wallAZ','wallBX','wallBZ'];
const fitHint='Нажмите на стену, дверь, окно или проём.';
const rulerHint='Укажите первую точку на плане.';
// Subpixel transforms may put a half-centimetre just below the rounding boundary.
const meters=(a,b)=>(Math.round(dist(a,b)*100+1e-8)/100).toFixed(2).replace('.',',')+' м';

export function makeEditor({floors,map,panel,changed,view}){
 let edits=[null,null], history=[[],[]], future=[[],[]], i=0, active=false;
 let tool='pick', sel='', hole='', pending=null, svgLayer=null, drag=null, ignoreClick=false;
 let measurePoints=[], measureTap=null;
 let base=null, zoom=1, corner=[0,0], pinch=null, pan=null;
 const fingers=new Map(), narrow=matchMedia(compactScreen);
 const $=id=>panel.querySelector('#'+id);
 const field=id=>$(id).valueAsNumber;
 const scale=()=>Math.abs(map.getScreenCTM()?.a||1);
 const status=(s,error=false)=>{
  const label=$('editStatus');
  label.dataset.error=String(error||!!warning[i]);
  label.textContent=warning[i]?s+' '+warning[i]:s;
  if(error)panel.scrollTop=0;
  label.hidden=false;
 };
 const reject=reason=>status(reason,true);
 const level=j=>j-1;
 // Each tab edits an immutable per-floor snapshot. Never replace a newer
 // version of the same floor or write a stale copy of the other floor.
 const warning=['',''];
 const temporary='Правки доступны только до перезагрузки.';
 try{edits=readEdits(localStorage.getItem(KEY),floors);}
 catch{warning.fill(temporary);}
 const saved=edits.map(w=>JSON.stringify(w));
 function get(j){
  const k=level(j);return edits[k]===null?floors[k]:{...floors[k],walls:edits[k],finishBaseWalls:floors[k].walls};
 }
 function save(){
  try{
   const fresh=readEdits(localStorage.getItem(KEY),floors);
   const external=JSON.stringify(fresh[i]),ours=JSON.stringify(edits[i]);
   if(external!==saved[i]&&external!==ours){
    warning[i]='Этаж изменён в другой вкладке. Ваш вариант остаётся здесь до перезагрузки.';
    return;
   }
   fresh[i]=edits[i];
   const raw=JSON.stringify(fresh);
   if(raw.length>=220000)throw new Error('Layout is too large');
   localStorage.setItem(KEY,raw);
   saved[i]=ours;warning[i]='';
  }catch{warning[i]=temporary;}
 }

 function picked(){return get(i+1).walls.find(w=>w.id===sel);}
 function cut(w=picked()){return w?.openings.find(o=>o.id===hole);}
 function menu(on){
  $('editAdd').setAttribute('aria-expanded',String(on));
  $('addMenu').hidden=!on;
  panel.dataset.menu=on?'open':'closed';
 }
 function resetChoice(wall='',opening=''){
  sel=wall;hole=opening;pending=null;tool='pick';
  measurePoints=[];measureTap=null;
  $('wallCoords').open=false;
  menu(false);
 }
 function commit(walls,msg,selection){
  if(!verify(walls,floors[i])){reject('Проверьте размеры и положение проёмов. Они не должны пересекаться или выходить за стену.');return false;}
  if(selection)resetChoice(...selection);
  const next=JSON.stringify(walls);
  if(next!==JSON.stringify(get(i+1).walls)){
   history[i].push(edits[i]);if(history[i].length>35)history[i].shift();
   edits[i]=next===JSON.stringify(floors[i].walls)?null:walls;
   future[i]=[];save();
  }
  changed();status(msg);return true;
 }
 function switchHistory(back){
  if(tool==='measure')return;
  const source=(back?history:future)[i], target=(back?future:history)[i];if(!source.length)return;
  target.push(edits[i]);edits[i]=source.pop();
  const w=picked();resetChoice(w?.id,cut(w)?.id);
  save();changed();status(back?'Изменение отменено.':'Изменение возвращено.');
 }
 function mutate(fn,msg,selection){
  const before=get(i+1).walls,walls=clone(before);
  fn(walls,walls.find(w=>w.id===sel));
  if(newOverlap(walls,before)){reject('Здесь уже есть стена. Измените длину или положение.');return false;}
  return commit(walls,msg,selection);
 }
 function snap(p){
  let d=.27,q=null;
  for(const w of get(i+1).walls){
   if(sel===w.id&&drag)continue;
   for(const pos of [w.a,w.b,nearest(p,w.a,w.b).p]){const n=dist(p,pos);if(n<d){d=n;q=[...pos];}}
  }
  if(q)return q.map(round);
  const snapped=p.map(n=>round(Math.round(n*20)/20));
  // A small screen-space lock helps a finger draw straight lines.
  if(pending&&dist(p,pending)>.2){
   const axis=Math.abs(p[0]-pending[0])<Math.abs(p[1]-pending[1])?0:1;
   if(Math.abs(p[axis]-pending[axis])<Math.min(.13,4/(100*scale())))snapped[axis]=pending[axis];
  }
  return snapped;
 }
 function inFloor(p){
  const floor=get(i+1);
  return floor.areas.some(a=>inside(p,a.polygon)||a.polygon.some((v,j)=>dist(p,nearest(p,v,a.polygon[(j+1)%a.polygon.length]).p)<=.11));
 }
 function wallIn(a,b){return Array.from({length:21},(_,j)=>j/20).every(t=>inFloor(a.map((x,k)=>x+(b[k]-x)*t)));}
 function select(id='',opening=''){
  resetChoice(id,opening);
  const w=picked(),o=cut(w);
  changed();
  if(o)status(types[o.type]+'. Точка отмечает начало стены.');
  else status(w?'Стена. Тяните за середину или за концы.':fitHint);
 }
 function coords(e){
  const m=map.getScreenCTM();if(!m)return null;
  const p=new DOMPoint(e.clientX,e.clientY).matrixTransform(m.inverse());return [p.x/100,p.y/100];
 }
 function pickAt(p,touch=false){
  const finger=touch||narrow.matches;
  const radius=Math.min(finger?1.35:.46,(finger?17:10)/(100*scale()));
  let hit=null,best=Infinity;
  // Hit-testing is in screen pixels and uses the nearest axis. The larger
  // invisible touch area does not change any wall or opening dimensions.
  for(const w of get(i+1).walls){
   const q=nearest(p,w.a,w.b), d=dist(q.p,p);
   if(d>Math.max(w.thickness/2+.055,radius)||d>=best)continue;
   best=d;
   const at=q.t*length(w);
   const o=w.openings.find(x=>at>=x.offset&&at<=x.offset+x.width);
   hit={w,at,o};
  }
  return hit;
 }
 function windowField(){
  $('openBottom').closest('label').hidden=$('openType').value!=='window';
 }
 function sync(){
  const w=picked(),o=cut(w), adding=tool!=='pick', measuring=tool==='measure';
  panel.dataset.mode=measuring?'measure':adding?'adding':o?'hole':w?'wall':'idle';
  panel.dataset.tool=tool;
  $('editRuler').setAttribute('aria-pressed',String(measuring));
  $('wallFields').hidden=!w||!!o||adding;
  $('openingFields').hidden=!o||adding;
  $('editCancel').hidden=!adding&&!w;
  const cancel=measuring?'Закрыть линейку':adding?'Отменить добавление':'Снять выделение';
  $('editCancel').title=cancel;$('editCancel').setAttribute('aria-label',cancel);
  $('editUndo').disabled=measuring||!history[i].length;$('editRedo').disabled=measuring||!future[i].length;
  $('editReset').disabled=measuring||edits[i]===null;
  if(o){
   $('openType').value=o.type;
   $('openW').value=digits(o.width);$('openH').value=digits(o.height);
   $('openOffset').value=digits(o.offset);$('openBottom').value=digits(o.bottom);
   windowField();
  }else if(w){
   $('wallT').value=digits(w.thickness);$('wallLength').value=digits(length(w));
   coordIds.forEach((id,k)=>$(id).value=digits([...w.a,...w.b][k]));
  }
  for(const b of panel.querySelectorAll('[data-edit-tool]'))b.setAttribute('aria-pressed',String(tool===b.dataset.editTool));
 }
 function previewOpening(){
  if(!svgLayer)return;
  svgLayer.querySelector('.ed-opening')?.remove();
  const w=picked(),o=cut(w);if(!o)return;
  const start=field('openOffset'),end=start+field('openW');
  const ok=valid(start,0,length(w))&&valid(end,start+.1,length(w)+.004);
  const group=svgNode(svgLayer,'g',{class:'ed-opening'});
  edge(group,w.a,w.b,{stroke:'#ce8042','stroke-width':3,'stroke-opacity':'.62','vector-effect':'non-scaling-stroke'});
  edge(group,pointAt(w,ok?start:o.offset),pointAt(w,ok?end:o.offset+o.width),{stroke:ok?'#bd592c':'#ac3723','stroke-width':7,'vector-effect':'non-scaling-stroke'});
  svgNode(group,'circle',{cx:w.a[0]*100,cy:w.a[1]*100,'data-edit-radius':4,r:4/scale(),fill:'#bd592c'});
 }
 // Measurements live only on this drawing, in metres. Never snap to wall
 // axes or round the endpoints: one can measure between two inside faces.
 function renderMeasure(preview){
  if(!svgLayer||tool!=='measure')return;
  const [a,b=preview]=measurePoints;
  if(!a)return;
  const s=scale();
  svgLayer.querySelector('.ed-ruler')?.remove();
  const g=svgNode(svgLayer,'g',{id:'measureOverlay',class:'ed-ruler'});
  const ink='#a84d24',paper='#fffdf5';
  if(b&&dist(a,b)>=.005){
   const line={'vector-effect':'non-scaling-stroke','stroke-linecap':'round'};
   if(preview)line['stroke-dasharray']='6 5';
   edge(g,a,b,{...line,stroke:paper,'stroke-width':5});
   edge(g,a,b,{...line,stroke:ink,'stroke-width':2.5});
   // Offset the badge normal to the segment. Flip it near an edge, keep
   // its type and the two handles at a constant size when pinching.
   const run=dist(a,b),nx=(b[1]-a[1])/run,ny=(a[0]-b[0])/run;
   const offset=42*Math.abs(nx)+14*Math.abs(ny)+8;
   const mx=(a[0]+b[0])*50,my=(a[1]+b[1])*50;
   const x=(mx-corner[0])*s,y=(my-corner[1])*s;
   const width=base[2]*s/zoom,height=base[3]*s/zoom;
   const bound=(v,r,max)=>Math.max(r,Math.min(v,max-r));
   const label=sign=>[x+sign*nx*offset,y+sign*ny*offset];
   let [cx,cy]=label(1);
   if(cx<42||cx>width-42||cy<14||cy>height-14)[cx,cy]=label(-1);
   const tx=corner[0]+bound(cx,42,width)/s,ty=corner[1]+bound(cy,14,height)/s;
   const badge=svgNode(g,'g',{transform:'translate('+tx+' '+ty+') scale('+1/s+')'});
   svgNode(badge,'rect',{x:-40,y:-13,width:80,height:26,rx:5,fill:'#19392f',stroke:paper,'stroke-width':1.5});
   svgNode(badge,'text',{y:5,'text-anchor':'middle',fill:paper,'font-size':15,'font-weight':600}).textContent=meters(a,b);
  }
  for(const p of measurePoints)svgNode(g,'circle',{cx:p[0]*100,cy:p[1]*100,r:5/s,fill:ink,stroke:paper,'stroke-width':2/s});
 }
 function measure(p){
  if(measurePoints.length!==1)measurePoints=[p];
  else if(dist(measurePoints[0],p)<.005){status('Укажите другую точку на плане.');return;}
  else measurePoints.push(p);
  renderMeasure();
  status(measurePoints.length===1?'Укажите вторую точку на плане.':'По схеме: '+meters(...measurePoints)+'.');
 }
 function scaleMarks(){
  if(!svgLayer)return;
  const s=scale();
  for(const c of svgLayer.querySelectorAll('circle[data-edit-radius]')){
   // Keep endpoint grips spaced on short spans at small zoom levels.
   const radius=Number(c.dataset.editRadius);
   const cap=Number(c.dataset.radiusCap)||Infinity;
   c.setAttribute('r',Math.min(radius/s,Math.max(3/s,cap)));
  }
  renderMeasure();
 }

 function setFrame(x,y,factor){
  if(!base)return;
  zoom=Math.min(5,Math.max(1,factor));
  corner=[x,y].map((v,k)=>Math.max(base[k],Math.min(base[k]+base[k+2]*(1-1/zoom),v)));
  map.setAttribute('viewBox',[...corner,base[2]/zoom,base[3]/zoom].join(' '));
  scaleMarks();$('editFit').disabled=$('editFit').hidden=zoom===1;
 }
 function fit(){if(base)setFrame(base[0],base[1],1);}
 function clearTouch(){
  drag?.line?.remove();drag=null;
  fingers.clear();pinch=pan=null;measureTap=null;ignoreClick=false;
 }
 function resetFrame(){clearTouch();base=null;zoom=1;}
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
 if(typeof ResizeObserver!=='undefined')new ResizeObserver(()=>{if(active)scaleMarks();}).observe(map);
 function draw(){
  sync();
  if(!base){base=map.getAttribute('viewBox').split(/[ ,]+/).map(Number);corner=base.slice(0,2);}
  setFrame(...corner,zoom);
  map.firstElementChild?.setAttribute('cursor','inherit');
  svgLayer=svgNode(map,'g',{'class':'edit-geometry','aria-hidden':'true','pointer-events':'none'});
  const w=picked();
  // Plain openings look like whitespace on the unedited plan. In edit mode
  // only, give them a discreet dashed trace so they can be tapped directly.
  for(const wall of get(i+1).walls){
   for(const o of wall.openings)if(o.type==='opening'){
    edge(svgLayer,pointAt(wall,o.offset),pointAt(wall,o.offset+o.width),{stroke:'#537c6e','stroke-width':2,'stroke-dasharray':'4 3','vector-effect':'non-scaling-stroke'});
   }
  }
  if(w&&!hole){
   edge(svgLayer,w.a,w.b,{stroke:'#ce8042','stroke-width':Math.max(9,w.thickness*100),'stroke-opacity':'.62'});
   edge(svgLayer,w.a,w.b,{stroke:'#bd592c','stroke-width':2,'vector-effect':'non-scaling-stroke'});
   for(const key of ['a','b','move']){
    const p=key==='move'?pointAt(w,length(w)/2):w[key];
    const g={cx:p[0]*100,cy:p[1]*100,'data-grip':key,'pointer-events':'all',class:'edit-grip','data-edit-radius':key==='move'?6:7,'data-radius-cap':length(w)*19};
    svgNode(svgLayer,'circle',g);
    if(key==='move')svgNode(svgLayer,'circle',{cx:p[0]*100,cy:p[1]*100,'data-edit-radius':2,fill:'#984f2b'});
   }
  }
  if(pending)svgNode(svgLayer,'circle',{cx:pending[0]*100,cy:pending[1]*100,class:'edit-start','data-edit-radius':7});
  scaleMarks();previewOpening();
 }
 function addCut(hit){
  if(!hit){reject('Нажмите на свободный участок стены.');return;}
  const {w,at,o}=hit;
  const gap=o?null:freeSpan(w,at);
  if(!gap){reject('Это место занято. Нажмите на свободный участок стены.');return;}
  const id=uid('hole'), windowType=tool==='window';
  const opening={id,type:tool,...gap,height:windowType?1.25:2.1,bottom:windowType?.9:0};
  mutate(walls=>walls.find(wall=>wall.id===w.id).openings.push(opening),
   types[tool]+': '+display(gap.width)+' м. Уточните размеры, если нужно.',[w.id,id]);
 }
 function drawing(e){
  if(!active)return;
  if(ignoreClick){if(tool!=='measure')ignoreClick=false;return;}
  if(!$('addMenu').hidden){menu(false);return;}
  const p=measureTap||coords(e);measureTap=null;if(!p)return;
  if(tool==='measure'){measure(p);return;}
  if(tool!=='draw'){
   const hit=pickAt(p,e.pointerType==='touch');
   if(tool==='pick')select(hit?.w.id,hit?.o?.id);
   else addCut(hit);
   return;
  }
  const q=snap(p);
  if(!inFloor(q)){reject('Выберите точку внутри контура этажа.');return;}
  if(!pending){pending=q;changed();status('Отметьте второй конец стены.');return;}
  const a=pending,b=q;
  if(!valid(dist(a,b),.2,38)||!wallIn(a,b)){reject('Стена должна быть не короче 20 см и не выходить за контур этажа.');return;}
  if(get(i+1).walls.some(w=>(dist(a,w.a)<.08&&dist(b,w.b)<.08)||(dist(b,w.a)<.08&&dist(a,w.b)<.08))){reject('Здесь уже есть стена.');return;}
  const id=uid('new');
  mutate(walls=>walls.push({id,a,b,thickness:.12,openings:[]}),'Стена добавлена. Уточните длину и толщину.',[id]);
 }
 map.addEventListener('click',drawing);
 // The whole selected span can be dragged, not just its middle marker. A
 // stationary tap on the same span still selects a door or window beneath.
 function gripAt(e,p,w){
  if(e.target.dataset?.grip)return e.target.dataset.grip;
  const finger=e.pointerType==='touch'||narrow.matches;
  const radius=(finger?17:10)/(100*scale());
  const near=nearest(p,w.a,w.b);
  const a=dist(p,w.a),b=dist(p,w.b);
  if(Math.min(a,b)<radius&&(near.t<.25||near.t>.75))return a<b?'a':'b';
  if(dist(near.p,p)<=Math.max(w.thickness/2,radius)&&pickAt(p,finger)?.w.id===w.id)return 'move';
  return null;
 }
 map.addEventListener('pointerdown',e=>{
  if(!active||e.button!==0)return;
  measureTap=null;
  const here=[e.clientX,e.clientY];
  if(!fingers.size)ignoreClick=false;
  fingers.set(e.pointerId,here);map.setPointerCapture?.(e.pointerId);
  if(fingers.size>1){
   drag?.line?.remove();drag=null;pan=null;ignoreClick=true;
   const p=pair();pinch={zoom,distance:p.distance,anchor:screenPoint(p.mid)};return;
  }
  const anchor=screenPoint(here);
  pan={start:here,anchor};
  const w=picked();if(!anchor||!w||hole||tool!=='pick'||!$('addMenu').hidden)return;
  const k=gripAt(e,anchor,w);if(!k)return;
  drag={id:e.pointerId,k,anchor,start:here,line:null};
 });
 map.addEventListener('pointermove',e=>{
  if(!active)return;
  const here=[e.clientX,e.clientY];
  if(fingers.has(e.pointerId)){
   fingers.set(e.pointerId,here);
   if(pinch&&fingers.size>1){
    const p=pair();centered(p.mid,pinch.anchor,pinch.zoom*p.distance/pinch.distance);return;
   }
   if(!drag&&pan&&dist(here,pan.start)>6){
    ignoreClick=true;if(zoom>1)centered(here,pan.anchor,zoom);return;
   }
  }
  if(drag?.id!==e.pointerId){
   if(measurePoints.length===1&&!pinch&&!pan&&e.pointerType==='mouse')renderMeasure(coords(e));
   if(pending&&!pinch&&!pan&&e.pointerType==='mouse'){
    const p=coords(e);if(!p)return;
    svgLayer.querySelector('.ed-ghost')?.remove();
    edge(svgLayer,pending,snap(p),{class:'ed-ghost',stroke:'#ad5627','stroke-width':3,'stroke-dasharray':'6 5','vector-effect':'non-scaling-stroke'});
   }
   return;
  }
  const p=coords(e),w=picked();if(!p||!w)return;
  if(!drag.line&&dist(drag.start,here)<(e.pointerType==='touch'?7:4))return;
  ignoreClick=true;
  const delta=p.map((n,k)=>n-drag.anchor[k]);
  if(drag.k==='move'){
   const shift=point=>point.map((v,k)=>v+round(Math.round(delta[k]*20)/20));
   drag.a=shift(w.a);drag.b=shift(w.b);
  }else{
   // Use movement relative to the grip, so a finger slightly off its centre
   // never causes the wall to jump when the first move event arrives.
   const q=snap(w[drag.k].map((v,k)=>v+delta[k]));
   drag.a=drag.k==='a'?q:w.a;drag.b=drag.k==='b'?q:w.b;
  }
  drag.line?.remove();
  drag.line=edge(svgLayer,drag.a,drag.b,{stroke:'#ad5627','stroke-width':4,'stroke-dasharray':'9 4','vector-effect':'non-scaling-stroke'});
 });
 map.addEventListener('pointerleave',()=>{
  svgLayer?.querySelector('.ed-ghost')?.remove();
  if(measurePoints.length===1)renderMeasure();
 });
 function endDrag(e){
  if(fingers.delete(e.pointerId)){
   // click coordinates can be integer CSS pixels even for subpixel taps.
   if(tool==='measure'&&!ignoreClick&&e.type==='pointerup'&&!fingers.size)measureTap=coords(e);
   pinch=null;pan=null;
   if(fingers.size===1){const [start]=fingers.values();pan={start,anchor:screenPoint(start)};}
   if(e.type==='pointercancel')ignoreClick=true;
  }
  if(drag?.id!==e.pointerId)return;
  const {line,a,b,k}=drag;drag=null;line?.remove();
  if(!picked()||!line||e.type==='pointercancel')return;
  ignoreClick=true;
  if(!valid(dist(a,b),.2,38)||!wallIn(a,b)){reject('Проверьте границы: не короче 20 см и внутри этажа.');return;}
  mutate((_,wall)=>{wall.a=a;wall.b=b;},k==='move'?'Стена перемещена.':'Граница стены изменена.');
 }
 map.addEventListener('pointerup',endDrag);map.addEventListener('pointercancel',endDrag);
 map.addEventListener('lostpointercapture',e=>{if(fingers.has(e.pointerId)||drag?.id===e.pointerId)clearTouch();});
 window.addEventListener('blur',clearTouch);

 function applyWall(){
  const w=picked();if(!w||hole)return;
  const thickness=field('wallT'),run=field('wallLength');
  const original=[...w.a,...w.b];
  // Retain original sub-millimetre coordinates for fields not touched.
  const values=coordIds.map((id,k)=>field(id)===round(original[k])?original[k]:field(id));
  if(![...values,thickness,run].every(Number.isFinite)){reject('Заполните все размеры стены.');return;}
  if(!valid(run,.2,38)){reject('Длина стены должна быть от 0,20 до 38 м.');return;}
  if(!valid(thickness,.03,1.3)){reject('Толщина стены должна быть от 0,03 до 1,30 м.');return;}
  const a=values.slice(0,2);let b=values.slice(2);
  if(run!==round(length(w))&&run!==round(dist(a,b))){
   if(dist(a,b)<.001){reject('Начало и конец стены должны различаться.');return;}
   b=pointAt({a,b},run).map(round);
  }
  if(!valid(dist(a,b),.2,38)||((dist(a,w.a)||dist(b,w.b))&&!wallIn(a,b))){
   reject('Проверьте координаты: стена должна оставаться внутри этажа и быть не короче 20 см.');return;
  }
  mutate((_,wall)=>{wall.thickness=thickness;wall.a=a;wall.b=b;},'Размеры стены обновлены.');
 }
 function applyOpening(){
  const w=picked(),o=cut(w);if(!o)return;
  const type=$('openType').value;
  const offset=field('openOffset'), width=field('openW'), height=field('openH'), bottom=type==='window'?field('openBottom'):0;
  if(!valid(width,.1,length(w))||!valid(offset,0,length(w)-width+.001)){
   reject('Ширина от 0,1 м. Проверьте отступ: элемент должен помещаться в стене.');return;
  }
  if(!valid(bottom,0,floors[i].height)||!valid(height,.1,floors[i].height-bottom+.001)){
   reject('Проверьте высоту и отступ от пола. До потолка '+display(floors[i].height)+' м.');return;
  }
  if(w.openings.some(other=>other.id!==o.id&&offset<other.offset+other.width-.001&&offset+width>other.offset+.001)){
   reject('Здесь уже есть другой элемент. Измените отступ или ширину.');return;
  }
  mutate((_,wall)=>Object.assign(cut(wall),{type,offset,width,height,bottom}),types[type]+': изменения сохранены.');
 }
 function removeSelected(){
  const id=hole||sel;
  if(!id)return;
  if(hole)mutate((_,wall)=>{wall.openings=wall.openings.filter(o=>o.id!==id);},'Элемент убран. Стена сохранена.',[sel]);
  else mutate(walls=>walls.splice(walls.findIndex(x=>x.id===id),1),'Стена убрана. Действие можно отменить.',[]);
 }
 function begin(next){
  resetChoice();tool=next;
  changed();
  status(tool==='measure'?rulerHint:tool==='draw'?'Отметьте первый конец новой стены.':types[tool]+': нажмите на нужное место в стене.');
 }
 window.addEventListener('keydown',e=>{
  if(!active||e.defaultPrevented)return;
  const typing=e.target.matches?.('input,textarea,select,[contenteditable]');
  if(e.key==='Escape'){
   if(!$('addMenu').hidden){menu(false);$('editAdd').focus({preventScroll:true});}
   else if(drag){clearTouch();ignoreClick=true;}
   else if(sel||tool!=='pick'){select();map.focus({preventScroll:true});}
   else return;
  }else if(e.key==='Enter'&&e.target.matches?.('input')&&panel.contains(e.target)){
   if(hole)applyOpening();else applyWall();
  }else if(typing)return;
  else if((e.ctrlKey||e.metaKey)&&e.code==='KeyZ'){switchHistory(!e.shiftKey);}
  else if(e.key==='Delete'&&sel&&!e.repeat)removeSelected();
  else if(e.target===map&&tool==='pick'&&['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key)){
   // Keyboard users can move between elements without a visual wall list.
   const all=get(i+1).walls.flatMap(w=>[[w.id,''],...w.openings.map(o=>[w.id,o.id])]);
   if(!all.length)return;
   const prev=e.key==='ArrowLeft'||e.key==='ArrowUp';
   const index=all.findIndex(([id,o])=>id===sel&&o===hole);
   const j=index<0?(prev?all.length-1:0):(index+(prev?-1:1)+all.length)%all.length;
   select(...all[j]);
   const w=picked(),o=cut(w);
   status(o?types[o.type]+', ширина '+display(o.width)+' м.':'Стена, длина '+display(length(w))+' м, толщина '+display(w.thickness*100)+' см.');
  }else return;
  e.preventDefault();
 });
 document.addEventListener('click',e=>{
  if(active&&!$('addMenu').hidden&&!panel.contains(e.target))menu(false);
 });
 panel.addEventListener('click',e=>{
  const b=e.target.closest('button');if(!b)return;
  if(b.id==='editAdd'){menu($('addMenu').hidden);return;}
  menu(false);
  if(b.dataset.editTool){begin(b.dataset.editTool);return;}
  switch(b.id){
   case 'editRuler':clearTouch();if(tool==='measure')select();else begin('measure');return;
   case 'editFit':fit();return;
   case 'editCancel':clearTouch();select();return;
   case 'selectWall':select(sel);return;
   case 'editView':view();return;
   case 'editUndo':switchHistory(true);return;
   case 'editRedo':switchHistory(false);return;
   case 'editReset':if(confirm('Удалить правки этого этажа и вернуть исходную планировку?')){
    fit();commit(floors[i].walls,'Исходная планировка этажа восстановлена.',[]);
   }return;
   case 'removeWall':case 'removeOpening':removeSelected();return;
   case 'applyWall':applyWall();return;
   case 'applyOpening':applyOpening();return;
  }
 });
 for(const id of coordIds)$(id).addEventListener('input',()=>{
  const values=coordIds.map(field);
  if(values.every(Number.isFinite))$('wallLength').value=digits(dist(values.slice(0,2),values.slice(2)));
 });
 for(const id of ['openW','openOffset'])$(id).addEventListener('input',previewOpening);
 $('openType').addEventListener('change',()=>{
  const windowType=$('openType').value==='window';
  $('openH').value=windowType?'1.25':'2.1';$('openBottom').value=windowType?'0.9':'0';
  windowField();previewOpening();
 });
 return {get,draw,has:j=>edits[level(j)]!==null,set(j,on){
  const reset=i!==level(j)||!on||!active;
  if(reset){
   const keepRuler=on&&active&&tool==='measure';
   resetChoice();resetFrame();
   if(keepRuler)tool='measure';
   if(on)map.setAttribute('tabindex','0');else map.removeAttribute('tabindex');
  }
  i=level(j);active=on;panel.hidden=!on;
  if(on&&reset)status(tool==='measure'?rulerHint:fitHint);
 }};
}
