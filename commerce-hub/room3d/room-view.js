import {WIDTH as W, DEPTH as D, PLANK, HERRINGBONE, boards, herringbone, tiles, tileSide} from './floor-layout.js';

const id=x=>document.getElementById(x);
const panel=id('three-panel'),host=id('three-host'),status=id('three-status'),switcher=id('three-toggle');
let THREE;
let view, current={id:0,split:100,furnished:true,color:'#ada69a',pattern:'cement'}, paintKey='', showing=false, starting=false, unavailable=false, ticket=0;

import {atlas,patch,room,floorMap} from './surfaces.js';
function texture(p){
 const tex=new THREE.CanvasTexture(floorMap(p));tex.colorSpace=THREE.SRGBColorSpace;
 tex.anisotropy=Math.min(view?.renderer.capabilities.getMaxAnisotropy()||4,6);
 return tex;
}
// Bake window lighting and ambient contact into two small maps. Swapping them
// keeps removed furniture from casting shadows, without a continuous render loop.
function lightMap(furnished){
 const c=document.createElement('canvas');c.width=800;c.height=482;
 const g=c.getContext('2d');
 const grad=g.createLinearGradient(0,0,800,230);
 grad.addColorStop(0,'#ffefe1');grad.addColorStop(.64,'#c9b9ac');grad.addColorStop(1,'#afa6a0');
 g.fillStyle=grad;g.fillRect(0,0,800,482);
 g.save();g.transform(1,.27,0,1,0,0);g.filter='blur(5px)';
 const sun=g.createLinearGradient(0,0,590,0);
 sun.addColorStop(0,'#fff5d5');sun.addColorStop(.7,'#fff2dc');sun.addColorStop(1,'#fff4d900');
 g.fillStyle=sun;
 for(const z of [32,150,268,386])g.fillRect(-10,z,615,101);
 g.restore();
 const edge=g.createLinearGradient(0,0,0,54);
 edge.addColorStop(0,'#2a1708a8');edge.addColorStop(1,'#2a170800');g.fillStyle=edge;g.fillRect(0,0,800,54);
 if(furnished){
  for(const [x,z,w,h] of [[284,110,320,112],[654,57,166,60],[360,264,114,106],[717,149,64,62]]){
   for(const size of [15,4]){
    g.save();g.filter='blur('+size+'px)';g.fillStyle=size>4?'#24170caf':'#2919087a';
    g.beginPath();g.roundRect(x-w*.5,z-h*.5,w,h,Math.min(w,h)*.42);g.fill();g.restore();
   }
  }
 }
 const tex=new THREE.CanvasTexture(c);tex.colorSpace=THREE.SRGBColorSpace;return tex;
}
async function dress(scene,model){
 const tex=new Map();
 function sample(index){
  if(tex.has(index))return tex.get(index);
  const t=new THREE.CanvasTexture(patch(index));t.colorSpace=THREE.SRGBColorSpace;
  t.wrapS=t.wrapT=THREE.MirroredRepeatWrapping;
  tex.set(index,t);return t;
 }
 function uv(o,scale){
  const geom=o.geometry, {position,normal,uv}=geom.attributes;
  if(!uv)return;
  for(let i=0;i<position.count;i++){
   const x=position.getX(i),y=position.getY(i),z=position.getZ(i);
   const top=Math.abs(normal.getY(i))>.65,side=Math.abs(normal.getX(i))>.65;
   uv.setXY(i,(side?z:x)*scale,(top?z:y)*scale);
  }
  uv.needsUpdate=true;
 }
 model.traverse(o=>{
  if(!o.isMesh)return;
  if(/^(Window|Art|Mat_paper|Mat paper|Left_skirting)/i.test(o.name)){o.visible=false;return}
  const m=o.material;
  if(!m)return;
  const name=m.name.toLowerCase();
  if(name.includes('linen')||name.includes('pillow')){
   uv(o,3);m.map=sample(14);m.bumpMap=m.map;m.bumpScale=.003;
   m.color.set(name.includes('linen')?'#fffaf4':name.includes('olive')?'#9b7955':'#bd6238');
  }else if(name.includes('walnut')){
   uv(o,.95);m.map=sample(3);m.color.set('#fff9ec');m.roughness=.46;
  }else if(name.includes('plaster')){
   uv(o,.62);m.map=sample(15);m.color.set('#ebe6e1');
  }else if(name.includes('clay')){
   uv(o,2);m.map=sample(9);m.color.set('#dfcec5');
  }
  o.castShadow=!/wall/i.test(o.name);o.receiveShadow=true;
 });
 const art=document.createElement('canvas');art.width=400;art.height=300;
 art.getContext('2d').drawImage(room,597,30,399,299,0,0,400,300);
 const painting=new THREE.CanvasTexture(art);painting.colorSpace=THREE.SRGBColorSpace;
 const frame=new THREE.Mesh(new THREE.BoxGeometry(1.86,1.395,.061),new THREE.MeshStandardMaterial({map:painting}));
 frame.position.set(-1.16,1.98,-2.36);scene.add(frame);
 const garden=await new THREE.TextureLoader().loadAsync(new URL('../media/loft/garden.webp',import.meta.url).href);
 garden.colorSpace=THREE.SRGBColorSpace;
 const glass=new THREE.Mesh(new THREE.PlaneGeometry(4.86,3.10),new THREE.MeshBasicMaterial({map:garden,toneMapped:false}));
 glass.position.set(-3.88,1.55,0);glass.rotation.y=Math.PI/2;scene.add(glass);
 const plaster=new THREE.MeshStandardMaterial({color:'#e4dad0',map:sample(15),side:THREE.DoubleSide});
 const ceiling=new THREE.Mesh(new THREE.PlaneGeometry(8,5),plaster);
 ceiling.rotation.x=Math.PI/2;ceiling.position.y=3.10;scene.add(ceiling);
 const endWall=new THREE.Mesh(new THREE.PlaneGeometry(4.85,3.10),plaster);
 endWall.rotation.y=-Math.PI/2;endWall.position.set(4,1.55,0);scene.add(endWall);
 // Thin curtain folds just inside the glazing.
 for(const side of [-1,1]){
  const fabric=new THREE.PlaneGeometry(.61,3.05,64,6),v=fabric.attributes.position;
  for(let i=0;i<v.count;i++){
   const u=v.getX(i),y=v.getY(i);
   v.setZ(i,.056*Math.sin(52*u+y*.29)+.012*Math.cos(23*u-y*.4));
  }
  fabric.computeVertexNormals();
  const fold=new THREE.Mesh(fabric,new THREE.MeshStandardMaterial({color:'#fff4e2',side:THREE.DoubleSide,roughness:.98}));
  fold.position.set(-3.77,1.56,side*2.08);fold.rotation.y=Math.PI/2;scene.add(fold);
 }
}

function formatInfo(p){
 if(!p.id)return 'Основание без покрытия';
 if(p.pattern==='cement')return 'Микроцемент без швов';
 if(p.pattern==='tile'||p.pattern==='terrazzo'){
  const cm=tileSide(p.id)*100;return 'Плитка '+cm+' × '+cm+' см';
 }
 const {length,width}=p.pattern==='zig'?HERRINGBONE:PLANK;
 return 'Пример планки '+(length*100)+' × '+(width*100).toLocaleString('ru-RU')+' см';
}

function render(){if(!view||!showing)return;view.renderer.render(view.scene,view.camera);panel.dataset.rendered='true';}
function size(draw=true){
 if(!view||!showing)return;
 const {width,height}=host.getBoundingClientRect();if(width<1||height<1)return;
 if(view.width===width&&view.height===height)return;
 view.width=width;view.height=height;
 view.camera.aspect=width/height;view.camera.updateProjectionMatrix();view.renderer.setSize(width,height,false);if(draw)render();
}
function update(){
 if(!view||!showing)return;
 const {finish,mover,furniture,clip}=view;
 if(current.id && paintKey!==String(current.id)){
   const map=texture(current);finish.material.map?.dispose();finish.material.map=map;finish.material.bumpMap=map;finish.material.bumpScale=.003;finish.material.roughness=current.pattern==='tile'?.52:.79;finish.material.needsUpdate=true;paintKey=String(current.id);
 }
 finish.visible=Boolean(current.id&&current.split>0);
 view.base.visible=!finish.visible||current.split<100;
 const edge=-W/2+W*(1-current.split/100);
 clip.constant=-edge;
 mover.visible=Boolean(current.id&&current.split>0&&current.split<100);
 mover.position.x=edge;
 for(const o of [view.base,finish])o.material.aoMap=view.light[current.furnished?1:0];
 if(furniture.visible!==current.furnished){
  furniture.visible=current.furnished;
  view.renderer.shadowMap.needsUpdate=true;
 }
 id('three-scale').textContent=formatInfo(current);
 panel.dataset.finish=String(current.id);panel.dataset.coverage=String(current.split);panel.dataset.furnished=String(current.furnished);

 render();
}
function goHome(){
 if(!view)return;
 const {camera,controls}=view;
 camera.fov=56;camera.updateProjectionMatrix();
 controls.minPolarAngle=1.02;controls.maxPolarAngle=1.37;
 controls.maxDistance=4.55;controls.minDistance=2.6;
 camera.position.set(.89,1.43,2.33);controls.target.set(-.84,.48,-.62);controls.update();
}
// OrbitControls still handles mouse and two-finger zoom. Leave vertical
// gestures to the browser and map one horizontal swipe to a modest arc.
function touchOrbit(canvas,controls){
 controls.touches.ONE=null;
 controls.rotateSpeed=.32;
 canvas.style.touchAction='pan-y';
 let start;
 canvas.addEventListener('pointerdown',e=>{
  if(e.pointerType!=='touch')return;
  start=e.isPrimary?{id:e.pointerId,x:e.clientX,y:e.clientY,locked:false}:null;
 });
 canvas.addEventListener('pointermove',e=>{
  if(!start||e.pointerId!==start.id)return;
  const dx=e.clientX-start.x,dy=e.clientY-start.y;
  if(!start.locked){
   if(Math.max(Math.abs(dx),Math.abs(dy))<7)return;
   if(Math.abs(dx)<=Math.abs(dy)*1.25){start=null;return;}
   start.locked=true;
  }
  start.x=e.clientX;
  cameraMove(-dx*1.35/canvas.clientWidth,1);
 },{passive:true});
 const stop=e=>{if(start?.id===e.pointerId)start=null;};
 for(const event of ['pointerup','pointercancel','lostpointercapture'])canvas.addEventListener(event,stop);
}
function closeFloor(){
 if(!view)return;
 const {camera,controls}=view;
 // Keep the near corners on the floor, even when orbiting across the boards.
 camera.fov=33;camera.updateProjectionMatrix();
 controls.minPolarAngle=.21;controls.maxPolarAngle=.58;
 controls.minDistance=1.5;controls.maxDistance=2.52;
 controls.target.set(0,.01,.96);
 camera.position.set(.05,2.1,1.62);
 controls.update();
}

function disable(reason){
 showing=false;starting=false;unavailable=true;++ticket;panel.hidden=true;
 id('scene').removeAttribute('hidden');switcher.disabled=true;switcher.setAttribute('aria-pressed','false');
 switcher.textContent='3D недоступно';status.textContent=reason;
}
async function start(){
 if(starting||unavailable)return;
 if(view){show();return;}
 starting=true;const token=++ticket;
 status.textContent='Загружаем 3D. ';
 try{
  const canvas=document.createElement('canvas');
  const options={antialias:true,powerPreference:'low-power',alpha:false};
  const context=canvas.getContext('webgl2',options)||canvas.getContext('webgl',options);
  if(!context){disable('Для 3D нужен WebGL. Можно продолжить в интерьере.');return;}
  const [engine,{OrbitControls},{GLTFLoader}]=await Promise.all([
   import('three'),import('./vendor/controls/OrbitControls.js'),import('./vendor/loaders/GLTFLoader.js')
  ]);
  THREE=engine;
  const renderer=new THREE.WebGLRenderer({canvas,context,...options});
  renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,1.65));
  renderer.outputColorSpace=THREE.SRGBColorSpace;
  renderer.toneMapping=THREE.NoToneMapping;renderer.toneMappingExposure=1;
  renderer.localClippingEnabled=true;renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate=false;renderer.shadowMap.needsUpdate=true;
  canvas.setAttribute('role','img');canvas.setAttribute('aria-label','Вращаемая 3D-модель гостиной с выбранным полом');
  canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();disable('3D прервалось. Оставили вид комнаты.');},{once:true});
  host.append(canvas);
  const scene=new THREE.Scene();scene.background=new THREE.Color('#ead5b2');scene.add(new THREE.HemisphereLight('#fffaf3','#e9d8c8',1.84));
  const sun=new THREE.DirectionalLight('#ffefd5',1.97);sun.position.set(-5,4,-1.25);sun.castShadow=true;sun.shadow.mapSize.set(1024,1024);Object.assign(sun.shadow.camera,{left:-7,right:7,top:6,bottom:-6,near:.6,far:16});sun.shadow.normalBias=.023;sun.shadow.bias=-.00015;scene.add(sun);
  const fill=new THREE.DirectionalLight('#deeaff',.46);fill.position.set(5,3,-3);scene.add(fill);
  const camera=new THREE.PerspectiveCamera(56,1,.1,65);camera.position.set(.89,1.43,2.33);
  const controls=new OrbitControls(camera,canvas);controls.target.set(-.84,.48,-.62);controls.enablePan=false;controls.enableDamping=false;
  controls.minPolarAngle=1.02;controls.maxPolarAngle=1.37;controls.minAzimuthAngle=.06;controls.maxAzimuthAngle=1.05;controls.minDistance=2.6;controls.maxDistance=4.55;
  touchOrbit(canvas,controls);
  controls.update();controls.addEventListener('change',render);
  const gltf=await new GLTFLoader().loadAsync(new URL('./living-room.glb',import.meta.url).href);
  if(token!==ticket){controls.dispose();renderer.dispose();return;}
  const furniture=gltf.scene.getObjectByName('Furniture');if(!furniture)throw Error('Missing furniture group');
  const box=new THREE.Box3().setFromObject(gltf.scene);if(box.isEmpty())throw Error('Empty room model');
  await Promise.all([room.decode(),atlas.decode()]);
  await dress(scene,gltf.scene);
  scene.add(gltf.scene);
  const pedestal=new THREE.Mesh(new THREE.BoxGeometry(8.13,.14,4.95),new THREE.MeshStandardMaterial({color:'#827263',roughness:.94}));pedestal.position.y=-.09;scene.add(pedestal);
  const geo=new THREE.PlaneGeometry(W,D).rotateX(-Math.PI/2);
  const base=new THREE.Mesh(geo,new THREE.MeshStandardMaterial({map:texture({id:0,color:'#9d9890',pattern:'cement'}),roughness:.96}));
  base.position.y=0;base.receiveShadow=true;scene.add(base);
  const clip=new THREE.Plane(new THREE.Vector3(1,0,0),4),finish=new THREE.Mesh(geo,new THREE.MeshStandardMaterial({roughness:.83,clippingPlanes:[clip]}));
  finish.position.y=.002;finish.receiveShadow=true;scene.add(finish);
  const mover=new THREE.Mesh(new THREE.BoxGeometry(.035,.019,D),new THREE.MeshBasicMaterial({color:'#fff3df'}));mover.position.y=.013;scene.add(mover);
  const light=[lightMap(false),lightMap(true)];
  view={renderer,scene,camera,controls,base,finish,mover,furniture,clip,light};
  new ResizeObserver(()=>size()).observe(host);starting=false;show();
 }catch(e){if(token===ticket)disable('3D не загрузилось. Выбор пола по-прежнему доступен.');}
}
function show(){
 showing=true;panel.hidden=false;id('scene').setAttribute('hidden','');switcher.textContent='К фото';switcher.setAttribute('aria-pressed','true');
 status.textContent=window.matchMedia?.('(any-pointer: coarse)').matches
  ? 'Проведите вбок, чтобы повернуть комнату, или вверх и вниз, чтобы прокрутить страницу.'
  : 'Потяните мышью, чтобы повернуть комнату. Колесо меняет масштаб.';
 size(false);update();
}
function showDiagram(){
 showing=false;panel.hidden=true;id('scene').removeAttribute('hidden');switcher.textContent='Открыть 3D';switcher.setAttribute('aria-pressed','false');status.textContent='';
}
switcher.addEventListener('click',()=>showing?showDiagram():start());
id('three-reset').addEventListener('click',goHome);
id('three-close').addEventListener('click',closeFloor);
function cameraMove(rotate,zoom){
 if(!view)return;const {camera,controls}=view;
 const spherical=new THREE.Spherical().setFromVector3(camera.position.clone().sub(controls.target));
 spherical.theta+=rotate;spherical.radius*=zoom;
 camera.position.copy(new THREE.Vector3().setFromSpherical(spherical).add(controls.target));controls.update();
}
id('three-left').addEventListener('click',()=>cameraMove(-.17,1));
id('three-right').addEventListener('click',()=>cameraMove(.17,1));
id('three-near').addEventListener('click',()=>cameraMove(0,.86));
id('three-far').addEventListener('click',()=>cameraMove(0,1.16));
document.addEventListener('commerce-floor',e=>{current=e.detail;update();});document.dispatchEvent(new Event('commerce-floor-request'));
switcher.hidden=false;
