/*
 * Фабричная, 20 • virtual walkthrough.
 * Metres in plan space; x right, z down, y up. Yaw 0 looks up the plan.
 * A frame is drawn only when the camera or plan changes. No network assets.
 */
const clip = (v, a, b) => Math.min(b, Math.max(a, v));
const PI = Math.PI, TAU = 2 * PI, NEAR = .026, RADIUS = .175;
const valid = v => Array.isArray(v) && Number.isFinite(v[0]) && Number.isFinite(v[1]);
const point = (s, u, v = 0) => [s.x + s.ux * u - s.uz * v, s.z + s.uz * u + s.ux * v];
const orient = (a, b, c) => (b[0]-a[0])*(c[1]-a[1]) - (b[1]-a[1])*(c[0]-a[0]);
function axis(a, b) {
  if (!valid(a) || !valid(b)) return null;
  const dx=b[0]-a[0], dz=b[1]-a[1], length=Math.hypot(dx,dz);
  return length > .001 ? {x:a[0], z:a[1], ux:dx/length, uz:dz/length, length} : null;
}
function inside(x, z, polygon) {
  let yes=false;
  for (let i=0, j=polygon.length-1; i<polygon.length; j=i++) {
    const [a,b]=polygon[i], [c,d]=polygon[j];
    if ((b>z)!==(d>z) && x < (c-a)*(z-b)/(d-b)+a) yes=!yes;
  }
  return yes;
}
// Concave slabs are common here. Keep the recesses rather than drawing a bounding box.
function triangulate(polygon) {
  let p=[];
  for(const a of polygon) if(!p.length || Math.hypot(p.at(-1)[0]-a[0],p.at(-1)[1]-a[1])>1e-6) p.push(a);
  for(let i=p.length-1;i>=0 && p.length>3;--i) {
    if(Math.abs(orient(p[(i+p.length-1)%p.length],p[i],p[(i+1)%p.length]))<1e-7) p.splice(i,1);
  }
  if(p.reduce((v,a,i)=>v+orient([0,0],a,p[(i+1)%p.length]),0)<0) p.reverse();
  const triangles=[];
  while(p.length>3) {
    const i=p.findIndex((b,i)=>{
      const a=p[(i+p.length-1)%p.length],c=p[(i+1)%p.length];
      return orient(a,b,c)>1e-7 && !p.some(q => q!==a && q!==b && q!==c &&
        orient(a,b,q)>-1e-7 && orient(b,c,q)>-1e-7 && orient(c,a,q)>-1e-7);
    });
    if(i===-1) break;
    triangles.push([p[(i+p.length-1)%p.length],p[i],p[(i+1)%p.length]]);
    p.splice(i,1);
  }
  if(p.length===3) triangles.push(p);
  return triangles;
}
function extent(points) {
  let x=Infinity,z=Infinity,X=-Infinity,Z=-Infinity;
  for(const a of points) if(valid(a)) { x=Math.min(x,a[0]); z=Math.min(z,a[1]); X=Math.max(X,a[0]); Z=Math.max(Z,a[1]); }
  if(!Number.isFinite(x) || X-x<.1 || Z-z<.1) return {x:-5,z:-5,X:5,Z:5};
  return {x,z,X,Z};
}
// Split a triangle at the four sides of a rectangular opening, retaining the
// outside pieces. The upper floor and lower ceiling then have exactly the
// same edge, independent of resolution, light-map origin and camera angle.
function outsideWell(triangle,well) {
  const kept=[];
  let poly=triangle;
  for(const [k,v,side] of [[0,well.x,1],[0,well.X,-1],[1,well.z,1],[1,well.Z,-1]]) {
    if(poly.length<3)break;
    const inner=[],outer=[];
    let a=poly.at(-1),d=(a[k]-v)*side;
    for(const b of poly) {
      const e=(b[k]-v)*side;
      if((d<0)!==(e<0)) {
        const q=[0,0];q[k]=v;
        q[1-k]=a[1-k]+(b[1-k]-a[1-k])*d/(d-e);
        inner.push(q);outer.push(q);
      }
      (e<0?outer:inner).push(b);a=b;d=e;
    }
    for(let i=2;i<outer.length;i++) {
      if(Math.abs(orient(outer[0],outer[i-1],outer[i]))>1e-9)kept.push([outer[0],outer[i-1],outer[i]]);
    }
    poly=inner;
  }
  return kept;
}
function distance(s,x,z) {
  if(s.patch) {
    if(inside(x,z,s.patch))return 0;
    let d=Infinity;
    for(const edge of s.edges)d=Math.min(d,distance(edge,x,z));
    return d;
  }
  const dx=x-s.x, dz=z-s.z;
  const u=dx*s.ux+dz*s.uz, v=dz*s.ux-dx*s.uz;
  return Math.hypot(Math.max(s.from-u,0,u-s.to),Math.max(0,Math.abs(v)-s.half));
}
function canStand(m,x,z) {
  if (!Number.isFinite(x) || !Number.isFinite(z) || !m.slabs.some(p=>inside(x,z,p))) return false;
  if(!m.lower && m.cutout.some(s=>distance(s,x,z)<.001) && !m.stairs.some(s=>distance(s,x,z)<.00001))return false;
  for(const s of m.solid) {
    if(x<s.minX || x>s.maxX || z<s.minZ || z>s.maxZ) continue;
    if(distance(s,x,z)<RADIUS) return false;
  }
  return true;
}
function spawnPoint(m,requested) {
  if(valid(requested) && canStand(m,...requested)) return [...requested];
  const {x,z,X,Z}=m.bounds;
  const [a,b]=valid(requested)?requested:[(X+x)/2,(Z+z)/2];
  const step=Math.max(.22,(X-x)/150,(Z-z)/150);
  let nearest=Infinity, result;
  for(let px=x+step/2;px<X;px+=step) for(let pz=z+step/2;pz<Z;pz+=step) {
    const d=(px-a)**2+(pz-b)**2;
    if(d<nearest && canStand(m,px,pz)) {nearest=d; result=[px,pz];}
  }
  return result||[a,b];
}
function startAngle(m,x,z) {
  let best=-1, yaw=0;
  // Face an open view, not a wall centimetres from the spawn point.
  const ranges=[];
  for(let i=0;i<48;i++) {
    const a=TAU*i/48,dx=Math.sin(a),dz=-Math.cos(a);
    let r=.12;
    while(r<13 && canStand(m,x+r*dx,z+r*dz)) r+=.12;
    ranges.push(r);
  }
  for(let i=0;i<48;i++) {
    const score=ranges[i]+.37*(ranges[(i+2)%48]+ranges[(i+46)%48])+.21*(ranges[(i+4)%48]+ranges[(i+44)%48]);
    if(score>best) { best=score; yaw=i*TAU/48; }
  }
  return yaw;
}
// The swatches are design studies, not as-built finishes.
// Material tags change shading only; no opening, wall profile or collision is edited.
const FRAME_FINISH = 9, SKIRT_FINISH = 10, ACCENT_FINISH = 11, FACADE = 12;
const finishNames = Object.freeze(['existing','light','warm','loft']);
const finishNumber = name => name==='light'?1:name==='warm'?2:name==='loft'?3:0;
let cachedFinishTexture;
function finishTexture() {
  // One repeatable, mipmapped 512² swatch atlas (1 MiB) for both renderers.
  // R: 100 × 400 parquet. G: concrete tile. B: limewash. A: running-bond brick.
  if(cachedFinishTexture)return cachedFinishTexture;
  const N=512,pixels=new Uint8Array(N*N*4),PI2=Math.PI*2;
  const hash=(x,y,n=0)=>{
    let a=(Math.imul(x,1597334677)^Math.imul(y,3812015801)^n)>>>0;
    a=Math.imul(a^(a>>>16),2246822507);
    a=Math.imul(a^(a>>>13),3266489909);
    return ((a^(a>>>16))>>>0)/4294967296;
  };
  const amp=(v)=>Math.max(0,Math.min(255,Math.round(v)));
  const wave=Float32Array.from({length:512},(_,i)=>Math.sin(i*PI2/512));
  for(let y=0;y<N;y++) for(let x=0;x<N;x++){
    const i=4*(x+y*N),detail=hash(x,y,1053)-.5;
    // At grid cell (a,b), the sign of (a-b) mod 8 selects alternating
    // horizontal / vertical 4:1 boards. Their joints are never tiled squares.
    const a=x>>4,b=y>>4,bond=(a-b)&7,vertical=bond>=4;
    const u=(vertical?(7-bond)*16+(y&15):bond*16+(x&15)),v=(vertical?x:y)&15;
    const seed=vertical?hash(a,(b-(7-bond))&31,51):hash((a-bond)&31,b,23);
    const tangent=wave[(u*5+seed*511)&511], stripe=wave[(u*2+seed*719)&511];
    const grain=(v*(34+seed*19)+seed*455+stripe*57+tangent*12+wave[(u*11+seed*101)&511]*6)|0;
    const joint=u===0||v===0?-27:u===1||v===1?6:0;
    const pores=wave[(grain*5+15*tangent)&511]*wave[(grain+8)&511]-.2;
    pixels[i]=amp(181+(seed-.5)*33+(vertical?-4:4)+joint+5*wave[grain&511]+3*wave[(grain*3)&511]+pores*5+detail*8);
    // The same analytic, periodic cloud is shared by the lime and concrete.
    const warp=31*wave[(x*2+y)&511]+24*wave[(y*3-x)&511];
    const cloud=wave[(x*2+y+warp)&511]*3+wave[(y*3-x+warp)&511]*2+wave[(x*5-y*7+warp*3)&511]*1.6+wave[(x*26+y*21+warp*5)&511];
    const seam=(x&63)===0||(y&63)===0?-33:0;
    pixels[i+1]=amp(167+cloud+9*(hash(x>>6,y>>6,17)-.5)+seam+detail*12+(detail>.491?-18:0));
    pixels[i+2]=amp(128+1.4*cloud+detail*18);
    // 8 courses-wide, 24 courses-high. Mortar and joint shading are baked
    // instead of adding thin fake relief that would alter clearances.
    const row=(y*24/512)|0,dx=(x+32*(row&1))&511;
    const by=(y*24/512-row)*512/24,bx=dx&63;
    const mortar=by<1.6||bx<1.85;
    const lip=by<2.8||bx<2.7?-16:by>20.3||bx>62?7:0;
    const brick=165+(hash(dx>>6,row,34)-.5)*41+cloud*1.35+lip+detail*24;
    pixels[i+3]=amp(mortar?225+detail*10:Math.min(207,brick));
  }
  return cachedFinishTexture=pixels;
}

const WALL=0, FLOOR=1, CEILING=2, GLASS=3, TRIM=4, STEP=5, SKY=6, GROUND=7, PAVING=8;
const plaster=[237,235,226], oak=[169,132,98], shadow=[119,94,71], reveal=[219,216,206], trim=[155,146,132];
// Both the SVG and the walk use the same local mitres (also in standalone builds).
// Never move an axis or cut. A free end, a jamb, and a stepped T are not L joints.
function wallMitres(walls) {
  const tips=[], nodes=new Map(), caps=new Map(), patches=[];
  for(const w of walls) {
    const dx=w.b[0]-w.a[0], dz=w.b[1]-w.a[1], len=Math.hypot(dx,dz);
    if(!(len>.001))continue;
    const h=(w.thickness||.12)/2;
    for(const dir of [1,-1]) {
      const start=dir===1, p=start?w.a:w.b;
      if((w.openings||[]).some(o=>(start?o.offset:len-o.offset-o.width)<.0001))continue;
      const tip={w,p,h,dir,x:dir*dx/len,z:dir*dz/len};
      const key=p.map(n=>Math.round(n*1e4)).join(':');
      if(!nodes.has(key))nodes.set(key,[]);
      nodes.get(key).push(tip);tips.push(tip);
    }
  }
  for(const pair of nodes.values()) {
    if(pair.length!==2)continue;
    const [a,b]=pair, cross=a.x*b.z-a.z*b.x, sin=Math.abs(cross), dot=a.x*b.x+a.z*b.z;
    // Near-parallel rays and deliberately staggered wall runs keep their own edge.
    if(sin<.001 || pair.some(u=>tips.some(v=>{
      if(v===a || v===b || u.x*v.x+u.z*v.z>-.99999)return false;
      const dx=v.p[0]-u.p[0], dz=v.p[1]-u.p[1];
      return Math.abs(dx*u.x+dz*u.z)<.0001 && Math.abs(dx*u.z-dz*u.x)<u.h+v.h;
    })))continue;
    const ra=(b.h+a.h*dot)/sin, rb=(a.h+b.h*dot)/sin;
    // Bound the mitre on acute corners. Do not truncate either adjoining run.
    if(Math.min(ra,rb)<0 || Math.max(ra,rb)>4*Math.max(a.h,b.h))continue;
    const fit=(u,reach,side)=>{
      if(!caps.has(u.w))caps.set(u.w,{});
      caps.get(u.w)[u.dir===1?'a':'b']={
        side:side*u.dir,reach,half:u.h,slope:(1+dot)/sin
      };
      return [u.p[0]-side*u.z*u.h,u.p[1]+side*u.x*u.h];
    };
    const A=fit(a,ra,-Math.sign(cross)), B=fit(b,rb,Math.sign(cross));
    patches.push([a.p,A,[A[0]-ra*a.x,A[1]-ra*a.z],B]);
  }
  return {caps,patches};
}
function wallProfile(caps,len,l,r,h) {
  const extra=c=>c.reach+(h-c.half)*c.slope;
  const left=side=>l<=0 && caps?.a?.side===side ? -extra(caps.a):l;
  const right=side=>r>=len && caps?.b?.side===side ? len+extra(caps.b):r;
  return [[left(-1),-h],[right(-1),-h],[right(1),h],[left(1),h]];
}
function makeModel(floor, adjacent=null, nested=false) {
  // Datum marks are finished floor levels, not the clear height input.
  const lower=Number(floor.id)===1;
  const first=lower?floor:adjacent, second=lower?adjacent:floor;
  const lowerY=Number.isFinite(first?.elevation)?first.elevation:0;
  const upperY=Number.isFinite(second?.elevation)?second.elevation:2.80;
  const riseTotal=upperY>lowerY ? upperY-lowerY : 2.80;
  const height=clearHeight; // Visual brief. Finished-floor separation remains 2.80 m.
  const slabs=(floor.areas||[]).map(a=>a.polygon?.filter(valid)).filter(a=>a?.length>=3);
  if(!slabs.length) {
    const {x,z,X,Z}=extent(floor.walls.flatMap(w=>[w.a,w.b]));
    slabs.push([[x,z],[X,z],[X,Z],[x,Z]]);
  }
  const insideSlabs=slabs.slice(),outside=[];
  for(const ext of floor.exteriors||[]) {
    for(const surface of [ext,...(ext.steps||[])]) {
      const polygon=surface.polygon?.filter(valid);
      if(!polygon || polygon.length<3)continue;
      const y=Number.isFinite(surface.elevation)?surface.elevation:0;
      const walkable=ext.walkable!==false && surface.walkable!==false;
      outside.push({ext,polygon,y,walkable});
      if(walkable)slabs.push(polygon);
    }
  }
  const bounds=extent(insideSlabs.flat().concat(outside.flatMap(s=>s.polygon)));
  const m={height,slabs,insideSlabs,outside,bounds,solid:[],portals:[],lights:[],stairs:[],triangles:[],floor,
    lower,riseTotal,level:lower?lowerY:upperY,peerShift:lower?-riseTotal:riseTotal};
  const tri=(a,b,c,color,kind)=>{
    const ax=b[0]-a[0],ay=b[1]-a[1],az=b[2]-a[2];
    const bx=c[0]-a[0],by=c[1]-a[1],bz=c[2]-a[2];
    // Box vertices have an inward winding. The software renderer culls the
    // reverse side before projection; WebGL draws both sides for robustness.
    const nx=ay*bz-az*by,ny=az*bx-ax*bz,nz=ax*by-ay*bx;
    m.triangles.push({a,b,c,color,kind,nx,ny,nz,plane:nx*a[0]+ny*a[1]+nz*a[2]});
  };
  function quad(a,b,c,d,col,kind) {
    tri(a,b,c,col,kind); tri(a,c,d,col,kind);
  }
  const well=second?.stairwell;
  m.well=well?extent(well.polygon):null;
  for(const p of insideSlabs) for(const t of triangulate(p)) {
    const pieces=m.well?outsideWell(t,m.well):[t];
    for(const a of lower?[t]:pieces)tri(...a.map(([x,z])=>[x,0,z]),[202,179,149],FLOOR);
    for(const a of lower?pieces:[t])tri(...a.map(([x,z])=>[x,height,z]),[247,246,241],CEILING);
  }
  // An oriented box. Each face has a directional reflectance; no backface assumptions.
  function box(s,l,r,lo,hi,back,front,color,kind=TRIM,slope=0) {
    if(r-l<.0005 || hi-lo<.0005 || front-back<.0005) return;
    const corners=s.caps ? wallProfile(s.caps,s.length,l,r,front).map(([u,v])=>point(s,u,v)) :
      [point(s,l,back),point(s,r,back),point(s,r,front),point(s,l,front)];
    const ring=y=>corners.map(([x,z],i)=>[x,y+(i===1||i===2?slope*(r-l):0),z]);
    const low=ring(lo),high=ring(hi);
    const shades=[.93-.042*s.ux+.051*s.uz,.93+.051*s.ux+.042*s.uz,.93+.042*s.ux-.051*s.uz,.93-.051*s.ux-.042*s.uz];
    const tint=k=>color.map(c=>c*k);
    // Only the existing frame and skirting colours are semantic tags.
    // Window joinery and the staircase keep their own materials.
    if(kind===TRIM && (color===oak || color===shadow))kind=FRAME_FINISH;
    if(kind===TRIM && (color===trim || color===reveal))kind=SKIRT_FINISH;
    // Paint is interior only. Test just outside each physical skin, not the
    // dilated owner grid: near a balcony that grid spans the full wall.
    // Jambs and soffits in an exterior opening remain neutral as well.
    const inRoom=v=>insideSlabs.some(poly=>inside(...point(s,(l+r)*.5,v),poly));
    const extBack=kind===WALL&&!inRoom(back-.025);
    const extFront=kind===WALL&&!inRoom(front+.025);
    const revealKind=extBack||extFront?FACADE:kind;
    for(let i=0;i<4;i++) {
      let j=(i+1)%4;
      // Feature coat on exactly one compass-facing side; reversing the wall
      // endpoints in the editor cannot move the feature to the next room.
      const accent=kind===WALL && ((s.ux>.95&&i===2)||(s.ux<-.95&&i===0)||(s.z>19.6&&((s.ux>.95&&i===0)||(s.ux<-.95&&i===2))));
      const outer=i===0?extBack:i===2?extFront:revealKind===FACADE;
      quad(low[i],low[j],high[j],high[i],kind===GLASS?color:tint(shades[i]),outer?FACADE:accent?ACCENT_FINISH:kind);
    }
    if(hi<height-.0001 || kind===STEP) quad(...high,tint(1.03),revealKind);
    if(lo>.0001 || kind===STEP) quad(...low.reverse(),tint(.77),revealKind);
  }
  function block(s,from,to,half) {
    if(to-from<.0001) return;
    const [x,z]=point(s,from),[X,Z]=point(s,to),w=half+RADIUS;
    m.solid.push({...s,from,to,half,minX:Math.min(x,X)-w,maxX:Math.max(x,X)+w,minZ:Math.min(z,Z)-w,maxZ:Math.max(z,Z)+w});
  }
  // Cast concrete platforms have a top, an exposed edge and no room ceiling.
  // Stair and guard dimensions are schematic, not a reconstruction of joinery.
  function rail(a,b,y=0,top=1.04,spacing=.24,slope=0) {
    const s=axis(a,b);if(!s)return;
    const steel=[72,87,88],posts=Math.max(1,Math.ceil(s.length/spacing));
    for(let i=0;i<=posts;i++) {
      const u=s.length*i/posts,r=i===0||i===posts ? .027 : .012;
      box(s,u-r,u+r,y+slope*u-(slope ? .15 : .005),y+slope*u+top,-r,r,steel,STEP);
    }
    box(s,-.022,s.length+.022,y+top-.02,y+top+.03,-.034,.034,oak,STEP,slope);
    box(s,0,s.length,y+.12,y+.148,-.016,.016,steel,STEP,slope);
    block(s,0,s.length,.028);
  }
  function strip(a,b,lo,hi,width,color) {
    const s=axis(a,b);if(s)box(s,0,s.length,lo,hi,-width,width,color,STEP);
  }
  for(const {ext,polygon,y} of outside) {
    const paving=ext.kind==='porch'?[179,177,163]:[202,199,186];
    const base=ext.kind==='porch'?Math.min(-.63,y-.07):y-.14;
    for(const t of triangulate(polygon)) {
      tri(...t.map(([x,z])=>[x,y,z]),paving,PAVING);
      tri(...t.map(([x,z])=>[x,base,z]).reverse(),[136,136,127],STEP);
    }
    for(let i=0;i<polygon.length;i++) {
      const a=polygon[i],b=polygon[(i+1)%polygon.length];
      strip(a,b,base,y-.01,.003,[151,149,140]);
      strip(a,b,y-.022,y+.001,.007,[116,117,112]);
    }
  }
  for(const ext of floor.exteriors||[]) {
    for(const r of ext.rails||[])rail(r.a,r.b,+r.elevation||0);
    if(ext.kind==='porch'&&ext.steps?.length) {
      // Continue the guides down the sloping outer edges of the open steps.
      const last=ext.steps.at(-1),end=extent(last.polygon),start=extent(ext.polygon);
      if(end.X>start.X+.1)for(const z of [start.z,start.Z])
        rail([start.X,z],[end.X,z],0,1.04,.30,last.elevation/(end.X-start.X));
    }
  }
  // An abstract neutral horizon, not a claimed view of the street.
  if(outside.length) {
    const size=90,ground=(lower?0:-riseTotal)-.65;
    const square=[[-size,-size],[size,-size],[size,size],[-size,size]];
    const corners=y=>square.map(([x,z])=>[x,y,z]);
    const low=corners(ground),high=corners(68);
    quad(...low,[177,179,164],GROUND);
    quad(...high.reverse(),[203,221,233],SKY);
    for(let i=0;i<4;i++) {
      const j=(i+1)%4;
      quad(low[j],low[i],[low[i][0],68,low[i][2]],[low[j][0],68,low[j][2]],[204,222,235],SKY);
    }
  }
  const coversExterior=(s,l,r,h)=>outside.some(surface=>
    [h+.06,-h-.06].some(v=>inside(...point(s,(l+r)*.5,v),surface.polygon)));
  const {caps,patches}=wallMitres(floor.walls);
  // The added quarter-corner also blocks movement and contributes to the
  // contact shadow. Its bounding box is only the broad phase for oblique walls.
  for(const patch of patches) {
    const xs=patch.map(p=>p[0]),zs=patch.map(p=>p[1]);
    const x=Math.min(...xs),X=Math.max(...xs),z=Math.min(...zs),Z=Math.max(...zs),mid=(z+Z)/2;
    const edges=patch.map((a,i)=>axis(a,patch[(i+1)%patch.length])).filter(Boolean)
      .map(e=>({...e,from:0,to:e.length,half:0}));
    block({...axis([x,mid],[X,mid]),patch,edges},0,X-x,(Z-z)/2);
  }
  for(const wall of floor.walls) {
    const s=axis(wall.a,wall.b); if(!s) continue;
    const h=clip(+wall.thickness||.14,.02,3)*.5;
    // Only the masonry and its finish turn the corner. Frames, windows and
    // thresholds always use the original axis and original opening offsets.
    const joined={...s,caps:caps.get(wall)};
    const finish=wall.proposed?[225,207,177]:plaster;
    // Close the vertical gap at the edge of the two finished floor plates.
    if(lower&&adjacent&&riseTotal>height)box(joined,0,s.length,height,riseTotal-.004,-h,h,[202,202,193],STEP);
    if(lower&&outside.length&&h>.25)box(joined,0,s.length,-.65,0,-h,h,[163,164,154],STEP);
    const plinth=(l,r)=>{
      // A low skirting board grounds the wall, including the recess beneath a window.
      box(joined,l-.0009,r+.0009,.002,.083,-h-.013,h+.013,trim);
      box(joined,l-.001,r+.001,.083,.09,-h-.011,h+.011,reveal);
    };
    const solid=(l,r)=>{
      if(r<=l+.0001) return;
      box(joined,l,r,0,height,-h,h,finish,WALL);
      plinth(l,r);
      block(s,l,r,h);
    };
    let cursor=0;
    for(const o of [...(wall.openings||[])].sort((a,b)=>a.offset-b.offset)) {
      if(!Number.isFinite(o.offset) || !(o.width>0)) continue;
      const l=clip(o.offset,cursor,s.length),r=clip(o.offset+o.width,cursor,s.length);
      const win=o.type==='window',door=o.type==='door';
      const bottom=clip(Number.isFinite(o.bottom) ? o.bottom : (win ? .86 : 0),0,height);
      const top=clip(bottom+(+o.height||(win?1.42:2.1)),bottom,height);
      if(r-l<.015 || top-bottom<.015) continue;
      solid(cursor,l); cursor=r;
      box(s,l,r,0,bottom,-h,h,finish,WALL);
      box(s,l,r,top,height,-h,h,finish,WALL);
      if(bottom>.1) plinth(l,r);
      if(win || bottom>.14 || top<1.78) block(s,l,r,h);
      else {
        // Navigation uses the actual clear width, including a door's two stiles.
        // Recreated on each model change, not a list of hard-coded room centres.
        const half=(r-l)*.5-(door?Math.min(.044,(r-l)*.12):0);
        const [x,z]=point(s,(l+r)*.5);
        if(half>RADIUS+.005)m.portals.push({x,z,ux:s.ux,uz:s.uz,half,depth:h+RADIUS});
      }
      if(win) {
        const d=Math.min(.055,h*.83),f=Math.min(.055,(r-l)*.14);
        // No "sky" pane between interior rooms or onto a modelled balcony.
        const through=o.interior || [-h-.05,h+.05].every(v=>insideSlabs.some(poly=>inside(...point(s,(l+r)*.5,v),poly)));
        if(!through&&!coversExterior(s,l,r,h))box(s,l+f*.4,r-f*.4,bottom,top,-d*.22,d*.22,[196,219,232],GLASS);
        for(const y of [bottom,top-f]) box(s,l,r,y,y+f,-d,d,[235,240,238]);
        const divs=Math.max(1,Math.round((r-l)/.82));
        for(let i=0;i<=divs;i++) {
          const u=l+f*.5+(r-l-f)*i/divs;
          box(s,u-f*.5,u+f*.5,bottom+f,top-f,-d,d,[245,246,241]);
        }
        box(s,l-.028,r+.028,bottom-.035,bottom+.004,-h-.05,h+.05,[243,241,230]);
        if(!through)m.lights.push({...s,from:l,to:r,half:h,area:(top-bottom)*(r-l),bottom,top,divs});
      } else if(door) {
        if(coversExterior(s,l,r,h))m.lights.push({...s,from:l,to:r,half:h,area:(top-bottom)*(r-l),bottom,top,divs:1});
        const f=Math.min(.044,(r-l)*.12),d=h+.018;
        // An open timber door surround, as distinct from a bare structural opening.
        for(const edge of [l,r]) {
          box(s,edge-f,edge+f,bottom,top+.035,-d,d,oak);
          const center=edge===l?l+f:r-f;
          box(s,center-.006,center+.006,bottom,top-f,-d+.012,d-.012,shadow);
        }
        box(s,l+f,r-f,top-f,top+.035,-d,d,oak);
        box(s,l+f,r-f,bottom,bottom+.009,-h,h,[175,152,125],FRAME_FINISH);
        for(const y of [.23,top-bottom-.25]) {
          box(s,l+f,l+f+.016,bottom+y,bottom+y+.086,-.02,.02,[85,86,83]);
        }
        block(s,l,l+f,h); block(s,r-f,r,h);
      }
    }
    solid(cursor,s.length);
  }
  // Sheet 3: a rectangular opening against the wall, not a notch over the
  // lower run. Only the green guard returns at right angles (owner's photo).
  // Sheet 2 shows the short approach and fan turn. The rise split, nosings,
  // rail spacing and dimensions of the turn are illustrative, not surveyed.
  const paths=items=>(items||[]).map(t=>({axis:axis(t.a,t.b),width:t.width})).filter(t=>t.axis&&t.width>.2);
  const design=paths(first?.stairs),upper=paths(second?.stairs);
  const main=design.length?design:upper;
  m.cutout=[];
  if(well&&upper.length) {
    const {x:left,X:right,z:back,Z:edge}=m.well;
    const turn=upper[0].axis.x,inner=well.slopeEnd[1];
    const start=design[0]?.axis.x||1.82,front=design.length?design[0].axis.z+design[0].width/2:2.51;
    // Only the submitted layout has the PR-2 descent (sheet 8, +0.450).
    // Both meshes use the same height split for a continuous floor handoff.
    const hasPR2Branch=first?.walls?.some(w=>w.id==='v1-landing');
    const count=second.stairs[0].treads||9;
    const lowRise=hasPR2Branch ? .45 : 3*riseTotal/(count+7);
    const unit=hasPR2Branch ? (riseTotal-lowRise)/(count+4) : riseTotal/(count+7);
    const base=lower?0:-riseTotal,landing=base+lowRise,high=landing+unit*3;
    const cast=[196,192,181],nose=[138,134,122],concrete=[151,151,143];
    const run=(a,b,z,Z,y,rise=0)=>({...axis([a,(z+Z)/2],[b,(z+Z)/2]),
      from:0,to:Math.abs(a-b),half:(Z-z)/2,base:y,rise});
    m.cutout.push(run(left,right,back,edge,0));
    const approach=run(start,turn,inner,front,base,lowRise);
    // Axis towards the half-landing. Approximate horizontal run by sheet scale.
    const backDown=hasPR2Branch ? {...axis([.77,3.32],[.77,front]),
      from:0,to:3.32-front,half:.77,base,rise:lowRise}:null;
    const flat=run(left,turn,inner,front,landing);
    const fan=run(left,turn,back,inner,landing,3*unit);
    fan.pivot=[turn,inner];
    const flight=run(turn,right,back,inner,high,(count+1)*unit);
    m.sharedFlight=flight;
    m.stairs.push(flight);
    if(lower)m.stairs.push(approach,flat,fan);
    if(lower&&backDown)m.stairs.push(backDown);
    // The same inner rail keeps an advancing camera away from the floor gap
    // and from the sharp tip of the winders before and after the floor swap.
    const slope=axis(well.slopeEnd,well.guard.at(-1));
    block(slope,0,slope.length,.020);
    if(lower&&riseTotal>height) {
      for(let i=0;i<well.polygon.length;i++)
        strip(well.polygon[i],well.polygon[(i+1)%well.polygon.length],height,riseTotal,.002,reveal);
    }
    if(lower||!adjacent) {
      // Three lower treads, a low landing under the ceiling and three
      // turning treads entirely within the open shaft. No side cut required.
      function treads(s,n,y,riser=unit) {
        const d=s.length/n;
        box(s,0,s.length,y-.23,y-.094,-s.half,s.half,concrete,STEP,(n-1)*riser/s.length);
        for(let i=0;i<n;i++) {
          const top=y+riser*(i+1);
          box(s,i*d,(i+1)*d,top-riser-.15,top,-s.half,s.half,cast,STEP);
          box(s,i*d-.006,i*d+.019,top-.021,top+.002,-s.half,s.half,nose,STEP);
        }
      }
      treads(approach,3,base,lowRise/3);
      if(backDown)treads(backDown,3,base,lowRise/3);
      box(flat,0,flat.length,landing-.21,landing,-flat.half,flat.half,cast,STEP);
      // Break lines inferred from the two diagonals on sheet 2.
      const pivot=fan.pivot,a=[left,back+(inner-back)*.34],b=[left+(turn-left)*.50,back];
      const wedges=[[pivot,[left,inner],a],[pivot,a,[left,back],b],[pivot,b,[turn,back]]];
      wedges.forEach((poly,i)=>{
        const y=landing+(i+1)*unit;
        const ring=Y=>poly.map(([x,z])=>[x,Y,z]);
        const hi=ring(y),lo=ring(y-unit-.17);
        for(let j=1;j<hi.length-1;j++) {
          tri(hi[0],hi[j],hi[j+1],cast,STEP);
          tri(lo[0],lo[j+1],lo[j],concrete,STEP);
        }
        for(let j=0;j<hi.length;j++) {
          const k=(j+1)%hi.length;
          quad(lo[j],lo[k],hi[k],hi[j],concrete,STEP);
        }
        strip(poly[0],poly[1],y-.021,y+.002,.011,nose);
      });
      // Nine visible treads; the final riser terminates at the finished floor.
      treads(flight,count,high);
      strip([right,back],[right,inner],base+riseTotal-unit-.05,base+riseTotal,.005,nose);
    }
    if(!lower) {
      const green=[47,105,78],cap=[69,123,97],h=.94;
      // Long level run, short return, then an inclined handrail. All meet
      // at a common post. No extra handrail along the solid wall.
      function panel(s,n,low=0,skipFirst=false) {
        const incline=-low/s.length;
        box(s,0,s.length,low+h-.025,low+h+.022,-.025,.025,cap,STEP,incline);
        const tie=incline ? .23 : .14;
        box(s,0,s.length,low+tie,low+tie+.024,-.012,.012,green,STEP,incline);
        for(let i=skipFirst?1:0;i<=n;i++) {
          const u=s.length*i/n,r=i===n||i===0 ? .020 : .010;
          const x=point(s,u)[0],y=low+incline*u;
          const anchor=incline&&i!==n?
            high+unit*clip(Math.ceil(count*(x-turn)/flight.length),0,count):0;
          box(s,u-r,u+r,anchor-.008,y+h-.018,-r,r,green,STEP);
        }
      }
      for(let i=1;i<well.guard.length;i++) {
        const s=axis(well.guard[i-1],well.guard[i]);
        panel(s,i===1?Math.ceil(s.length/.155):3,0,i!==1);
        block(s,0,s.length,.020);
      }
      panel(slope,Math.ceil(slope.length/.15),high);
    }
  } else if(main.length) {
    // Standalone or generic plan: retain the ordinary straight-run fallback.
    const total=design.length?design.reduce((u,t)=>u+t.axis.length,0):Math.max(4.52,main[0].axis.length);
    const head=main.at(-1),s=head.axis;
    m.cutout.push({...s,from:0,to:s.length,half:head.width*.5});
    const buildSteps=lower||!adjacent;
    let y=design.length?(lower?0:-riseTotal):-riseTotal*s.length/total;
    main.forEach(({axis:s,width},index)=>{
      const rise=riseTotal*s.length/total,n=Math.max(1,Math.round(rise/.171)),half=width*.5;
      const isTop=index===main.length-1;
      const part={...s,half,from:0,to:s.length,base:y,rise};
      if(lower||isTop)m.stairs.push(part);
      if(isTop)m.sharedFlight=part;
      if(buildSteps)for(let i=0;i<n;i++) {
        const top=y+rise*(i+1)/n;
        const edge=-half;
        box(s,i*s.length/n,(i+1)*s.length/n,top-rise/n-.12,top,edge,half,[205,193,172],STEP);
        box(s,i*s.length/n-.008,i*s.length/n+.023,top-.026,top+.004,edge,half,[120,117,107],STEP);
      }
      y+=rise;
      if(index+1<main.length) {
        const a=point(s,s.length),b=point(main[index+1].axis,0),link=axis(a,b);
        if(link) {
          const l=-width*.5,r=link.length+main[index+1].width*.5;
          const sign=Math.sign(link.ux*s.uz-link.uz*s.ux)||-1;
          const center=sign*.25;
          if(buildSteps)box(link,l,r+.10,y-.14,y,center-.252,center+.252,[211,201,183],STEP);
          const origin=point(link,0,center);
          if(lower)m.stairs.push({...link,x:origin[0],z:origin[1],from:l,to:r+.10,half:.256,base:y,rise:0});
        }
      }
    });
    m.stairs.sort((a,b)=>Number(!a.rise)-Number(!b.rise));
    if(!adjacent) {
      // Only used when embedding a single floor independently of the editor.
      const corners=m.stairs.flatMap(s=>[point(s,s.from,-s.half),point(s,s.to,s.half),point(s,s.from,s.half),point(s,s.to,-s.half)]);
      const {x,z,X,Z}=extent(corners),left=x-.16,right=X+1.35;
      const perimeter=[[left,z-.1],[right,z-.1],[right,Z+.1],[left,Z+.1]];
      for(let i=0;i<4;i++){
        const s=axis(perimeter[i],perimeter[(i+1)%4]);
        if(s)box(s,0,s.length,lower?height:-riseTotal,lower?height*2:0,-.015,.015,plaster,WALL);
      }
      const lid=axis(perimeter[0],perimeter[1]),level=lower?height*2:-riseTotal;
      if(lid)box(lid,0,lid.length,level-.08,level,0,Z-z+.2,reveal,STEP);
    }
  }
  // Exclude openings leading off the model and those closed by another wall.
  m.portals=m.portals.filter(t=>[-1,-.5,0,.5,1].every(k=>{
    const v=k*(t.depth+.025);
    return canStand(m,t.x-t.uz*v,t.z+t.ux*v);
  }));
  if(!nested && adjacent && adjacent.id!==floor.id) {
    m.peer=makeModel(adjacent,floor,true);
    m.peer.peer=m;
  }
  m.vertices=new Float32Array(m.triangles.length*3*7);
  let k=0;
  for(const {a,b,c,color,kind} of m.triangles) for(const v of [a,b,c]) {
    m.vertices.set([...v,...color,kind],k); k+=7;
  }
  m.map=bakeLight(m);
  m.wallFade=Float32Array.from({length:512},(_,i)=>{
    const y=i*m.height/511;
    return 1-.195*Math.exp(-y*2.7)-.142*Math.exp(-(m.height-y)*4.8)-.09*Math.exp(-Math.abs(y-.09)*55);
  });
  return m;
}

// Ambient contact shadows and daylight are baked at model-change time. They never
// request external textures and only depend on the current wall/opening data.
// Finish mapping uses the same labelled area seeds as the plan inspector.
// Labels are rasterized independently of walkability: an open doorway remains
// traversable but does not merge the adjacent wall and floor finishes.
const surfaceKeys=['floor','wall','ceiling'];
const surfaceModes=[
 ['oak','herringbone','tile','concrete'],
 ['plaster','paint','brick','tile','wallpaper'],
 ['matte','satin','concrete']
];
const clearHeight=2.65;
const defaultTones=['#cba988','#ece7df','#f6f5f2'];
function colourPalette(labels,finishes,panes){
  const px=new Uint8Array(256*4*4);
  for(let i=0;i<labels.length;i++){
    const custom=i?finishes?.rooms?.[labels[i]]:null;
    for(let k=0;k<3;k++){
      const tag=surfaceKeys[k], node=custom?.[tag]||finishes?.[tag]||{};
      const rgb=/^#[0-9a-f]{6}$/i.test(node.color)?node.color:defaultTones[k];
      const ix=(i+256*k)*4;
      for(let j=0;j<3;j++)px[ix+j]=Number.parseInt(rgb.slice(1+2*j,3+2*j),16);
      const mode=Math.max(0,surfaceModes[k].indexOf(node.type));
      px[ix+3]=mode*16+clip(Math.round((Number(node.scale)||1)*10)-5,0,15);
    }
  }
  // The fourth row holds a fixed façade colour and compact window descriptors.
  // No extra WebGL samplers, reflection framebuffers or off-site assets.
  px.set([224,222,213,5],3*256*4);
  if(panes) for(let j=1;j<Math.min(64,panes.length);j++){
    const list=panes[j]||[];
    for(let k=0;k<Math.min(4,list.length);k++)px.set(list[k].packed,(3*256+4*j+k)*4);
  }
  return px;
}
function makeZones(m,N,left,front,ppm,raster,walls=m.floor.walls){
  const cells=new Uint8Array(N*N), owners=new Uint8Array(N*N);
  const labels=[null], queue=new Int32Array(N*N);
  const coord=(x,z)=>clip(Math.floor((x-left)*ppm),0,N-1)+N*clip(Math.floor((z-front)*ppm),0,N-1);
  // Fill the concave floor polygons by horizontal scanline. Balconies and
  // porches never receive the finishes of the neighbouring apartment.
  for(const poly of m.insideSlabs) {
    for(let j=0;j<N;j++){
      const z=front+(j+.5)/ppm,xs=[];
      for(let i=0;i<poly.length;i++){
        const [x0,z0]=poly[i],[x1,z1]=poly[(i+1)%poly.length];
        if((z0>z)!==(z1>z))xs.push(x0+(z-z0)*(x1-x0)/(z1-z0));
      }
      xs.sort((a,b)=>a-b);
      for(let k=1;k<xs.length;k+=2){
        const x0=clip(Math.ceil((xs[k-1]-left)*ppm-.5),0,N);
        const x1=clip(Math.ceil((xs[k]-left)*ppm-.5),0,N);
        cells.fill(1,j*N+x0,j*N+x1);
      }
    }
  }
  for(const w of walls) {
    const s=axis(w.a,w.b);if(!s)continue;
    raster({...s,from:0,to:s.length,half:(+w.thickness||.12)*.5},.38/ppm,i=>{cells[i>>2]=2;});
  }
  let end=0;
  const seeds=[-1];
  const rooms=m.floor.finishRooms||m.floor.rooms||[];
  for(const room of rooms){
    if(labels.length>=256||!valid(room.at)||room.label==null)continue;
    const label=String(room.label), seed=coord(...room.at);
    let at=seed;
    if(cells[at]!==1||owners[at]) {
      // Only a tiny correction for a point falling on a grid cell boundary.
      let d=Infinity;
      const radius=Math.ceil(.24*ppm);
      for(let j=-radius;j<=radius;j++)for(let i=-radius;i<=radius;i++){
        const p=seed+i+j*N;
        if(cells[p]===1&&!owners[p]&&i*i+j*j<d){d=i*i+j*j;at=p;}
      }
      if(!Number.isFinite(d))continue;
    }
    const l=labels.length;labels.push(label);seeds.push(at);owners[at]=l;queue[end++]=at;
  }
  function grow(target){
    let start=0;
    while(start<end){
      const p=queue[start++], owner=owners[p];
      for(let k=0;k<4;k++){
        const q=p+(k===0?-1:k===1?1:k===2?-N:N);
        if((k===0&&p%N===0)||(k===1&&p%N===N-1))continue;
        if(cells[q]===target&&!owners[q]){owners[q]=owner;queue[end++]=q;}
      }
    }
  }
  grow(1);
  // Extend each finish just into its own side of a wall. This keeps both
  // sides independent even when an edited wall is diagonal.
  grow(2);
  return {owners,labels,coord,cells,seeds};
}
// A doorway changes access but not the room finish. Only a genuinely
// cleared run of an original partition can join finish zones.
const finishSourceCache=new WeakMap();
function unifyFinishZones(m,zones,N,left,front,ppm,raster) {
  const baseWalls=m.floor.finishBaseWalls;
  if(!Array.isArray(baseWalls))return zones;
  const byId=new Map(m.floor.walls.map(w=>[w.id,w]));
  const moved=w=>{
    const v=byId.get(w.id);
    const near=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1])<.025;
    return !v||!((near(w.a,v.a)&&near(w.b,v.b))||(near(w.a,v.b)&&near(w.b,v.a)));
  };
  const boundaries=baseWalls.filter(moved);
  if(!boundaries.length)return zones;
  const gridKey=[N,left,front,ppm].join('/');
  let old=finishSourceCache.get(baseWalls);
  if(old?.key!==gridKey){
    old={key:gridKey,zone:makeZones(m,N,left,front,ppm,raster,baseWalls)};
    finishSourceCache.set(baseWalls,old);
  }
  const before=old.zone,{owners,labels,coord,cells,seeds}=zones;
  const index=new Map(labels.map((label,j)=>[label,j]));
  const parent=labels.map((_,j)=>j);
  const root=j=>{while(j!==parent[j])j=parent[j];return j;};
  const parents=(a,b)=>{if(root(a)!==root(b))parent[root(b)]=root(a);};
  const components=new Int32Array(cells.length), queue=new Int32Array(cells.length);
  let comp=0;
  function component(i) {
    if(cells[i]!==1)return 0;
    if(components[i])return components[i];
    let begin=0,end=1;queue[0]=i;components[i]=++comp;
    while(begin<end){
      const p=queue[begin++];
      for(let k=0;k<4;k++){
        if((k===0&&p%N===0)||(k===1&&p%N===N-1))continue;
        const q=p+(k===0?-1:k===1?1:k===2?-N:N);
        if(cells[q]===1&&!components[q]){components[q]=comp;queue[end++]=q;}
      }
    }
    return comp;
  }
  for(const w of boundaries){
    const s=axis(w.a,w.b);
    if(!s||s.length<.28)continue;
    const half=(+w.thickness||.12)*.5;
    const margin=Math.min(.14,s.length*.13), reach=half+.14;
    const steps=Math.max(2,Math.ceil((s.length-2*margin)/.070));
    const dx=(s.length-2*margin)/steps;
    let last='',run=0;
    for(let i=0;i<steps;i++){
      const u=margin+(i+.5)*dx;
      const p1=coord(...point(s,u,-reach)),p2=coord(...point(s,u,reach));
      const a=index.get(before.labels[before.owners[p1]]),b=index.get(before.labels[before.owners[p2]]);
      let pair='';
      if(a&&b&&a!==b&&before.cells[p1]===1&&before.cells[p2]===1){
        // Inspect the entire former wall width: a new partition, even if a
        // little offset, blocks the connection. Doors in it still count as walls.
        const n=Math.max(4,Math.ceil(2*reach*ppm*1.6));
        let clear=true;
        for(let j=0;j<=n;j++)if(cells[coord(...point(s,u,-reach+2*reach*j/n))]!==1){clear=false;break;}
        if(clear){
          const c=component(p1);
          if(c&&c===component(p2)&&c===component(seeds[a])&&c===component(seeds[b])){
            pair=Math.min(a,b)+':'+Math.max(a,b);
          }
        }
      }
      run=pair?(last===pair?run:0)+dx:0;last=pair;
      if(pair&&run>=Math.min(.72,Math.max(.24,(s.length-2*margin)*.65)))parents(a,b);
    }
  }
  const areas=new Map((m.floor.finishRooms||m.floor.rooms||[]).map(r=>[String(r.label),+r.area||0]));
  const tops=new Map();
  for(let i=1;i<labels.length;i++){
    const r=root(i), previous=tops.get(r);
    if(!previous||(areas.get(labels[i])||0)>(areas.get(labels[previous])||0)||
      ((areas.get(labels[i])||0)===(areas.get(labels[previous])||0)&&i<previous))tops.set(r,i);
  }
  const remap=labels.map((_,j)=>tops.get(root(j))||j);
  if(remap.some((x,j)=>x!==j)){
    // Use the canonical zone for every surface and the window-light pass, but
    // retain actual plan room names for the navigation label.
    zones.roomOwners=owners.slice();
    for(let i=0;i<owners.length;i++)owners[i]=remap[owners[i]];
  }
  return zones;
}
function effectiveRoom(model,x,z) {
  if(!model || !model.insideSlabs.some(poly=>inside(x,z,poly)))return null;
  const {coord,owners,roomOwners,labels}=model.map;
  return labels[(roomOwners||owners)[coord(x,z)]]??null;
}

function bakeLight(m) {
  const {x,z,X,Z}=m.bounds,span=Math.max(1,X-x,Z-z)+2,N=clip(Math.ceil(span*20),96,512);
  const left=x-1,front=z-1,ppm=N/span;
  const data=new Uint8Array(N*N*4); data.fill(255);
  for(let i=0;i<N*N;i++)data[i*4+2]=0;
  const raster=(s,d,fn)=>{
    const [a,b]=point(s,s.from), [c,e]=point(s,s.to);
    const u0=Math.max(0,Math.floor((Math.min(a,c)-left-d-s.half)*ppm));
    const u1=Math.min(N,Math.ceil((Math.max(a,c)-left+d+s.half)*ppm));
    const v0=Math.max(0,Math.floor((Math.min(b,e)-front-d-s.half)*ppm));
    const v1=Math.min(N,Math.ceil((Math.max(b,e)-front+d+s.half)*ppm));
    for(let v=v0;v<v1;v++) for(let u=u0;u<u1;u++) {
      const px=left+(u+.5)/ppm,pz=front+(v+.5)/ppm;
      const q=distance(s,px,pz);
      if(q<=d) fn(4*(u+v*N),q);
    }
  };
  const shadeX=new Uint8Array(N*N),shadeZ=new Uint8Array(N*N);
  const local=new Uint8Array(N*N*4);
  const {owners,labels,coord,roomOwners}=unifyFinishZones(m,makeZones(m,N,left,front,ppm,raster),N,left,front,ppm,raster);
  const nearest=new Float32Array(N*N);nearest.fill(Infinity);
  for(const w of m.floor.walls) {
    const s=axis(w.a,w.b);if(!s)continue;
    const heading=(Math.round(Math.atan2(s.uz,s.ux)*256/Math.PI)+256)%256;
    raster({...s,from:0,to:s.length,half:(+w.thickness||.12)*.5},.172,(i,d)=>{
      if(d<nearest[i>>2]){nearest[i>>2]=d;local[i+3]=heading;}
    });
  }
  for(const s of m.solid) raster(s,1.3,(i,d)=>{
    const ao=Math.exp(-d*4.85);
    data[i]=Math.min(data[i],255-101*ao);
    data[i+1]=Math.min(data[i+1],255-54*ao);
    const channel=Math.abs(s.ux)>.707?shadeZ:shadeX;
    channel[i>>2]=Math.max(channel[i>>2],255*Math.exp(-d*4.1));
  });
  const soft=(n)=>{const a=clip(n,0,1);return a*a*(3-2*a);};
  for(let i=0;i<owners.length;i++){
    local[i*4]=owners[i];
    local[i*4+1]=Math.min(shadeX[i],shadeZ[i]);
    local[i*4+2]=128; // Signed trim proximity: window < 128, doorway > 128.
    data[i*4+3]=128;
  }
  // An illustrative afternoon sky. Each opening is projected in metres,
  // with jamb depth, muntin silhouettes and a feathered penumbra. No claim
  // is made about site azimuth, dates or code-compliant sunlight duration.
  const panes=[];
  for(const s of m.lights){
    const mid=(s.from+s.to)*.5, width=s.to-s.from;
    const hand=m.insideSlabs.some(poly=>inside(...point(s,mid,s.half+.11),poly))?1:-1;
    const nx=-s.uz*hand,nz=s.ux*hand;
    const owner=owners[coord(...point(s,mid,hand*(s.half+.15)))];
    // Footprints are in metres. Only reflect actual apertures in this room.
    // All façade openings here run parallel to one of the two plan axes.
    if(owner && Math.abs(s.ux*s.uz)<.001){
      const [x0,z0]=point(s,mid),flip=Math.abs(s.ux)>.5;
      const packed=[Math.round((x0-left)*255/span),Math.round((z0-front)*255/span),
        Math.min(127,Math.round(width*50))+(flip?128:0),s.bottom<.2?255:128];
      (panes[owner]??=[]).push({x:x0,z:z0,flip,w:width*.5,lo:s.bottom,hi:s.top,packed});
    }
    const perpendicular=nx+.285*nz, along=s.ux+.285*s.uz;
    const strength=Math.min(1,s.area*.593+.18);
    raster(s,6.4,(i,d)=>{
      const p=i>>2,dx=left+(p%N+.5)/ppm-s.x,dz=front+((p/N|0)+.5)/ppm-s.z;
      const alongWin=dx*s.ux+dz*s.uz,depth=dx*nx+dz*nz;
      if(depth<-.06)return;
      const reach=owner&&owners[p]!==owner ? .145 : 1;
      const sky=220*strength*Math.exp(-d*d*.173)*reach;
      data[i+2]=Math.min(255,data[i+2]+sky*(1-data[i+2]/299));
      if(perpendicular<.4||reach!==1)return;
      const travel=depth/perpendicular;
      const aperture=alongWin-s.from-travel*along;
      const reveal=s.half*Math.abs(along/perpendicular);
      const above=travel*.765, penumbra=.024+Math.abs(travel)*.018;
      if(aperture<-.22||aperture>width+.22||above>s.top+.25||above<s.bottom-.25)return;
      const margin=Math.min(aperture,width-aperture)-reveal-.044;
      const vertical=Math.min(above-s.bottom-.074,s.top-above-.074);
      let direct=soft(.5+margin/(2*penumbra))*soft(.5+vertical/(2*penumbra));
      if(s.divs>1) {
        const c=aperture/width*s.divs;
        const bar=Math.abs(c-Math.round(c))*width/s.divs;
        direct*=.16+.84*soft((bar-.016)/(.52*penumbra));
      }
      data[i+3]=Math.max(data[i+3],128+127*direct);
    });
  }
  // Contact softening, only at the existing jambs and sills. Positions are
  // sampled from the same opening data as the solid wall and do not move it.
  for(const w of m.floor.walls) {
    if(!w.openings?.length)continue;
    const s=axis(w.a,w.b);
    if(!s)continue;
    for(const o of w.openings){
      const door=o.type==='door';
      if(!door&&o.type!=='window')continue;
      const from=o.offset,to=o.offset+o.width,half=(+w.thickness||.12)*.5;
      raster({...s,from,to,half},.24,(i,d)=>{
        const q=Math.max(0,d-(door?.046:.022));
        const force=Math.round(127*Math.exp(-q*(door?20:14)));
        if(force>Math.abs(local[i+2]-128)) local[i+2]=128+(door?force:-force);
      });
    }
  }
  if(!m.well)for(const s of m.cutout) raster(s,.008,i=>{data[i+3]=0;});
  const palette=colourPalette(labels,m.floor.finishes,panes);
  return {N,left,front,span,data,owners,labels,coord,local,palette,panes,roomOwners};
}

let woodCache;
function woodTexture() {
  if(woodCache) return woodCache;
  const n=512, wood=new Uint8Array(n*n*4);
  let seed=38172;
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  for(let p=0;p<16;p++) {
    const offset=Math.floor(rand()*245), hue=rand()*21-10;
    const grain=Array.from({length:32},()=>rand()*5-2.5);
    for(let y=0;y<n;y++) for(let dx=0;dx<32;dx++) {
      const x=p*32+dx,j=(y+offset)%256;
      const bend=Math.sin(y*TAU/n+9*p);
      const a=dx+bend*2+Math.sin(y*4*TAU/n+dx*.06)*.63;
      const arch=Math.sqrt((a-14)*(a-14)+.008*(j-105)*(j-105)+21);
      let value=192+hue+grain[dx]+(rand()-.5)*6+2*Math.sin(a*.81)+3*Math.sin(a*2.35);
      value+=3.8*Math.sin(arch*1.6+bend)+2.2*Math.sin(arch*2.74+a*.51);
      value+=y+offset>=256&&y+offset<512?5:-5;
      if(dx===0||j===0) value-=29;
      else if(dx===1||j===1) value+=7;
      const i=(y*n+x)*4;
      wood[i]=value+7;wood[i+1]=value-13;wood[i+2]=value-36;wood[i+3]=255;
    }
  }
  return woodCache=wood;
}

const VERTEX = `
attribute vec3 aVertex;
attribute vec3 aColor;
attribute float aKind;
uniform vec3 uEye;
uniform vec4 uAngles;
uniform vec2 uScale;
varying vec3 world;
varying vec3 diffuse;
varying float kind;
void main(){
  world=aVertex;
  diffuse=aColor/255.0;
  kind=aKind;
  vec3 p=aVertex-uEye;
  float x=p.x*uAngles.x+p.z*uAngles.y;
  float d=p.x*uAngles.y-p.z*uAngles.x;
  float y=p.y*uAngles.z-d*uAngles.w;
  float z=d*uAngles.z+p.y*uAngles.w;
  gl_Position=vec4(x*uScale.x,y*uScale.y,z*1.00013-0.052,z);
}`;
const FRAGMENT = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
varying vec3 world;
varying vec3 diffuse;
varying float kind;
uniform sampler2D uLight;
uniform sampler2D uWood;
uniform sampler2D uSwatches;
uniform sampler2D uZones;
uniform sampler2D uPalette;
uniform float uGrid;
uniform vec3 uMap;
uniform vec3 uEye;
uniform vec4 uAngles;
uniform float uHeight;
uniform float uCut;
float joints(vec2 uv, float d){
  vec2 edge=abs(fract(uv+.5)-.5);
  float aa=min(.076,.0016+.0017*d+.00033*d*d);
  return (1.-smoothstep(.0008,.0008+aa,min(edge.x,edge.y)))*min(1.,.0045/aa);
}
// Trace the mirror ray towards each window in this room. The velvet edge
// softens with distance: a satin finish, not a second mirror image of the sky.
float sheen(float room,float rough){
  if(room<.5||room>63.5||uEye.y<=.01)return 0.;
  vec2 slope=world.xz-uEye.xz;
  float light=0.;
  for(int j=0;j<4;j++){
    vec4 slot=texture2D(uPalette,vec2((room*4.+float(j)+.5)/256.,.875));
    if(slot.a<.1)break;
    vec2 gap=uMap.xy+slot.xy/uMap.z-world.xz;
    bool flip=slot.b>.5;
    vec2 v=flip?slope.yx:slope;
    vec2 pane=flip?gap.yx:gap;
    float t=pane.x/(abs(v.x)<.001?.001:v.x);
    if(t<=0.||t>5.)continue;
    float h=t*uEye.y;
    float halfWidth=mod(floor(slot.b*255.+.5),128.)*.01;
    float lo=slot.a>.8?0.:.86;
    float hi=slot.a>.8?2.10:2.36;
    float blur=.12+rough*(abs(pane.x)+t*.65);
    float offset=abs(v.y*t-pane.y);
    float horizontal=1.-smoothstep(halfWidth-blur,halfWidth+blur,offset);
    float vertical=smoothstep(lo-blur,lo+blur,h)*(1.-smoothstep(hi-blur,hi+blur,h));
    float divider=halfWidth>.65?.74+.26*smoothstep(0.,blur*.53,offset):1.;
    light+=horizontal*vertical*divider;
  }
  return min(1.,light);
}
void main(){
  vec2 uv=clamp((world.xz-uMap.xy)*uMap.z,vec2(0.),vec2(1.));
  vec4 light=texture2D(uLight,uv);
  vec4 field=texture2D(uZones,uv);
  // Palette indices and wall headings must not interpolate across a doorway.
  vec4 zone=texture2D(uZones,(floor(uv*uGrid)+.5)/uGrid);
  bool facade=abs(kind-12.)<.2;
  float layer=facade?3.:kind<.5||abs(kind-11.)<.2?1.:kind<1.5?0.:2.;
  vec4 sw=texture2D(uPalette,vec2(((facade?0.:zone.r*255.)+.5)/256.,(layer+.5)*.25));
  float code=floor(sw.a*255.+.5), mode=floor(code/16.);
  float scale=(mod(code,16.)+5.)*.1;
  vec3 c=diffuse;
  float day=light.b;
  float sun=clamp((light.a-.50196)*2.008,0.,1.);
  float rel=clamp(world.y/uHeight,0.,1.);
  float d=distance(world,uEye);
  float shoulder=1.-.52*smoothstep(2.,8.,d);
  if(abs(kind-uCut)<.2 && light.a<.5)discard;
  if((abs(kind-1.)<.2&&uEye.y<0.)||(abs(kind-2.)<.2&&uEye.y>=uHeight))discard;
  if(facade||kind<.5||abs(kind-11.)<.2){
    float angle=zone.a*3.1293208;
    vec2 tangent=vec2(cos(angle),sin(angle));
    vec2 wall=vec2(dot(world.xz,tangent),world.y)/scale;
    vec4 coat=texture2D(uSwatches,wall/2.16);
    float grain=coat.b-.502;
    c=sw.rgb;
    if(mode<1.5)c+=grain*(mode<.5?.29:.125)*shoulder;
    else if(mode<2.5) {
      float mortar=smoothstep(.817,.87,coat.a);
      c=mix(c*(1.+(coat.a-.647)*1.12*shoulder),vec3(.797,.778,.743),mortar);
    }else if(mode<3.5) {
      c+=grain*.075;
      c*=1.-.19*joints(wall/vec2(.6,.3),d);
    }else{
      float q=fract(wall.x/.106);
      c*=.948+.066*smoothstep(.46,.51,q)-.032*step(.921,q);
      c+=grain*.11*shoulder;
    }
    float shade=diffuse.r/(diffuse.r-diffuse.b>.09?.882353:.929412);
    float ledge=1.-.195*exp(-max(world.y,0.)*2.7)-.142*exp(-max(0.,uHeight-world.y)*4.8)-.09*exp(-abs(world.y-.09)*55.);
    // The face containing a window is backlit. The adjoining returns receive
    // a broader, cooler sky bounce and a warmer floor bounce at ankle level.
    float side=.908+.065*rel+day*(.23-.213*abs(tangent.y));
    float bounce=(1.-rel)*(1.+day*.88);
    float trim=(field.b-.50196)*2.008;
    float jamb=max(trim,0.)*exp(-max(world.y-2.135,0.)*24.);
    float sill=max(-trim,0.)*exp(-abs(world.y-.817)*10.);
    c*=shade*ledge*side*(1.-.214*field.g)*(1.-.19*jamb-.25*sill);
    c+=vec3(.041,.025,.009)*bounce+vec3(.018,.029,.047)*day;
    if(facade)c*=.97;
  }else if(kind<1.5){
    vec2 p=world.xz/scale;
    c=sw.rgb;
    float gloss=.067;
    float polish=1.;
    if(mode<1.5) {
      float t=mode<.5?texture2D(uWood,p/3.2).r-.7804:
        texture2D(uSwatches,vec2(p.x+p.y,p.y-p.x)*.22097087).r-.7098;
      c+=(vec3(.39)+.56*c)*(t*shoulder);
      polish=clamp(1.+2.6*t,.65,1.24);
    }else{
      float grain=texture2D(uSwatches,p/2.16).b-.502;
      c+=(mode<2.5?.175:.54)*grain*shoulder;
      if(mode<2.5){
        float tone=texture2D(uSwatches,(floor(p/.6)+.5)/8.).g-.655;
        c+=tone*.50;
        c*=1.-.23*joints(p/.60,d);
        gloss=.12;
      }else gloss=.026;
    }
    float view=1.-abs(normalize(world-uEye).y);
    float reflected=sheen(floor(zone.r*255.+.5),mode<1.5?.166:mode<2.5?.125:.31);
    float glint=gloss*view*view*(.31+day);
    c*=light.r*(.779+day*.219);
    c+=vec3(.89,.93,1.)*glint;
    c=mix(c,vec3(.97,.975,1.),(1.55+view*view*5.)*reflected*gloss*polish*light.r);
    c+=(vec3(1.,.90,.714)*.126+.168*c)*sun;
  }else if(kind<2.5){
    c=sw.rgb;
    float grain=texture2D(uSwatches,world.xz/(2.16*scale)).b-.502;
    c+=grain*shoulder*(mode>1.5?.58:.086);
    c*=light.g*(.849+.11*day)*(1.-.069*field.g);
    c+=vec3(.029,.020,.013)+vec3(.034,.025,.014)*min(1.,day+.306*sun);
    if(abs(mode-1.)<.5)c+=vec3(.019,.028,.034)*day;
  }else if(kind<3.5||abs(kind-6.)<.2){
    vec3 ray=normalize(world-uEye);
    float t=smoothstep(-.02,.52,ray.y);
    c=mix(vec3(.986,.973,.925),vec3(.497,.718,.914),t);
    float horizon=smoothstep(-.34,.04,ray.y);
    c=mix(vec3(.66,.728,.70),c,horizon);
    if(kind<3.5){
      float fresnel=1.-min(1.,abs(ray.x));
      c=mix(c,vec3(.948,.966,.998),.10+fresnel*fresnel*.25);
      c+=vec3(.034,.026,.008)*(1.-smoothstep(0.,.11,abs(ray.y)));
    }
  }else if(kind<4.5||abs(kind-9.)<.2||abs(kind-10.)<.2){
    if(abs(kind-9.)<.2) {
      c=vec3(.754,.671,.552)*diffuse.r/.662745;
      c+=.37*(texture2D(uWood,vec2(world.x+world.z,world.y)/2.).r-.78);
    }else if(abs(kind-10.)<.2) {
      c=vec3(.898,.884,.842)*(.87+.16*diffuse.r);
    }
    c*=.829+day*.16;
    c*=1.-.154*field.g;
    if(abs(kind-10.)<.2)c*=.89+.127*smoothstep(.002,.055,world.y);
    if(kind<4.5)c*=.937+.069*rel;
  }else if(kind>6.5&&kind<7.5){
    c=mix(c,vec3(.92,.948,.964),smoothstep(2.,21.,d));
  }else if(kind>7.5){
    c*=(.85+.15*light.g)*(1.-.087*joints(world.xz*2.,d));
    }else{
    float pore=texture2D(uSwatches,vec2(world.x+world.z,world.z+world.y)/1.44).b-.502;
    c+=pore*.24;
    c*=.874+.153*day-.08*field.g;
  }
  // A soft shoulder preserves detail in sunlit neutral surfaces.
  vec3 hi=max(c-.916,vec3(0.));
  c=c-hi+hi/(1.+12.*hi);
  float haze=.067*smoothstep(5.,21.,d);
  vec3 ray=normalize(world-uEye);
  float edge=max(0.,1.-dot(ray,vec3(uAngles.y*uAngles.z,uAngles.w,-uAngles.x*uAngles.z)));
  c=mix(c,vec3(.88,.89,.88),haze)*(1.-.30*edge*edge);
  gl_FragColor=vec4(c,1.);
}`;
function camera(canvas,pose,m) {
  const ratio=canvas.width/canvas.height;
  // Optical zoom is a multiplier on focal length only. Both renderers and
  // both storeys share this projection; eye, bearing and physics never move.
  const fy=(pose.zoom??1)/Math.tan(clip(1.11/Math.pow(ratio/1.53,.22),.92,1.54)/2);
  return {x:pose.x,y:Math.min(1.61,m.height-.27)+pose.step,z:pose.z,fx:fy/ratio,fy,
    ca:Math.cos(pose.yaw),sa:Math.sin(pose.yaw),cp:Math.cos(pose.pitch),sp:Math.sin(pose.pitch)};
}
function seePeer(m,pose) {
  return !!m.peer && (Math.abs(pose.step)>.001 || m.cutout.some(s=>distance(s,pose.x,pose.z)<6) || m.outside.some(e=>inside(pose.x,pose.z,e.polygon)));
}
function gpuRenderer(canvas) {
  const gl=canvas.getContext('webgl',{antialias:true,alpha:false,depth:true,preserveDrawingBuffer:false,powerPreference:'low-power'});
  if(!gl) return null;
  let program,wood,swatches,loc,pairs=[];
  let lost=false;
  function shader(type,source) {
    const s=gl.createShader(type);
    gl.shaderSource(s,source);gl.compileShader(s);
    if(!gl.getShaderParameter(s,gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(s));
    return s;
  }
  function upload(unit,tx,n,buffer,mipmap) {
    gl.activeTexture(gl.TEXTURE0+unit);gl.bindTexture(gl.TEXTURE_2D,tx);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,n,n,0,gl.RGBA,gl.UNSIGNED_BYTE,buffer);
    const wrap=mipmap?gl.REPEAT:gl.CLAMP_TO_EDGE;
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,wrap);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,wrap);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,mipmap?gl.LINEAR_MIPMAP_LINEAR:gl.LINEAR);
    if(mipmap) gl.generateMipmap(gl.TEXTURE_2D);
  }
  function setup() {
    program=gl.createProgram();
    const vert=shader(gl.VERTEX_SHADER,VERTEX),frag=shader(gl.FRAGMENT_SHADER,FRAGMENT);
    gl.attachShader(program,vert);gl.attachShader(program,frag);
    gl.linkProgram(program);
    gl.deleteShader(vert);gl.deleteShader(frag);
    if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));
    gl.useProgram(program);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LESS);
    gl.clearColor(.82,.88,.90,1);
    pairs=[0,1].map(()=>({buffer:gl.createBuffer(),light:gl.createTexture(),zones:gl.createTexture(),palette:gl.createTexture(),model:null}));
    wood=gl.createTexture();
    upload(1,wood,512,woodTexture(),true);
    swatches=gl.createTexture();
    upload(2,swatches,512,finishTexture(),true);
    loc=Object.fromEntries(['uEye','uAngles','uScale','uHeight','uMap','uLight','uWood','uCut','uSwatches','uZones','uPalette','uGrid'].map(key=>[key,gl.getUniformLocation(program,key)]));
    gl.uniform1i(loc.uLight,0);gl.uniform1i(loc.uWood,1);gl.uniform1i(loc.uSwatches,2);
    gl.uniform1i(loc.uZones,3);gl.uniform1i(loc.uPalette,4);
  }
  function layer(m,pose,index) {
    const pair=pairs[index];
    gl.bindBuffer(gl.ARRAY_BUFFER,pair.buffer);
    for(const [name,n,offset] of [['aVertex',3,0],['aColor',3,12],['aKind',1,24]]) {
      const index=gl.getAttribLocation(program,name);
      gl.enableVertexAttribArray(index);gl.vertexAttribPointer(index,n,gl.FLOAT,false,28,offset);
    }
    if(pair.model!==m) {
      gl.bufferData(gl.ARRAY_BUFFER,m.vertices,gl.STATIC_DRAW);
      upload(0,pair.light,m.map.N,m.map.data,false);
      upload(3,pair.zones,m.map.N,m.map.local,false);
      pair.model=m;
    } else {
      gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,pair.light);
      gl.activeTexture(gl.TEXTURE0+3);gl.bindTexture(gl.TEXTURE_2D,pair.zones);
    }
    gl.uniform3f(loc.uMap,m.map.left,m.map.front,1/m.map.span);
    gl.uniform1f(loc.uHeight,m.height);
    gl.activeTexture(gl.TEXTURE0+4);gl.bindTexture(gl.TEXTURE_2D,pair.palette);
    if(pair.uploaded!==m.map.palette) {
      gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,256,4,0,gl.RGBA,gl.UNSIGNED_BYTE,m.map.palette);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.NEAREST);
      pair.uploaded=m.map.palette;
    }
    gl.uniform1f(loc.uGrid,m.map.N);
    gl.uniform1f(loc.uCut,+m.floor.id===1?CEILING:FLOOR);
    const v=camera(canvas,pose,m);
    gl.uniform3f(loc.uEye,v.x,v.y,v.z);
    gl.uniform4f(loc.uAngles,v.ca,v.sa,v.cp,v.sp);
    gl.uniform2f(loc.uScale,v.fx,v.fy);
    gl.drawArrays(gl.TRIANGLES,0,m.vertices.length/7);
  }
  function draw(m,pose) {
    if(lost||gl.isContextLost())return;
    gl.viewport(0,0,canvas.width,canvas.height);
    gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
    layer(m,pose,0);
    if(seePeer(m,pose))layer(m.peer,{...pose,step:pose.step+m.peerShift},1);
  }
  setup();
  const onLost=e=>{e.preventDefault();lost=true;};
  const restore=()=>{lost=false;setup();canvas.dispatchEvent(new Event('walkredraw'));};
  canvas.addEventListener('webglcontextlost',onLost);
  canvas.addEventListener('webglcontextrestored',restore);
  return {draw,cap:2100000,movingCap:1050000,dispose() {
    canvas.removeEventListener('webglcontextlost',onLost);
    canvas.removeEventListener('webglcontextrestored',restore);
    for(const pair of pairs){gl.deleteBuffer(pair.buffer);gl.deleteTexture(pair.light);gl.deleteTexture(pair.zones);gl.deleteTexture(pair.palette);}
    gl.deleteTexture(wood);gl.deleteTexture(swatches);gl.deleteProgram(program);
  }};
}

// Software fallback: the same triangles, clipping against the near plane and
// perspective-correct depth. Useful when WebGL is disabled on the device.
function softwareRenderer(canvas) {
  const ctx=canvas.getContext('2d',{alpha:false});
  if(!ctx)throw Error('Canvas 2D недоступен');
  let image,depth,pixels;
  const wood=woodTexture(),mat=finishTexture();
  const tone=Uint8Array.from({length:512},(_,n)=>{const a=Math.max(0,n-233.58);return Math.round(n-a+a/(1+a*12/255));});
  const cosLookup=Float32Array.from({length:256},(_,i)=>Math.cos(i*Math.PI/256));
  const sinLookup=Float32Array.from({length:256},(_,i)=>Math.sin(i*Math.PI/256));
  const ramp=(q)=>{q=clip(q,0,1);return q*q*(3-2*q);};
  function reflection(panes,camera,x,z,rough) {
    if(!panes || camera.y<=.01)return 0;
    let result=0;
    for(let i=0;i<panes.length;i++){
      const pane=panes[i],dx=x-camera.x,dz=z-camera.z;
      const distance=pane.flip ? pane.z-z:pane.x-x;
      const normal=pane.flip ? dz:dx;
      const k=distance/normal;
      if(!(k>0 && k<5))continue;
      const h=k*camera.y,blur=.12+rough*(Math.abs(distance)+k*.65);
      if(h<pane.lo-blur||h>pane.hi+blur)continue;
      const u=Math.abs(pane.flip ? dx*k+x-pane.x:dz*k+z-pane.z);
      if(u>pane.w+blur)continue;
      const across=ramp(.5+(pane.w-u)/(2*blur));
      const height=ramp(.5+(h-pane.lo)/(2*blur))*ramp(.5+(pane.hi-h)/(2*blur));
      const divider=pane.w>.65?.74+.26*ramp(u/(blur*.53)):1;
      result+=across*height*divider;
    }
    return Math.min(result,1);
  }
  function joint(x,y,d) {
    const q=Math.min(Math.abs(x-Math.round(x)),Math.abs(y-Math.round(y)));
    const aa=Math.min(.076,.0016+.0017*d+.00033*d*d);
    return (1-ramp((q-.0008)/aa))*Math.min(1,.0045/aa);
  }
  // Reuse a tiny lookup instead of exponentials for each painted wall pixel.
  const jambFade=Float32Array.from({length:512},(_,j)=>.19*Math.exp(-Math.max(clearHeight*j/511-2.135,0)*24));
  const sillFade=Float32Array.from({length:512},(_,j)=>.25*Math.exp(-Math.abs(clearHeight*j/511-.817)*10));
  function timber(atlas,s,u) {
    s-=.5;u-=.5;
    const x=Math.floor(s),y=Math.floor(u),fx=s-x,fy=u-y;
    const a=4*(x&511),b=4*((x+1)&511),c=(y&511)*2048,d=((y+1)&511)*2048;
    return ((1-fx)*atlas[a+c]+fx*atlas[b+c])*(1-fy)+((1-fx)*atlas[a+d]+fx*atlas[b+d])*fy;
  }
  function layer(m,pose,fresh) {
    const w=canvas.width,h=canvas.height;
    if(!image||image.width!==w||image.height!==h) {
      image=ctx.createImageData(w,h);
      depth=new Float32Array(w*h);
      pixels=new Uint32Array(image.data.buffer);
    }
    if(fresh){pixels.fill(0xffe6e0d1);depth.fill(0);}
    const v=camera(canvas,pose,m),sx=v.fx*w*.5,sy=v.fy*h*.5;
    const map=m.map,light=map.data,n=map.N;
    const zones=map.local,palette=map.palette;
    const cut=+m.floor.id===1?CEILING:FLOOR;
    function project([x,y,z]) {
      const dx=x-v.x,dz=z-v.z,up=y-v.y,d=dx*v.sa-dz*v.ca;
      return [dx*v.ca+dz*v.sa,up*v.cp-d*v.sp,up*v.sp+d*v.cp];
    }
    const screen=a=>[w*.5+a[0]*sx/a[2],h*.5-a[1]*sy/a[2],1/a[2]];
    function paint(a,b,c,kind,color) {
      const area=orient(a,b,c);if(Math.abs(area)<.0001)return;
      const accent=kind===ACCENT_FINISH, frame=kind===FRAME_FINISH,baseboard=kind===SKIRT_FINISH;
      const facade=kind===FACADE;
      if(accent||facade)kind=WALL;
      else if(frame||baseboard)kind=TRIM;
      const layerIndex=kind===FLOOR?0:kind===WALL?256:512;
      const wallShade=color[0]/(color[0]-color[2]>23?225:237);
      const x0=Math.max(0,Math.floor(Math.min(a[0],b[0],c[0]))),x1=Math.min(w-1,Math.ceil(Math.max(a[0],b[0],c[0])));
      const y0=Math.max(0,Math.floor(Math.min(a[1],b[1],c[1]))),y1=Math.min(h-1,Math.ceil(Math.max(a[1],b[1],c[1])));
      if(x0>x1 || y0>y1)return;
      const ax=(b[1]-c[1])/area,bx=(c[1]-a[1])/area,ay=(c[0]-b[0])/area,by=(a[0]-c[0])/area;
      let a0=((b[1]-c[1])*(x0+.5-c[0])+(c[0]-b[0])*(y0+.5-c[1]))/area;
      let b0=((c[1]-a[1])*(x0+.5-c[0])+(a[0]-c[0])*(y0+.5-c[1]))/area;
      for(let y=y0;y<=y1;y++,a0+=ay,b0+=by) {
        const cy=(h*.5-y-.5)/sy,forward=v.cp-cy*v.sp,up=v.sp+cy*v.cp;
        // Intersect this scanline with all three half-planes. Large triangles
        // close to the camera no longer walk pixels outside their actual spans.
        let left=0,right=x1-x0;
        const h0=1-a0-b0,hx=-ax-bx;
        if(ax>0)left=Math.max(left,(-.000001-a0)/ax);
        else if(ax<0)right=Math.min(right,(-.000001-a0)/ax);
        else if(a0<-.000001)continue;
        if(bx>0)left=Math.max(left,(-.000001-b0)/bx);
        else if(bx<0)right=Math.min(right,(-.000001-b0)/bx);
        else if(b0<-.000001)continue;
        if(hx>0)left=Math.max(left,(-.000001-h0)/hx);
        else if(hx<0)right=Math.min(right,(-.000001-h0)/hx);
        else if(h0<-.000001)continue;
        left=Math.ceil(left);right=x0+Math.floor(right);
        let f=a0+left*ax,g=b0+left*bx;
        for(let x=x0+left,i=y*w+x;x<=right;x++,f+=ax,g+=bx,i++) {
          const q=c[2]+f*(a[2]-c[2])+g*(b[2]-c[2]);
          if(q<=depth[i])continue;
          const d=1/q,rx=(x+.5-.5*w)/sx;
          const X=v.x+d*(rx*v.ca+forward*v.sa),Z=v.z+d*(rx*v.sa-forward*v.ca),Y=v.y+d*up;
          const mx=(X-map.left)*n/map.span,mz=(Z-map.front)*n/map.span;
          const p=4*(clip(Math.floor(mx),0,n-1)+n*clip(Math.floor(mz),0,n-1));
          if(cut===kind&&light[p+3]<128)continue;
          const day=light[p+2]/255, material=facade?3*256*4:(zones[p]+layerIndex)*4;
          const code=palette[material+3], mode=code>>4, repeat=10/(5+(code&15));
          const shoulder=1-.52*clip((d-2)/6,0,1);
          let r=color[0],green=color[1],blue=color[2],t=1;
          if(kind===WALL||kind===CEILING||kind===FLOOR){
            r=palette[material];green=palette[material+1];blue=palette[material+2];
          }
          if(kind===FLOOR) {
            const s=X*repeat,u=Z*repeat;
            let gloss=.067,polish=1;
            if(mode<2) {
              const grain=mode===0?
                timber(wood,s*160,u*160)-199:
                timber(mat,(s+u)*113.137085,(u-s)*113.137085)-181;
              const a=grain*shoulder;
              r+=(.39+r*.0022)*a;green+=(.39+green*.0022)*a;blue+=(.39+blue*.0022)*a;
              polish=clip(1+grain*.010196,.65,1.24);
            }else{
              const j=((Math.floor(s*237.037037)&511)+512*(Math.floor(u*237.037037)&511))*4+2;
              const g=(mat[j]-128)*shoulder*(mode===2 ? .175:.54);
              r+=g;green+=g;blue+=g;
              if(mode===2){
                const a=(mat[((32+(Math.floor(s/.6)&7)*64)+512*(32+(Math.floor(u/.6)&7)*64))*4+1]-167)*.50;
                r+=a;green+=a;blue+=a;
                t*=1-.23*joint(s/.6,u/.6,d);gloss=.12;
              }else gloss=.026;
            }
            // Sample the sun and contact channels bilinearly in the fallback
            // renderer. Otherwise diagonal window projections show large steps.
            let red=light[p],alpha=light[p+3];
            if(mx>.5&&mx<n-1.5&&mz>.5&&mz<n-1.5) {
              const a=(mx-.5)|0,b=(mz-.5)|0,dx=mx-a-.5,dz=mz-b-.5;
              const q=(a+n*b)*4, o=q+4*n;
              red=((light[q]*(1-dx)+light[q+4]*dx)*(1-dz)+(light[o]*(1-dx)+light[o+4]*dx)*dz);
              alpha=((light[q+3]*(1-dx)+light[q+7]*dx)*(1-dz)+(light[o+3]*(1-dx)+light[o+7]*dx)*dz);
            }
            const sun=clip((alpha-128)/127,0,1),grazing=1-Math.abs(up)/Math.sqrt(rx*rx+cy*cy+1);
            const reflected=reflection(map.panes[zones[p]],v,X,Z,mode<2?.166:mode===2?.125:.31);
            const glint=255*gloss*grazing*grazing*(.31+day);
            const amount=(1.55+grazing*grazing*5)*reflected*gloss*polish*red/255;
            t*=red/255*(.779+day*.219);
            r=r*t+.89*glint;green=green*t+.93*glint;blue=blue*t+glint;
            r+=(247-r)*amount;green+=(249-green)*amount;blue+=(255-blue)*amount;
            r+=(32+r*.168)*sun;green+=(29+green*.168)*sun;blue+=(23+blue*.168)*sun;t=1;
          }else if(kind===CEILING) {
            const j=((Math.floor(X*repeat*237.037037)&511)+512*(Math.floor(Z*repeat*237.037037)&511))*4+2;
            const g=(mat[j]-128)*shoulder*(mode===2 ? .58:.086);
            t=light[p+1]/255*(.849+.11*day)*(1-.069*zones[p+1]/255);
            const b=Math.min(1,day+.306*Math.max(0,(light[p+3]-128)/127));
            r=(r+g)*t+7.40+8.67*b;green=(green+g)*t+5.10+6.38*b;blue=(blue+g)*t+3.32+3.57*b;
            if(mode===1){r+=4.85*day;green+=7.14*day;blue+=8.67*day;}
            t=1;
          }else if(kind===WALL) {
            const direction=zones[p+3],s=(X*cosLookup[direction]+Z*sinLookup[direction])*repeat,u=Y*repeat;
            const j=((Math.floor(s*237.037037)&511)+512*(Math.floor(u*237.037037)&511))*4;
            if(mode===2){
              const value=mat[j+3];
              if(value>215){r=203;green=198;blue=190;}
              else t*=1+(value-165)*.00439*shoulder;
            }else{
              const patina=(mat[j+2]-128)*shoulder*(mode===0 ? .29:mode===4 ? .11:.125);
              if(mode===3)t*=1-.19*joint(s/.60,u/.30,d);
              else if(mode===4){const a=s/.106-Math.floor(s/.106);t*=.948+.066*clip((a-.46)*20,0,1)-(a>.921 ? .032:0);}
              r+=patina;green+=patina;blue+=patina;
            }
            const rel=clip(Y/m.height,0,1);
            const side=.908+.065*rel+day*(.23-.213*Math.abs(sinLookup[direction]));
            const bounce=(1-rel)*(1+day*.88);
            const band=Math.floor(rel*511),proximity=zones[p+2]-128;
            const contact=1-Math.abs(proximity)/127*(proximity>0?jambFade[band]:sillFade[band]);
            t*=wallShade*m.wallFade[band]*side*(1-.214*zones[p+1]/255)*contact;
            r=r*t+10.46*bounce+4.59*day;green=green*t+6.38*bounce+7.40*day;blue=blue*t+2.30*bounce+11.99*day;t=facade?.97:1;
          }else if(kind===GLASS||kind===SKY){
            const len=Math.sqrt(1+rx*rx+cy*cy),dy=up/len;
            const level=ramp((dy+.02)/.54),horizon=ramp((dy+.34)/.38);
            r=168.3+(83.13-124.70*level)*horizon;
            green=185.64+(62.48-65.03*level)*horizon;
            blue=178.5+(57.38-2.81*level)*horizon;
            if(kind===GLASS){
              const fresnel=1-Math.abs((rx*v.ca+forward*v.sa)/len);
              const q=.10+fresnel*fresnel*.25,halo=1-ramp(Math.abs(dy)/.11);
              r+=(241.74-r)*q+8.67*halo;green+=(246.33-green)*q+6.63*halo;blue+=(254.49-blue)*q+2.04*halo;
            }
          }else if(kind===TRIM) {
            if(frame){
              const a=(wood[((Math.floor((X+Z)*256)&511)+512*(Math.floor(Y*256)&511))*4]-199)*.37;
              const b=r/169;
              r=192*b+a;green=171*b+a;blue=141*b+a;
            }else if(baseboard){const a=.87+.16*r/255;r=229*a;green=225*a;blue=215*a;}
            t=(.829+day*.16)*(1-.154*zones[p+1]/255);
            if(baseboard)t*=.89+.127*ramp((Y-.002)/.053);
            else if(!frame)t*=.937+.069*clip(Y/m.height,0,1);
          }else if(kind===GROUND) {
            const a=clip((d-2)/19,0,1);r+=58*a;green+=63*a;blue+=82*a;
          }else if(kind===PAVING) t=(.85+.15*light[p+1]/255)*(1-.087*joint(X*2,Z*2,d));
          else {
            const j=((Math.floor((X+Z)*355.55556)&511)+512*(Math.floor((Z+Y)*355.55556)&511))*4+2;
            const a=(mat[j]-128)*.24;r+=a;green+=a;blue+=a;t=.874+.153*day-.08*zones[p+1]/255;
          }
          const fog=.067*clip((d-5)/16,0,1);
          const edge=1-1/Math.sqrt(1+rx*rx+cy*cy),lens=1-.30*edge*edge;
          r=tone[clip(Math.round(r*t),0,511)];green=tone[clip(Math.round(green*t),0,511)];blue=tone[clip(Math.round(blue*t),0,511)];
          pixels[i]=0xff000000|(((r+(224-r)*fog)*lens)|0)|((((green+(227-green)*fog)*lens)|0)<<8)|((((blue+(224-blue)*fog)*lens)|0)<<16);
          depth[i]=q;
        }
      }
    }
    const visible=[];
    for(const t of m.triangles) {
      const slab=t.kind===FLOOR || t.kind===CEILING;
      if(slab) {
        if((t.kind===FLOOR&&v.y<0)||(t.kind===CEILING&&v.y>=m.height))continue;
      } else if(t.nx*v.x+t.ny*v.y+t.nz*v.z>=t.plane)continue;
      const a=project(t.a),b=project(t.b),c=project(t.c);
      if(a[2]<NEAR && b[2]<NEAR && c[2]<NEAR) continue;
      if(a[0]*v.fx>a[2] && b[0]*v.fx>b[2] && c[0]*v.fx>c[2])continue;
      if(a[0]*v.fx< -a[2] && b[0]*v.fx< -b[2] && c[0]*v.fx< -c[2])continue;
      if(a[1]*v.fy>a[2] && b[1]*v.fy>b[2] && c[1]*v.fy>c[2])continue;
      if(a[1]*v.fy< -a[2] && b[1]*v.fy< -b[2] && c[1]*v.fy< -c[2])continue;
      visible.push({t,a,b,c,dist:t.kind===SKY||t.kind===GROUND?2e6:slab?1e6:a[2]+b[2]+c[2]});
    }
    visible.sort((a,b)=>a.dist-b.dist);
    for(const {a,b,c,t} of visible) {
      if(a[2]>=NEAR && b[2]>=NEAR && c[2]>=NEAR) {
        paint(screen(a),screen(b),screen(c),t.kind,t.color);continue;
      }
      const polygon=[];
      let prev=c;
      for(const next of [a,b,c]) {
        if((prev[2]>=NEAR)!==(next[2]>=NEAR)) {
          const u=(NEAR-prev[2])/(next[2]-prev[2]);
          polygon.push(screen([prev[0]+u*(next[0]-prev[0]),prev[1]+u*(next[1]-prev[1]),NEAR]));
        }
        if(next[2]>=NEAR)polygon.push(screen(next));
        prev=next;
      }
      for(let i=1;i<polygon.length-1;i++)paint(polygon[0],polygon[i],polygon[i+1],t.kind,t.color);
    }
  }
  function draw(m,pose){
    layer(m,pose,true);
    if(seePeer(m,pose))layer(m.peer,{...pose,step:pose.step+m.peerShift},false);
    ctx.putImageData(image,0,0);
  }
  return {draw,cap:872000,movingCap:218000,dispose(){image=depth=pixels=null;}};
}

function elevation(m,x,z) {
  for(const e of m.outside) if(e.walkable&&inside(x,z,e.polygon))return e.y;
  // The straight interpolation follows the pitch of each stair flight without
  // jerking the camera over each individual tread.
  for(const s of m.stairs) {
    const dx=x-s.x,dz=z-s.z;
    const u=dx*s.ux+dz*s.uz,v=dz*s.ux-dx*s.uz;
    if(u>=s.from-.001 && u<=s.to+.001 && Math.abs(v)<=s.half+.003) {
      // Interpolate around the inner corner rather than popping upwards at
      // the turn. The railing keeps the pivot itself out of walking range.
      if(s.pivot)return s.base+s.rise*2/PI*Math.atan2(Math.max(0,s.pivot[1]-z),Math.max(.0001,s.pivot[0]-x));
      return s.base+s.rise*clip(u/s.length,0,1);
    }
  }
  return 0;
}
// Correct only an intended crossing, never yaw, position, or the collision mask.
// In the local door frame u runs along the wall, v across it. Steering fades
// in ahead of the jamb; free sideways motion resumes once past the threshold.
function guideDoor(m,p,dx,dz) {
  const speed=Math.hypot(dx,dz);
  if(!speed)return [dx,dz];
  const a=dx/speed,b=dz/speed;
  let best=Infinity,tx=dx,tz=dz;
  for(const t of m.portals) {
    const x=p.x-t.x,z=p.z-t.z;
    const u=x*t.ux+z*t.uz,v=z*t.ux-x*t.uz;
    const across=b*t.ux-a*t.uz,along=a*t.ux+b*t.uz;
    if(Math.abs(across)<.69)continue; // walking beside a door, not through it
    const ahead=-Math.sign(across)*v;
    if(ahead< -t.depth-.06 || ahead>t.depth+.98)continue;
    const approach=Math.max(0,ahead-t.depth);
    const predicted=u+along*approach/Math.abs(across);
    const lip=t.half+.14;
    if(Math.abs(predicted)>lip || Math.abs(u)>lip+approach*.88)continue;
    const error=Math.abs(predicted)+.68*Math.max(0,ahead)+.18*Math.abs(u);
    if(error>=best)continue;
    const safe=(t.half-RADIUS)*.46;
    // Broad entrances retain the user's chosen lane. A narrow opening needs
    // earlier correction; a slight miss on the jamb slides into the gap.
    const target=clip(predicted,-safe,safe);
    const correction=clip((target-u)/Math.max(.115,approach+.08),-1.42,1.42);
    const blend=clip((.98-approach)/.58,0,1)*clip((ahead+t.depth+.06)/.14,0,1);
    const tangent=along/Math.abs(across)*(1-blend)+correction*blend;
    const normal=Math.sign(across),k=speed/Math.hypot(tangent,normal);
    tx=k*(tangent*t.ux-normal*t.uz);tz=k*(tangent*t.uz+normal*t.ux);
    best=error;
  }
  return [tx,tz];
}
function advance(m,p,dx,dz) {
  // Conservative substeps prevent tunnelling across thin partitions even at low fps.
  const steps=Math.max(1,Math.ceil(Math.hypot(dx,dz)/.049));
  const attempt=(x,z)=>{
    if(!canStand(m,x,z))return false;
    const y=elevation(m,x,z);
    if(Math.abs(y-p.step)>.275)return false;
    p.x=x;p.z=z;p.step=y;
    return true;
  };
  const rawX=dx/steps,rawZ=dz/steps;
  for(let i=0;i<steps;i++) {
    [dx,dz]=guideDoor(m,p,rawX,rawZ);
    if(!attempt(p.x+dx,p.z+dz)) {
      // Slide along either axis and then along angled custom partitions.
      if(Math.abs(dx)>.00001 && attempt(p.x+dx,p.z))continue;
      if(Math.abs(dz)>.00001 && attempt(p.x,p.z+dz))continue;
      for(const s of m.solid) {
        if(distance(s,p.x+dx,p.z+dz)>=RADIUS)continue;
        const u=s.ux*dx+s.uz*dz;
        if(Math.abs(u)>.0001 && attempt(p.x+s.ux*u,p.z+s.uz*u))break;
      }
    }
  }
}

// Hysteresis keeps the visible floor selector stable while turning on the stairs.
// Both meshes share a physical coordinate system; do not jump across an edit.
function transfer(m,p) {
  const peer=m.peer,run=m.sharedFlight;
  if(!peer || !run || distance(run,p.x,p.z)>.002)return null;
  const absolute=p.step+m.level,cut=(m.lower?m.level:peer.level)+m.riseTotal*(m.lower ? .63 : .54);
  if(m.lower?absolute<cut:absolute>cut)return null;
  if(!canStand(peer,p.x,p.z))return null;
  const there=elevation(peer,p.x,p.z);
  if(Math.abs(there+peer.level-absolute)>.002)return null;
  p.step=there;
  return peer;
}

export function createWalk(canvas,{software=false}={}) {
  let renderer=(!software && gpuRenderer(canvas))||softwareRenderer(canvas);
  let model=null,active=true,disposed=false,frame=0,last=0,drag=null;
  const p={x:0,z:0,yaw:0,pitch:-.085,step:0,zoom:1};
  const keys=new Set(), held=(...names)=>names.some(key=>keys.has(key))?1:0;
  const sticks=['moveStick','lookStick'].map(id=>({
    node:document.getElementById?.(id),id:null,x:0,y:0
  }));
  const [motion,gaze]=sticks;
  const steering=()=>keys.size||motion.x||motion.y||gaze.x||gaze.y;
  function viewPitch() {
    // When facing down a flight, keep its treads visible. Fade the assistance
    // out at both ends, and when the user explicitly looks up or down.
    if(!model || p.pitch<=-.51 || p.pitch>=.17)return p.pitch;
    let down=0;
    for(const s of model.stairs) {
      if(!s.rise)continue;
      const dx=p.x-s.x,dz=p.z-s.z;
      const u=dx*s.ux+dz*s.uz,v=Math.abs(dz*s.ux-dx*s.uz);
      const dir=-(Math.sin(p.yaw)*s.ux-Math.cos(p.yaw)*s.uz);
      if(dir<=0 || v>s.half+.14 || u<0 || u>s.length+.8)continue;
      const fade=clip(Math.min(u/.57,(s.length+.8-u)/.8,(s.half+.14-v)/.34),0,1);
      down=Math.max(down,fade*dir*dir);
    }
    const assist=clip(Math.min((p.pitch+.51)/.37,(.17-p.pitch)/.23),0,1);
    return p.pitch-.355*assist*down;
  }
  function getRoomLabel(x=p.x,z=p.z) {return effectiveRoom(model,x,z);}
  function refreshFinishes(floor=model?.floor) {
    if(!model||!floor||disposed)return false;
    const selected=model.floor.id===floor.id?model:model.peer?.floor.id===floor.id?model.peer:null;
    if(!selected)return false;
    selected.map.palette=colourPalette(selected.map.labels,floor.finishes,selected.map.panes);
    invalidate();return true;
  }
  function getPose() {
    const {x,z,yaw}=p,pitch=viewPitch();
    const t=model?.floor.stair;
    const nearStair=!!model&&(model.stairs.some(s=>distance(s,x,z)<.62) || (valid(t)&&Math.hypot(t[0]-x,t[1]-z)<1.55));
    return {x,z,yaw,pitch,nearStair,level:(model?.level||0)+p.step,roomLabel:getRoomLabel()};
  }
  function announce() {
    canvas.dispatchEvent(new CustomEvent('walkpose',{detail:getPose()}));
  }
  function invalidate() {
    if(!frame && model && active && !disposed) frame=requestAnimationFrame(tick);
  }
  // Style belongs to this walker, not to the underlying project geometry.
  let finishMode='existing';
  function getFinish() {return finishMode;}
  function setFinish(name) {
    if(disposed||!finishNames.includes(name)||name===finishMode)return finishMode;
    finishMode=name;
    invalidate();
    canvas.dispatchEvent(new CustomEvent('walkfinish',{detail:{finish:finishMode}}));
    return finishMode;
  }
  function getZoom() {return p.zoom;}
  function setZoom(value) {
    if(disposed||!Number.isFinite(value)||value<=0)return p.zoom;
    const next=Math.abs(value-1)<1e-10?1:clip(value,.62,3);
    if(next!==p.zoom) {
      p.zoom=next;
      canvas.dispatchEvent(new CustomEvent('walkzoom',{detail:{zoom:next}}));
      invalidate();
    }
    return p.zoom;
  }
  function zoomBy(factor) {return setZoom(p.zoom*factor);}
  function resetZoom() {return setZoom(1);}
  function zoomInput(e) {
    // Do not steal page shortcuts, Ctrl+wheel/trackpad pinch or horizontal scroll.
    if(!active||!model||disposed||e.defaultPrevented||e.metaKey||e.ctrlKey||e.altKey)return;
    if(e.type==='wheel') {
      const mode=e.deltaMode,dy=e.deltaY;
      if(!Number.isFinite(dy)||dy===0||Math.abs(e.deltaX||0)>Math.abs(dy))return;
      e.preventDefault();
      // Pixel trackpads retain fractional deltas; normalize lines and pages.
      const pixels=dy*(mode===1?32:mode===2?240:1);
      zoomBy(Math.pow(1.2,-clip(pixels,-240,240)/100));
    } else {
      const key=e.key;
      const factor=key==='+'||key==='='?1.2:key==='-'||key==='−'?1/1.2:key==='0'?0:null;
      if(factor==null)return;
      e.preventDefault();
      if(factor)zoomBy(factor);else resetZoom();
    }
  }
  function render() {
    const w=canvas.clientWidth,h=canvas.clientHeight;
    if(w<2||h<2||!model||!active||disposed)return;
    const cap=(steering() || drag)&&renderer.movingCap ? renderer.movingCap : renderer.cap;
    const scale=Math.min(window.devicePixelRatio || 1,2,Math.sqrt(cap/(w*h)));
    const tw=Math.max(2,Math.round(w*scale)),th=Math.max(2,Math.round(h*scale));
    if(canvas.width!==tw || canvas.height!==th) {canvas.width=tw;canvas.height=th;}
    renderer.draw(model,{...p,pitch:viewPitch(),finish:finishMode});
  }
  function step(dt) {
    const turn=held('arrowright','e')-held('arrowleft','q')+gaze.x;
    p.yaw=(p.yaw+turn*dt*1.94)%TAU;
    p.pitch=clip(p.pitch+(held('pageup')-held('pagedown')-gaze.y*.87)*dt*1.25,-1.23,1.21);
    const forward=held('w','arrowup')-held('s','arrowdown')-motion.y;
    const side=held('d')-held('a')+motion.x;
    if(forward || side) {
      const speed=held('shift','shiftleft','shiftright')?2.95:1.55;
      const travel=dt*speed*(Math.abs(p.step)>.02 ? .76 : 1)/Math.max(1,Math.hypot(forward,side));
      const c=Math.cos(p.yaw),s=Math.sin(p.yaw);
      advance(model,p,travel*(s*forward+c*side),travel*(-c*forward+s*side));
      const peer=transfer(model,p);
      if(peer) {
        model=peer;
        canvas.dispatchEvent(new CustomEvent('walkfloor',{detail:{id:model.floor.id,pose:getPose()}}));
      }
    }
  }
  function tick(time) {
    frame=0;
    if(!active||disposed||!model)return;
    if(steering()) {
      step(clip(last?(time-last)/1000:1/60,0,.1));
      last=time;announce();invalidate();
    }
    try {render();}
    catch {
      setActive(false);
      canvas.dispatchEvent(new Event('walkerror'));
    }
  }
  function clearKeys() {
    keys.clear();last=0;drag=null;
    for(const stick of sticks)releaseStick(stick);
    invalidate();
  }
  function move(key,enabled=true) {
    const k=String(key).toLowerCase().replace(/^key([wasdqe])$/,'$1');
    if(enabled&&active&&model&&!disposed) {
      if(!keys.has(k)) {
        keys.add(k);
        // Keep even a quick key tap meaningful when it falls between frames.
        step(.026);announce();invalidate();
      }
    } else {
      keys.delete(k);if(!steering()){last=0;invalidate();}
    }
  }
  function look(dx,dy) {
    if(!active||!model||disposed||!Number.isFinite(dx)||!Number.isFinite(dy))return;
    const speed=clip(3.12/Math.max(1,canvas.clientWidth),.0035,.007);
    p.yaw=(p.yaw+dx*speed)%TAU;p.pitch=clip(p.pitch-dy*speed,-1.23,1.21);
    announce();invalidate();
  }
  function teleport(x,z,yaw,pitch) {
    if(!model || disposed || !canStand(model,x,z))return false;
    clearKeys();
    p.x=x;p.z=z;p.step=elevation(model,x,z);
    if(Number.isFinite(yaw))p.yaw=yaw;
    else if(valid(model.floor.stair) && Math.hypot(x-model.floor.stair[0],z-model.floor.stair[1])<.001) {
      p.yaw=model.lower?-PI*.5:PI;
      p.pitch=model.lower?-.53:-.19;
    }
    if(Number.isFinite(pitch))p.pitch=clip(pitch,-1.23,1.21);
    announce();invalidate();return true;
  }
  function arrive() {
    if(!model || disposed)return false;
    // The optional quick transfer lands beside the flight, never facing a wall.
    const arrival=model.lower?[2.60,1.85,PI,-.12]:[5.09,.72,-1.66,-.452];
    return teleport(...arrival) ||
      (valid(model.floor.stair) && teleport(...model.floor.stair));
  }
  function reset() {
    if(!model||disposed)return;
    clearKeys();resetZoom();
    [p.x,p.z]=spawnPoint(model,model.floor.spawn);
    p.step=elevation(model,p.x,p.z);
    p.yaw=Number.isFinite(model.floor.yaw)?model.floor.yaw:startAngle(model,p.x,p.z);
    p.pitch=-.085;
    announce();invalidate();
  }
  // Both floors are baked together. The public editor replaces walls on
  // every change; its get() may return a new wrapper around the same walls.
  // Never reuse a pair if edits affected even the currently hidden floor.
  function cachedFloor(floor,adjacent) {
    if(!model || !floor || disposed)return null;
    const current=model.floor.id===floor.id?model:model.peer;
    const matches=(a,b)=>a===b || (!!a && !!b &&
      a.id===b.id && a.walls===b.walls && a.finishes===b.finishes &&
      a.finishBaseWalls===b.finishBaseWalls && a.areas===b.areas &&
      a.stairs===b.stairs && a.stairwell===b.stairwell &&
      a.exteriors===b.exteriors && a.elevation===b.elevation && a.rooms===b.rooms);
    return current && matches(current.floor,floor) &&
      matches(current.peer?.floor,adjacent||undefined)?current:null;
  }
  function setFloor(floor,adjacent=null) {
    if(disposed||!floor)return;
    const same=model?.floor.id===floor.id;
    const cached=cachedFloor(floor,adjacent);
    if(cached===model && cached)return;
    model=cached||makeModel(floor,adjacent);
    if(!same||!teleport(p.x,p.z,p.yaw,p.pitch))reset();
  }
  function setActive(value) {
    active=Boolean(value);
    if(!active) {clearKeys();cancelAnimationFrame(frame);frame=0;}
    else invalidate();
  }
  function startDrag(e) {
    if(!active||drag||e.button!==0)return;
    e.preventDefault();
    canvas.focus?.({preventScroll:true});
    canvas.setPointerCapture?.(e.pointerId);
    drag={id:e.pointerId,x:e.clientX,y:e.clientY};
  }
  function dragMove(e) {
    if(!drag||drag.id!==e.pointerId)return;
    look(e.clientX-drag.x,e.clientY-drag.y);
    drag.x=e.clientX;drag.y=e.clientY;
  }
  function endDrag(e) {if(drag?.id===e.pointerId){drag=null;invalidate();}}
  function releaseStick(t,e) {
    if(t.id===null || (e && t.id!==e.pointerId))return;
    const id=t.id;t.id=null;t.x=t.y=0;
    t.node.classList.remove('is-held');
    t.node.style.removeProperty('--stick-x');t.node.style.removeProperty('--stick-y');
    if(t.node.hasPointerCapture?.(id))t.node.releasePointerCapture?.(id);
    if(!steering())last=0;
    invalidate();
  }
  function sampleStick(t,e) {
    if(t.id!==e.pointerId || !active || disposed)return;
    const dx=e.clientX-t.cx,dy=e.clientY-t.cy,r=Math.hypot(dx,dy);
    const ratio=Math.min(1,t.radius/Math.max(.001,r));
    t.node.style.setProperty('--stick-x',(dx*ratio).toFixed(2)+'px');
    t.node.style.setProperty('--stick-y',(dy*ratio).toFixed(2)+'px');
    // A soft central dead zone prevents drift. Suppress tiny cross-axis
    // errors so a thumb can walk straight or pan horizontally without tilt.
    const amount=clip((r/t.radius-.135)/.865,0,1);
    const x=Math.sign(dx)*Math.max(0,Math.abs(dx)-.13*r);
    const y=Math.sign(dy)*Math.max(0,Math.abs(dy)-.13*r);
    const gain=amount*(.54+.46*amount)/Math.max(.001,Math.hypot(x,y));
    t.x=x*gain;t.y=y*gain;
    if(!steering())last=0;
    invalidate();
  }
  function grabStick(t,e) {
    if(!active||!model||disposed||t.id!==null||e.button!==0)return;
    const box=t.node.getBoundingClientRect();
    const side=Math.min(box.width,box.height);
    if(!(side>0))return;
    e.preventDefault();
    t.cx=box.left+box.width*.5;t.cy=box.top+box.height*.5;
    // Grabbing the knob slightly off-centre should not start a slow turn
    // or add a permanent sideways bias. Pressing the ring still moves at once.
    if(Math.hypot(e.clientX-t.cx,e.clientY-t.cy)<=side*.18) {
      t.cx=e.clientX;t.cy=e.clientY;
    }
    t.radius=side*.31;t.id=e.pointerId;
    t.node.setPointerCapture?.(e.pointerId);
    t.node.classList.add('is-held');
    sampleStick(t,e);
  }
  const events=[
    [canvas,'pointerdown',startDrag],[canvas,'pointermove',dragMove],
    [canvas,'pointerup',endDrag],[canvas,'pointercancel',endDrag],[canvas,'lostpointercapture',endDrag],
    [canvas,'wheel',zoomInput,{passive:false}],[canvas,'keydown',zoomInput],
    [canvas,'walkredraw',invalidate],[window,'blur',clearKeys],[window,'resize',invalidate],
    [document,'visibilitychange',clearKeys],[window,'pagehide',clearKeys],
    [window,'orientationchange',clearKeys]
  ];
  for(const t of sticks)if(t.node) {
    events.push([t.node,'pointerdown',e=>grabStick(t,e)],
      [t.node,'pointermove',e=>sampleStick(t,e)],
      [t.node,'contextmenu',e=>e.preventDefault()]);
    for(const key of ['pointerup','pointercancel','lostpointercapture'])
      events.push([t.node,key,e=>releaseStick(t,e)]);
  }
  for(const [target,key,callback,options] of events)target.addEventListener(key,callback,options);
  const oldTouch=canvas.style.touchAction;
  canvas.style.touchAction='none';
  const observer=typeof ResizeObserver==='function'?new ResizeObserver(invalidate):null;
  observer?.observe(canvas);
  function dispose() {
    if(disposed)return;
    setActive(false);disposed=true;observer?.disconnect();
    for(const [target,key,callback,options] of events)target.removeEventListener(key,callback,options);
    canvas.style.touchAction=oldTouch;
    renderer.dispose();renderer=null;model=null;
  }
  return {setFloor,hasFloor:(floor,peer)=>!!cachedFloor(floor,peer),canStand:(x,z)=>!!model&&canStand(model,x,z),
    reset,move,look,dispose,getPose,getRoomLabel,refreshFinishes,teleport,arrive,setActive,stopInput:clearKeys,resize:invalidate,
    getFinish,setFinish,getRawPose(){return {...p,displayPitch:viewPitch()};},
    // A private canvas shares the active meshes. Drawing and copying are
    // synchronous: WebGL is allowed to discard its buffer after the call.
    captureFrame:(()=>{
      let screen,engine,cache=[];
      function drop(discard=false){
        engine?.dispose();engine=null;cache=[];
        if(screen)screen.width=screen.height=2;
        if(discard)screen=null;
      }
      function draw(src,pose,w,h,cpu=false) {
        if(!engine) {
          screen ||= document.createElement('canvas');
          engine=cpu?softwareRenderer(screen):gpuRenderer(screen)||softwareRenderer(screen);
        }
        if(screen.width!==w)screen.width=w;
        if(screen.height!==h)screen.height=h;
        const gl=screen.getContext('webgl');
        if(gl?.isContextLost())throw Error('WebGL недоступен');
        engine.draw(src,pose);
        const dst=document.createElement('canvas');
        dst.width=w;dst.height=h;
        const ctx=dst.getContext('2d',{alpha:false});
        ctx.drawImage(screen,0,0,w,h);
        if(gl) {
          // A reset between draw and readback can yield all-black pixels.
          const probe=document.createElement('canvas');
          probe.width=probe.height=5;
          const test=probe.getContext('2d');
          test.drawImage(dst,0,0,5,5);
          if(gl.isContextLost()||!test.getImageData(0,0,5,5).data.some((n,i)=>i%4!==3&&n>8))throw Error('Кадр не отрисован');
        }
        return dst;
      }
      return function(options={}) {
        if(options.release){drop();return null;}
        if(!model||disposed)return null;
        let src=model;
        const {floor,adjacent}=options;
        if(floor&&floor!==model.floor) {
          if(model.peer?.floor===floor)src=model.peer;
          else {
            src=cache.find(item=>item.floor===floor&&item.peer?.floor===(adjacent||undefined));
            if(!src){
              src=makeModel(floor,adjacent);
              cache=[src,src.peer].filter(Boolean);
            }
          }
        }
        const raw=options.pose||{...p,displayPitch:viewPitch()};
        if(!canStand(src,raw.x,raw.z))return null;
        const pose={
          x:raw.x,z:raw.z,yaw:Number.isFinite(raw.yaw)?raw.yaw:0,
          pitch:clip(Number.isFinite(raw.displayPitch)?raw.displayPitch:(raw.pitch||0),-1.6,1.3),
          zoom:clip(raw.zoom||1,.62,3),step:elevation(src,raw.x,raw.z),
          finish:options.finish||(typeof getFinish==='function'?getFinish():'existing')
        };
        const w=clip(Math.round(options.width||1280),32,2560),h=clip(Math.round(options.height||720),18,1440);
        try{return draw(src,pose,w,h);}
        catch(error){drop(true);return draw(src,pose,w,h,true);}
      };
    })(),
    getZoom,setZoom,zoomBy,resetZoom};
}
