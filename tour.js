import floors from './model.js?v=4.2';
import {mountPlan} from './public-plan.js?v=4.2';
import {makeEditor} from './editor.js?v=4.7';

const $=id=>document.getElementById(id);
const canvas=$('walk'),map=$('map'),walkBtn=$('walkBtn'),planBtn=$('planBtn'),place=$('placeLabel'),hint=$('hint');
const coarse=matchMedia('(pointer:coarse),(max-width:820px)');
const entryPoints={
  1:[[6.96,1.40,-Math.PI/2,-.075],[7.12,1.40,-Math.PI/2,-.075]],
  2:[[4.27,.70,-Math.PI/2,-.23],[4.62,.70,-Math.PI/2,-.20]]
};
const balconyView=[-3.04,14.54,-2.36,-.155];
const yawByRoom={15:4.84,19:6.15,20:1.44,21:6.15,23:4.45,24:3.14,25:3.14,27:0,30:0,82:3.14,91:0,92:1.31,93:0};
const movementKey=e=>/^Key[WASD]$/.test(e.code||'')?e.code.slice(3).toLowerCase():e.key.toLowerCase();
const directions=new Set(['w','a','s','d','arrowup','arrowdown','arrowleft','arrowright']);
let level=1,walker=null,control=null,mode='plan',sceneUnavailable=false,bootTimer=0,sceneReady,viewIntent=0;
const held=new Set();
let draft=false,editing=false;
const editor=makeEditor({floors,map,panel:$('editorPanel'),changed:drawPlan,view:()=>showWalk()});
function floor(i=level){return draft?editor.get(i):floors[i-1];}
function reloadScene(){walker?.setFloor(floor(),floor(3-level));}
function layoutUI(){
  const edit=$('editBtn'), compare=$('layoutBtn');
  $('editView').disabled=sceneUnavailable;
  edit.textContent=editing?'Готово':'Изменить планировку';
  edit.setAttribute('aria-pressed',String(editing));
  compare.hidden=editing||(!editor.has(1)&&!editor.has(2));
  compare.textContent=draft?'Показать исходный план':'Показать мой вариант';
  map.classList.toggle('editing',editing);
}
function note(text){
  $('loading').textContent=text;$('loading').hidden=!text;
  clearTimeout(bootTimer);if(text)bootTimer=setTimeout(()=>{$('loading').hidden=true;},3900);
}
function ui(){
  const walking=mode==='walk';
  document.body.dataset.tourMode=walking?'walk':editing?'edit':'plan';
  layoutUI();
  walkBtn.setAttribute('aria-pressed',String(walking));planBtn.setAttribute('aria-pressed',String(!walking));
  canvas.hidden=!walking;map.toggleAttribute('hidden',walking);$('movement').hidden=!walking;$('resetBtn').hidden=!walking;
  $('concept').textContent=walking?(draft?'Мой вариант · 3D':'Вариант отделки · 3D'):(draft?'Мой вариант':'Схема этажа');
  $('concept').title=walking?'Концепция, а не текущее состояние объекта.':'Площади комнат ориентировочные. План не технический чертёж.';
  document.querySelectorAll('[data-floor]').forEach(b=>b.setAttribute('aria-pressed',String(+b.dataset.floor===level)));
  if(walking){
    hint.textContent=coarse.matches?'Слева движение, справа взгляд':'Тяните мышью для обзора · WASD для движения';
    position(walker?.getPose?.());
  }else{
    place.textContent=level+' этаж · План';
    hint.textContent=editing?'Выберите стену на плане':sceneUnavailable?'3D недоступно в этом браузере':'Нажмите на помещение для 3D · Площади ориентировочные';
  }
}
function stop(){
  walker?.stopInput?.();
  for(const key of held)walker?.move(key,false);
  held.clear();for(const b of document.querySelectorAll('.is-held'))b.classList.remove('is-held');
}
function position(p){
  if(mode==='walk'){
    const id=String(p?.roomLabel??'');
    const r=floor().rooms.find(q=>q.label===id);
    const porch=p&&level===1&&p.x>6.04&&p.x<8.57&&p.z>=.08&&p.z<=2.65;
    const landing=p&&level===2&&p.x>=3.65&&p.x<=4.88&&p.z>=.04&&p.z<=1.46;
    const label=porch?'Крыльцо':landing?'Внутренняя лестница':level===2&&id==='74'?'Помещение у балкона':r?(r.name==='Помещение'?'Помещение '+r.label:r.name):'Прогулка';
    if(place.textContent!==level+' этаж · '+label)place.textContent=level+' этаж · '+label;
  }
  control?.move?.(p);
}
function drawPlan(){
  if(editing){
    control=mountPlan(map,floor());
    editor.draw();
  }else if(draft&&editor.has(level)){
    control=mountPlan(map,{...floor(),rooms:[]},{pose:walker?.getPose?.(),onPoint:(x,z)=>showWalk({at:[x,z]})});
  }else control=mountPlan(map,floor(),{pose:walker?.getPose?.(),onRoom:r=>showWalk(r),onPoint:(x,z)=>{if(sceneUnavailable)return;showWalk({at:[x,z]});}});
  layoutUI();
}
function previewPoint(){
  if(!walker)return;
  walker.setZoom?.(.89);
  if(!entryPoints[level].some(a=>walker.teleport(...a)))walker.reset();
}
function updateFloor(i,{preserve=false}={}){
  if(![1,2].includes(i))return;
  if(!preserve){stop();viewIntent++;}level=i;editor.set(level,editing);
  if(walker&&!preserve)reloadScene();
  if(mode==='walk'&&!preserve)previewPoint();
  if(mode==='plan')drawPlan();
  ui();
}
function showPlan(){
  ++viewIntent;stop();mode='plan';walker?.setActive(false);drawPlan();ui();
}
async function showWalk(room){
  const intent=++viewIntent;
  if(!walker)await sceneReady;
  if(intent!==viewIntent)return;
  if(!walker){if(sceneUnavailable)note('3D недоступно. План остаётся открыт.');return;}
  const entering=mode!=='walk';
  stop();if(editing){editing=false;editor.set(level,false);reloadScene();}mode='walk';ui();walker.setActive(true);walker.resize?.();
  if(entering&&!room?.at)previewPoint();
  if(room?.at){
    const from=room.at;
    const preset=String(room.label)==='74'?balconyView:null;
    const ok=preset?walker.teleport(...preset):walker.teleport(from[0],from[1],yawByRoom[room.label]??-1.11,-.14);
    if(!ok){previewPoint();note('Эта точка недоступна. Начинаем с безопасного места.');}
    walker.setZoom?.(.89);
  }
  canvas.focus({preventScroll:true});
  position(walker.getPose?.());
}
for(const button of document.querySelectorAll('[data-floor]'))button.addEventListener('click',()=>{updateFloor(+button.dataset.floor);if(mode==='walk')canvas.focus({preventScroll:true});});
walkBtn.addEventListener('click',()=>showWalk());
planBtn.addEventListener('click',showPlan);
$('editBtn').addEventListener('click',()=>{
  if(editing){editing=false;editor.set(level,false);reloadScene();showPlan();return;}
  draft=true;editing=true;editor.set(level,true);showPlan();
});
$('layoutBtn').addEventListener('click',()=>{
  draft=!draft;stop();reloadScene();if(mode==='plan')drawPlan();ui();
});
$('resetBtn').addEventListener('click',()=>{stop();previewPoint();canvas.focus({preventScroll:true});});
canvas.addEventListener('walkpose',e=>position(e.detail));
canvas.addEventListener('walkfloor',e=>updateFloor(e.detail.id,{preserve:true}));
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
  catch{if(now===revision){soundUI(false);note('Не удалось включить музыку.');}}
});
showPlan();
sceneReady=(async()=>{
  try{
    const {createWalk}=await import('./view.js?v=4.7');
    walker=createWalk(canvas);
    if(!walker)throw new Error('No renderer');
    walker.setActive(false);
    reloadScene();note('');if(mode==='plan')drawPlan();ui();
  }catch{
    walker=null;sceneUnavailable=true;walkBtn.disabled=true;ui();
    note('3D недоступно. Можно посмотреть оба этажа на плане.');
  }
})();
