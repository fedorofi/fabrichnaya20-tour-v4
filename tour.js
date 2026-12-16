import floors from './model.js?v=4.2';
import {mountPlan} from './public-plan.js?v=4.10';

const $=id=>document.getElementById(id);
const map=$('map'),walkBtn=$('walkBtn'),planBtn=$('planBtn'),place=$('placeLabel'),hint=$('hint');
const guide=$('guideNext'),retry=$('walkRetry'),fallback=$('fallbackMedia');
const coarse=matchMedia('(pointer:coarse),(max-width:820px)');
const entryPoints={
  1:[[6.96,1.40,-Math.PI/2,-.075],[7.12,1.40,-Math.PI/2,-.075]],
  // On the landing, looking through the hallway door, not down the stairs.
  2:[[4.74,.94,-2.14,-.12],[4.45,1.07,-2.14,-.12],[4.62,.70,-2.4,-.12]]
};
const balconyView=[-3.04,14.54,-2.36,-.155];
const yawByRoom={15:4.84,19:6.15,20:1.44,21:6.15,23:4.45,24:3.14,25:3.14,27:0,30:0,74:-1.67,82:3.14,91:0,92:1.31,93:0,94:-1.92};
const movementKey=e=>/^Key[WASD]$/.test(e.code||'')?e.code.slice(3).toLowerCase():e.key.toLowerCase();
const directions=new Set(['w','a','s','d','arrowup','arrowdown','arrowleft','arrowright']);
const held=new Set();
let canvas=$('walk'),level=1,walker=null,editor=null,mode='plan',draft=false,editing=false;
let resume=null,viewIntent=0,sceneState='idle',bootTimer=0,software=false,failedLoads=0,retryRoom=null;

function floor(i=level){return draft&&editor?editor.get(i):floors[i-1];}
function hasDraft(){return !!editor&&(editor.has(1)||editor.has(2));}
function layoutUI(){
  const edit=$('editBtn'),compare=$('layoutBtn');
  edit.hidden=!editor;
  edit.textContent=editing?'Готово':'Изменить планировку';
  edit.setAttribute('aria-pressed',String(editing));
  compare.hidden=editing||!hasDraft();
  compare.textContent=draft?'Показать исходный план':'Показать мой вариант';
  map.classList.toggle('editing',editing);
}
function note(text,persistent=false){
  $('loading').textContent=text;$('loading').hidden=!text;
  clearTimeout(bootTimer);
  if(text&&!persistent)bootTimer=setTimeout(()=>{$('loading').hidden=true;},3900);
}
function status(state='idle'){
  sceneState=state;
  const loading=state==='loading',failed=state==='failed';
  walkBtn.setAttribute('aria-busy',String(loading));
  $('editView').setAttribute('aria-busy',String(loading));
  retry.hidden=!failed;
  fallback.open=failed;fallback.hidden=!loading&&!failed;
  note(loading?'Открываем 3D…':failed?'Не удалось открыть 3D. План доступен.':'',true);
}
function ui(){
  const walking=mode==='walk';
  document.body.dataset.tourMode=walking?'walk':editing?'edit':'plan';
  document.body.dataset.tourDraft=String(draft);
  layoutUI();
  walkBtn.setAttribute('aria-pressed',String(walking));planBtn.setAttribute('aria-pressed',String(!walking));
  canvas.hidden=!walking;map.toggleAttribute('hidden',walking);$('movement').hidden=!walking;$('resetBtn').hidden=!walking;
  guide.hidden=!walking;
  $('concept').textContent=walking?(draft?'Мой вариант · 3D':'Вариант отделки · 3D'):(draft?'Мой вариант':'Схема этажа');
  $('concept').title=walking?'Концепция, а не текущее состояние объекта.':'Площади комнат ориентировочные. План не технический чертёж.';
  document.querySelectorAll('[data-floor]').forEach(b=>b.setAttribute('aria-pressed',String(+b.dataset.floor===level)));
  if(walking){
    hint.textContent=coarse.matches?'Слева движение, справа взгляд':'Тяните мышью для обзора · WASD для движения';
    position(walker.getPose());
  }else{
    place.textContent=level+' этаж · План';
    hint.textContent=editing?'Правки видны только в этом браузере':draft&&editor?.has(level)?'Выберите точку для прогулки в 3D':'Нажмите на помещение для 3D · Площади ориентировочные';
  }
}
function stop(){
  walker?.stopInput?.();
  for(const key of held)walker?.move(key,false);
  held.clear();for(const b of document.querySelectorAll('.is-held'))b.classList.remove('is-held');
}
function byBalcony(p){
  return level===2&&(String(p?.roomLabel)==='74'||Math.hypot(p.x-balconyView[0],p.z-balconyView[1])<.35);
}
function position(p){
  if(mode!=='walk'||!p)return;
  const id=String(p.roomLabel??'');
  const r=floor().rooms.find(q=>q.label===id);
  const porch=level===1&&p.x>6.04&&p.x<8.57&&p.z>=.08&&p.z<=2.65;
  const landing=level===2&&p.x>=3.65&&p.x<=4.88&&p.z>=.04&&p.z<=1.46;
  const balcony=byBalcony(p);
  const label=porch?'Крыльцо':landing?'Внутренняя лестница':balcony?'Помещение у балкона':r?(r.name==='Помещение'?'Помещение '+r.label:r.name):'Прогулка';
  if(place.textContent!==level+' этаж · '+label)place.textContent=level+' этаж · '+label;
  const next=level===1?'К лестнице':balcony?'К входу':'К балкону';
  if(guide.textContent!==next)guide.textContent=next;
}
// A draft can cover a former room anchor. The plan avoids those points;
// the real 3D collision check still has the final say when opening a view.
function clearAnchor([x,z],walls){
  return !walls.some(({a:[ax,az],b:[bx,bz],thickness})=>{
    const u=bx-ax,v=bz-az,t=Math.max(0,Math.min(1,((x-ax)*u+(z-az)*v)/(u*u+v*v||1)));
    return Math.hypot(x-ax-t*u,z-az-t*v)<thickness*.5+.2;
  });
}
// Conservative envelopes [left,top,right,bottom] of the *numbered original*
// rooms with visible area labels, rounded out to full metres. They give a
// cheap proof of non-intersection, not a recalculation of a modified room.
// Corridors, stairs and unknown rooms never inherit an area in a draft.
const originalZones={
  1:{9:[-9,6,-4,11],10:[-9,3,-4,7],11:[-9,-1,-2,4],28:[1,6,6,11],29:[-1,10,6,14]},
  2:{74:[-7,13,-2,20],75:[-9,10,-2,15],79:[-9,6,-4,11],83:[-9,3,-4,7],
    87:[-9,-1,-2,4],95:[1,3,6,7],99:[1,6,6,11],103:[-1,10,6,14]}
};
function draftRooms(f){
  // Include old AND new extents: moving or deleting a wall affects its old
  // neighbours too. A small allowance covers end caps and abutting walls.
  const before=new Map(floors[level-1].walls.map(w=>[w.id,w]));
  const touched=[];
  for(const w of f.walls){
    const old=before.get(w.id);before.delete(w.id);
    if(JSON.stringify(old)===JSON.stringify(w))continue;
    if(old)touched.push(old);
    touched.push(w);
  }
  touched.push(...before.values());
  return f.rooms.filter(r=>clearAnchor(r.at,f.walls)).map(r=>{
    const zone=originalZones[level]?.[r.label];
    const hideArea=!zone||touched.some(({a,b,thickness})=>{
      const pad=thickness/2+.65;
      return Math.max(a[0],b[0])+pad>=zone[0]&&Math.min(a[0],b[0])-pad<=zone[2]&&
        Math.max(a[1],b[1])+pad>=zone[1]&&Math.min(a[1],b[1])-pad<=zone[3];
    });
    return {...r,hideArea};
  });
}
function drawPlan(){
  const f=floor();
  if(editing){
    mountPlan(map,f);
    editor.draw();
  }else{
    const modified=draft&&editor?.has(level);
    const plan=modified?{...f,rooms:draftRooms(f)}:f;
    const pose=resume?.floor===level && (!modified||clearAnchor([resume.x,resume.z],f.walls))?resume:null;
    mountPlan(map,plan,{pose,onRoom:r=>showWalk(r),onPoint:(x,z)=>showWalk({at:[x,z]})});
  }
  layoutUI();
}
function previewPoint(){
  if(!entryPoints[level].some(a=>walker.teleport(...a)))walker.reset();
  walker.setZoom(.89);
}
function remember(){
  if(mode==='walk'&&walker)resume={floor:level,...walker.getRawPose()};
}
function showPlan(){
  ++viewIntent;remember();stop();mode='plan';walker?.setActive(false);
  status();drawPlan();ui();
}
function changeLevel(i){
  if(![1,2].includes(i))return;
  if(mode==='walk'){
    showWalk(null,{target:i,restart:true});
    return;
  }
  if(i!==level)resume=null;
  level=i;editor?.set(i,editing);showPlan();
}
function replaceCanvas(){
  const replacement=canvas.cloneNode(false);
  canvas.replaceWith(replacement);canvas=replacement;
  wireCanvas();
}
function failWalk(room=null){
  ++viewIntent;
  remember();stop();
  try{walker?.dispose();}catch{}
  walker=null;mode='plan';retryRoom=room;
  replaceCanvas();drawPlan();ui();status('failed');
}
function wireCanvas(){
  canvas.addEventListener('walkpose',e=>position(e.detail));
  canvas.addEventListener('walkfloor',e=>{
    // A real crossing on the stairs keeps the held joystick and full pose.
    level=Number(e.detail.id);resume=null;editor?.set(level,false);ui();
  });
  const interrupted=()=>{
    software=true;
    if(walker)failWalk();
  };
  canvas.addEventListener('walkerror',interrupted);
  canvas.addEventListener('webglcontextlost',interrupted);
}
async function loadEngine(){
  let timeout;
  const src='./view.js?v=4.10'+(failedLoads?'&retry='+failedLoads:'');
  try{
    return await Promise.race([import(src),new Promise((_,reject)=>{
      timeout=setTimeout(()=>reject(Error('3D timeout')),15000);
    })]);
  }catch(error){failedLoads++;throw error;}
  finally{clearTimeout(timeout);}
}
function applyPosition(room,pose){
  if(room?.at){
    const arrived=(level===2&&String(room.label)==='74'&&walker.teleport(...balconyView))||
      walker.teleport(...room.at,yawByRoom[room.label]??-1.11,-.14);
    if(arrived){walker.setZoom(.89);return;}
  }else if(pose&&walker.teleport(pose.x,pose.z,pose.yaw,pose.pitch)){
    walker.setZoom(pose.zoom);return;
  }
  previewPoint();
  const p=walker.getPose();
  if(!walker.canStand(p.x,p.z))throw Error('No safe position');
  if(room?.at||pose)note('Здесь нет прохода. Открыли свободную точку этажа.');
}
async function showWalk(room=null,{target=level,restart=false}={}){
  const intent=++viewIntent;
  remember();stop();
  const pose=!restart&&resume?.floor===target?resume:null;
  try{
    if(!walker?.hasFloor(floor(target),floor(3-target))){
      status('loading');
      // Let the browser paint the status before baking geometry and lighting.
      const paint=new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
      const [engine]=await Promise.all([walker?null:loadEngine(),paint]);
      if(intent!==viewIntent)return;
      if(!walker){
        // A failed WebGL shader may have claimed this canvas. A fresh canvas
        // is needed for the same-scene software renderer in that case.
        try{walker=engine.createWalk(canvas,{software});}
        catch{
          if(software)throw Error('No renderer');
          software=true;replaceCanvas();walker=engine.createWalk(canvas,{software:true});
        }
      }
    }
    if(intent!==viewIntent)return;
    walker.setActive(false);
    level=target;
    walker.setFloor(floor(),floor(3-level));
    status();applyPosition(room,pose);
    if(editing){editing=false;editor.set(level,false);if(!hasDraft())draft=false;}
    mode='walk';resume=null;ui();walker.setActive(true);walker.resize();
    canvas.focus({preventScroll:true});
  }catch{if(intent===viewIntent)failWalk(room);}
}
wireCanvas();
for(const button of document.querySelectorAll('[data-floor]'))button.addEventListener('click',()=>changeLevel(+button.dataset.floor));
walkBtn.addEventListener('click',()=>showWalk());
retry.addEventListener('click',()=>showWalk(retryRoom));
planBtn.addEventListener('click',showPlan);
guide.addEventListener('click',()=>{
  if(mode!=='walk')return;
  if(level===1){showWalk(null,{target:2,restart:true});return;}
  const room=floor().rooms.find(r=>String(r.label)==='74');
  if(!byBalcony(walker.getPose())&&room){
    // If a draft blocks both views, do not loop at the landing.
    if(walker.canStand(...balconyView)||walker.canStand(...room.at)){showWalk(room);return;}
    showWalk(null,{target:1,restart:true});
    note('Точка у балкона закрыта. Вернулись ко входу.');return;
  }
  showWalk(null,{target:1,restart:true});
});
$('editBtn').addEventListener('click',()=>{
  if(!editor)return;
  editing=!editing;draft=editing||hasDraft();editor.set(level,editing);showPlan();
});
$('layoutBtn').addEventListener('click',()=>{
  if(!editor||editing)return;
  draft=!draft;
  if(mode==='walk')showWalk();else showPlan();
});
$('resetBtn').addEventListener('click',()=>showWalk(null,{restart:true}));
coarse.addEventListener?.('change',ui);
window.addEventListener('keydown',e=>{
  if(mode!=='walk'||e.altKey||e.ctrlKey||e.metaKey||e.target.matches?.('input,textarea,button,a'))return;
  if(e.key==='Escape'){showPlan();planBtn.focus();return;}
  const k=movementKey(e);if(!directions.has(k))return;
  e.preventDefault();if(!held.has(k)){held.add(k);walker?.move(k,true);}
});
window.addEventListener('keyup',e=>{const k=movementKey(e);if(held.delete(k))walker?.move(k,false);});
window.addEventListener('blur',stop);
document.addEventListener('visibilitychange',()=>{if(document.hidden)stop();});
for(const id of ['visitBtn','quickVisit'])$(id).addEventListener('click',stop);
const music=$('soundBtn');
let sound,revision=0;
music.hidden=false;
function soundUI(playing){
  music.setAttribute('aria-pressed',String(playing));
  music.setAttribute('aria-label',(playing?'Выключить':'Включить')+' фоновую музыку');
  music.title=playing?'Выключить музыку':'Фоновая музыка';
}
music.addEventListener('click',async()=>{
  if(!sound){sound=new Audio('./ambience.mp3');sound.loop=true;sound.volume=.55;sound.preload='none';}
  const now=++revision;
  if(music.getAttribute('aria-pressed')==='true'){
    sound.pause();soundUI(false);return;
  }
  soundUI(true);
  try{await sound.play();if(now!==revision&&music.getAttribute('aria-pressed')==='false')sound.pause();}
  catch{if(now===revision){soundUI(false);if(sceneState==='idle')note('Не удалось включить музыку.');}}
});
showPlan();
// The initial plan and visit link do not depend on either optional module.
import('./editor.js?v=4.10').then(({makeEditor})=>{
  editor=makeEditor({floors,map,panel:$('editorPanel'),changed:drawPlan,view:()=>showWalk()});
  editor.set(level,false);layoutUI();
}).catch(()=>{editor=null;layoutUI();});
