// Drawing units: centimetres. All coordinates exchanged with the tour are metres.
const NS = 'http://www.w3.org/2000/svg';
const ink = '#262f2c', pine = '#215348', paper = '#faf7ee';
const fine = '#789487', slab = '#ebe9dc', edge = '#a4b4a7';
const cm = n => Math.round(n * 1000) / 10;
const point = p => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]);
const pos = ([x,z]) => cm(x) + ',' + cm(z);
const shift = p => 'translate(' + pos(p) + ')';
const areaLabel = n => n.toLocaleString('ru-RU', { maximumFractionDigits: 1 });

function node(parent, tag, attrs, text) {
  const el = parent.ownerDocument.createElementNS(NS, tag);
  for (const [key, val] of Object.entries(attrs || {})) el.setAttribute(key, String(val));
  if (text != null) el.textContent = text;
  parent.appendChild(el);
  return el;
}

function polygon(group, shape, fill, stroke = 'none', width = 0) {
  if (shape?.length >= 3) node(group, 'polygon', {
    points: shape.map(pos).join(' '), fill, stroke, 'stroke-width': width
  });
}

function line(g, a, b, color, width) {
  node(g, 'line', {x1: cm(a[0]), y1: cm(a[1]), x2: cm(b[0]), y2: cm(b[1]),
    stroke: color, 'stroke-width': width});
}

function axis(layer, a, b) {
  const angle = Math.atan2(b[1] - a[1], b[0] - a[0]) * 180 / Math.PI;
  return node(layer, 'g', {transform: shift(a) + ' rotate(' + angle + ')'});
}

function exterior(layer, deck) {
  polygon(layer, deck.polygon, slab, edge, 3);
  for (const step of deck.steps || []) polygon(layer, step.polygon, slab, edge, 3);
  for (const rail of deck.rails || []) line(layer, rail.a, rail.b, pine, 8);
}

function stairs(layer, floor) {
  const well = floor.stairwell;
  polygon(layer, well?.polygon, '#e1e4d7');
  for (const {a,b,width,treads} of floor.stairs || []) {
    const g = axis(layer, a, b);
    const run = cm(Math.hypot(b[0]-a[0], b[1]-a[1])), w = cm(width);
    const n = Math.max(2, treads || Math.round(run / 29));
    node(g,'rect',{x:0,y:-w/2,width:run,height:w,fill:slab,stroke:edge,'stroke-width':3});
    for (let i=1;i<n;i++) {
      const x = run * i / n;
      node(g,'line',{x1:x,x2:x,y1:-w/2,y2:w/2,stroke:edge,'stroke-width':3});
    }
    node(g,'path',{d:'M16 0 H'+(run-16)+' m-18 -14 l18 14 -18 14',
      stroke:pine,'stroke-width':5,fill:'none','stroke-linejoin':'round'});
  }
  if (well?.guard?.length) node(layer,'polyline',{points:well.guard.map(pos).join(' '),
    stroke:pine,'stroke-width':7,fill:'none','stroke-linejoin':'round'});
}

function drawWall(layer, wall, walls) {
  const {a,b} = wall, dx = b[0]-a[0], dz = b[1]-a[1];
  const length = Math.hypot(dx,dz), w = cm(wall.thickness);
  if (!length || !w) return;
  const g = axis(layer,a,b);
  // Extend the solid end only as far as the face of the crossing wall.
  function cap(p) {
    let extra = 0;
    for (const peer of walls) {
      if (peer === wall) continue;
      if (!([peer.a,peer.b].some(q => Math.hypot(q[0]-p[0], q[1]-p[1]) < .001))) continue;
      const x = peer.b[0]-peer.a[0], z = peer.b[1]-peer.a[1];
      if (Math.abs(dx*x + dz*z) < .02 * length * Math.hypot(x,z)) {
        extra = Math.max(extra,peer.thickness / 2);
      }
    }
    return extra;
  }
  function solid(left,right) {
    if (right <= left) return;
    node(g,'rect',{x:cm(left),y:-w/2,width:cm(right)-cm(left),height:w,fill:ink});
  }
  let start = -cap(a);
  for (const o of [...(wall.openings || [])].sort((a,b)=>a.offset-b.offset)) {
    const left = Math.max(0,start,o.offset), right = Math.min(length,o.offset+o.width);
    if (!(right > left)) continue;
    solid(start,left);
    const x = cm(left), width = cm(right)-x;
    if (o.type === 'window') {
      node(g,'rect',{x,y:-w/2,width,height:w,fill:'#deebe7',stroke:fine,'stroke-width':3});
      node(g,'path',{d:'M'+x+' 0 h'+width+' M'+(x+width/2)+' '+(-w/2)+' v'+w,
        stroke:pine,'stroke-width':4});
    } else if (o.type === 'door') {
      // Mark the two jambs, without inventing a swing direction.
      const jamb = Math.min(w/2,12);
      node(g,'path',{d:'M'+x+' '+(-jamb)+' v'+2*jamb+' h8 M'+(x+width)+' '+(-jamb)+' v'+2*jamb+' h-8',
        stroke:fine,'stroke-width':6,fill:'none'});
    }
    start = right;
  }
  solid(start,length+cap(b));
}

function roomButton(layer, room, rooms, pick) {
  const [x,z] = room.at;
  const spacious = !room.hideArea && room.area >= 10 && (room.width ?? 3) >= 2.45 &&
    (room.depth ?? 3) >= 2 && !/лестни|коридор/i.test(room.name);
  const nearest = Math.min(...rooms.filter(r=>r!==room).map(r=>Math.hypot(x-r.at[0],z-r.at[1])));
  const radius = cm(Math.min(spacious ? 1.37 : .96, nearest * .49));
  const number = room.label != null ? ' №' + room.label : '';
  const size = !room.hideArea && room.area > 0 ? areaLabel(room.area) : '';
  const title = (room.name || 'Помещение') + number + (size ? ', ' + size + ' м²' : '');
  const button = node(layer,'g',{transform:shift(room.at),role:'button',tabindex:0,
    'aria-label':'Посмотреть в 3D: ' + title, cursor:'pointer'});
  node(button,'title',{},title);
  node(button,'circle',{r:radius,fill:'transparent','pointer-events':'all'});
  const icon = node(button,'g',{'pointer-events':'none',transform:spacious?'translate(0 -23)':'translate(0 0)'});
  const focus = node(icon,'circle',{r:39,fill:pine,'fill-opacity':.14,stroke:pine,
    'stroke-width':3,opacity:0});
  const dot = node(icon,'g');
  node(dot,'circle',{r:25,fill:pine,stroke:paper,'stroke-width':6});
  node(dot,'circle',{r:7,fill:paper});
  let label;
  if (spacious) {
    label = node(icon,'text',{x:0,y:103,'text-anchor':'middle','font-size':62,
      'font-weight':600,fill:ink,'letter-spacing':-1.6});
    node(label,'tspan',{},size);
    node(label,'tspan',{'font-size':45,'font-weight':500,dx:10},'м²');
  }
  let hover = false, focused = false;
  const feedback = () => focus.setAttribute('opacity', hover || focused ? '1' : '0');
  button.addEventListener('pointerenter',()=>{hover=true; feedback();});
  button.addEventListener('pointerleave',()=>{hover=false; feedback();});
  button.addEventListener('focus',()=>{focused=true; feedback();});
  button.addEventListener('blur',()=>{focused=false; feedback();});
  function activate(event) {
    event.stopPropagation();
    event.preventDefault();
    pick(room);
  }
  button.addEventListener('click',activate);
  button.addEventListener('keydown',e=>{
    if (!e.repeat && (e.key==='Enter'||e.key===' ')) activate(e);
  });
  let covered = false;
  return p => {
    const hide = !!p && Math.hypot(x-p.x,z-p.z) < .84;
    if (hide!==covered) {
      covered=hide;
      dot.setAttribute('opacity',hide ? '0' : '1');
      // Keep the area readable when the current-location arrow replaces a dot.
      label?.setAttribute('y',!hide?103:p.z>z+.15?-32:133);
      if (hide) button.setAttribute('aria-current','location');
      else button.removeAttribute('aria-current');
    }
  };
}

export function mountPlan(svg, floor, {onRoom, onPoint, pose} = {}) {
  const walls = floor.walls || [], decks = floor.exteriors || [], areas = floor.areas || [];
  const corners = [
    ...walls.flatMap(w=>[w.a,w.b]), ...areas.flatMap(a=>a.polygon),
    ...decks.flatMap(d=>[...d.polygon,...(d.steps || []).flatMap(s=>s.polygon)])
  ].filter(point);
  if (!corners.length) corners.push([0,0],[1,1]);
  const xs = corners.map(p=>p[0]), zs = corners.map(p=>p[1]);
  const left = Math.min(...xs)-.76, top = Math.min(...zs)-.76;
  const width = Math.max(...xs)+.76-left, height = Math.max(...zs)+.76-top;
  svg.replaceChildren();
  svg.setAttribute('viewBox',[left,top,width,height].map(cm).join(' '));
  svg.setAttribute('preserveAspectRatio','xMidYMid meet');
  svg.setAttribute('role','group');
  svg.setAttribute('aria-label','План: ' + (floor.label || floor.id + ' этаж'));
  const body = node(svg,'g',{'font-family':'inherit',cursor:onPoint?'pointer':'default'});
  const base = node(body,'g',{'aria-hidden':'true'});
  for (const a of areas) polygon(base,a.polygon,paper);
  for (const d of decks) exterior(base,d);
  stairs(base,floor);
  for (const wall of walls) drawWall(base,wall,walls);
  if (onPoint) {
    body.addEventListener('click',e=>{
      const m = svg.getScreenCTM();
      if (!m) return;
      const cursor = svg.createSVGPoint();
      cursor.x = e.clientX; cursor.y = e.clientY;
      const p = cursor.matrixTransform(m.inverse());
      onPoint(p.x / 100, p.y / 100);
    });
  }
  const select = onRoom || (onPoint && (r=>onPoint(...r.at)));
  const rooms = (floor.rooms || []).filter(r=>point(r.at) && r.area >= .6 && r.walkable !== false);
  const labels = select ? rooms.map(r=>roomButton(body,r,rooms,select)) : [];
  const marker = node(svg,'g',{'pointer-events':'none','aria-hidden':'true'});
  node(marker,'path',{d:'M0 0 L-81 -97 Q0 -152 81 -97 Z',fill:pine,'fill-opacity':.22});
  node(marker,'circle',{r:43,fill:'#bc6c3e',stroke:paper,'stroke-width':8});
  node(marker,'path',{d:'M0 -26 20 17 0 9 -20 17 Z',fill:'#fff'});
  function move(p) {
    if (Number.isFinite(p?.x) && Number.isFinite(p.z)) {
      marker.removeAttribute('display');
      const degrees = (Number.isFinite(p.yaw) ? p.yaw : 0) * 180 / Math.PI;
      marker.setAttribute('transform',shift([p.x,p.z])+' rotate('+degrees+')');
    } else {
      marker.setAttribute('display','none');
      p = null;
    }
    for (const refresh of labels) refresh(p);
  }
  move(pose);
  return {move};
}
