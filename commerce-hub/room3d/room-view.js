import {WIDTH as W, DEPTH as D, PLANK, HERRINGBONE, boards, herringbone, tiles, tileSide} from './floor-layout.js';

const id=x=>document.getElementById(x);
const panel=id('three-panel'),host=id('three-host'),status=id('three-status'),switcher=id('three-toggle');
let THREE;
let view, current={id:0,split:100,furnished:true,color:'#ada69a',pattern:'cement'}, paintKey='', showing=false, starting=false, unavailable=false, ticket=0;

function pointColor(hex,amount){
 const k=parseInt(hex.slice(1),16),c=(x)=>Math.max(0,Math.min(255,x+amount));
 return 'rgb('+[c(k>>16),c(k>>8&255),c(k&255)].join(',')+')';
}

// One non-repeating map per finish. A metre uses the same number of texels
// along both axes, including after the herringbone field is rotated.
function texture(p){
 const ppm=150;
 const canvas=document.createElement('canvas');
 canvas.width=W*ppm;canvas.height=D*ppm;
 const g=canvas.getContext('2d',{alpha:false});
 let seed=9421+(p.id||0);
 const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
 const zig=p.pattern==='zig',bare=!p.id,cement=p.pattern==='cement';
 g.scale(ppm,ppm);
 g.fillStyle=bare||cement?p.color:pointColor(p.color,-56);
 g.fillRect(0,0,W,D);

 function board(x,y,w,h,vertical){
  const n=Math.floor((rand()-.5)*(zig?24:28))+(zig?(vertical?-10:10):0);
  const length=vertical?h:w, width=vertical?w:h;
  g.save();
  g.translate(vertical?x+w:x,y);
  if(vertical)g.rotate(Math.PI/2);
  g.fillStyle=pointColor(p.color,n);
  const gap=.002;
  g.fillRect(gap,gap,length-gap*2,width-gap*2);
  g.beginPath();g.rect(gap,gap,length-gap*2,width-gap*2);g.clip();
  const bend=(rand()-.5)*width*.5;
  for(let i=0;i<9;i++){
   const k=rand()*width;
   g.beginPath();g.strokeStyle=pointColor(p.color,n+(i%2?34:-25));
   g.globalAlpha=.32;g.lineWidth=(.6+rand()*.95)/ppm;
   g.moveTo(0,k);
   g.bezierCurveTo(length*.29,k+bend,length*.69,k-bend,length,k+(rand()-.5)*width*.17);
   g.stroke();
  }
  // A few asymmetric growth rings, with their long axis along this board.
  if(rand()<.52){
   const tip=length*(.23+rand()*.63),mid=width*(.23+rand()*.54);
   const span=length*(rand()<.5?-.6:.6);
   g.strokeStyle=pointColor(p.color,n-30);g.globalAlpha=.31;g.lineWidth=.85/ppm;
   for(let i=1;i<=3;i++){
    const r=width*i*.074,end=tip+span*(.28+rand()*.4);
    g.beginPath();g.moveTo(end,mid-r);
    g.bezierCurveTo(tip,mid-r,tip-span*i*.14,mid+r+bend*.2,end,mid+r);
    g.stroke();
   }
  }
  g.restore();
 }

 if(p.pattern==='board'){
  boards(board);
 }else if(zig){
  g.translate(W/2,D/2);g.rotate(-Math.PI/4);
  herringbone(board);
 }else{
  const terrazzo=p.pattern==='terrazzo';
  const chips=['#e9d8bd','#a87e6d','#74645b','#f4e3cd'];
  function flecks(x,y,w,h,count){
   g.globalAlpha=terrazzo ? .64 : .23;
   for(let j=0;j<count;j++){
    const n=(terrazzo?2+rand()*5:.5+rand()*2.5)/ppm;
    g.fillStyle=terrazzo?chips[Math.floor(rand()*chips.length)]:pointColor(p.color,Math.floor((rand()-.5)*47));
    g.fillRect(x+rand()*(w-n),y+rand()*(h-n),n,n*.67);
   }
   g.globalAlpha=1;
  }
  if(bare||cement)flecks(0,0,W,D,9500);
  else tiles(p.id,(x,y,side)=>{
   const pad=.0025;
   g.fillStyle=pointColor(p.color,Math.floor((rand()-.5)*11));
   g.fillRect(x+pad,y+pad,side-2*pad,side-2*pad);
   flecks(x+pad,y+pad,side-2*pad,side-2*pad,Math.round(side*side*260));
  });
 }
 const tex=new THREE.CanvasTexture(canvas);tex.colorSpace=THREE.SRGBColorSpace;
 tex.anisotropy=Math.min(view?.renderer.capabilities.getMaxAnisotropy()||1,6);
 return tex;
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
   const map=texture(current);finish.material.map?.dispose();finish.material.map=map;finish.material.needsUpdate=true;paintKey=String(current.id);
 }
 finish.visible=Boolean(current.id&&current.split>0);
 view.base.visible=!finish.visible||current.split<100;
 const edge=-W/2+W*(1-current.split/100);
 clip.constant=-edge;
 mover.visible=Boolean(current.id&&current.split>0&&current.split<100);
 mover.position.x=edge;
 if(furniture.visible!==current.furnished){
  furniture.visible=current.furnished;
  view.renderer.shadowMap.needsUpdate=true;
 }
 id('three-scale').textContent=formatInfo(current);
 panel.dataset.finish=String(current.id);panel.dataset.coverage=String(current.split);panel.dataset.furnished=String(current.furnished);

 render();
}
function goHome(){
 if(!view)return;view.controls.minDistance=7.6;view.camera.position.set(5.65,5.2,8.9);view.controls.target.set(0,.64,0);view.controls.update();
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
 controls.minDistance=1.9;
 controls.target.set(0,.01,1.24);
 camera.position.set(.06,2.4,2);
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
 status.textContent='Загружаем 3D. Схема пока доступна.';
 try{
  const canvas=document.createElement('canvas');
  const options={antialias:true,powerPreference:'low-power',alpha:false};
  const context=canvas.getContext('webgl2',options)||canvas.getContext('webgl',options);
  if(!context){disable('Для 3D нужен WebGL. Можно продолжить на схеме.');return;}
  const [engine,{OrbitControls},{GLTFLoader}]=await Promise.all([
   import('three'),import('./vendor/controls/OrbitControls.js'),import('./vendor/loaders/GLTFLoader.js')
  ]);
  THREE=engine;
  const renderer=new THREE.WebGLRenderer({canvas,context,...options});
  renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,1.65));
  renderer.outputColorSpace=THREE.SRGBColorSpace;
  renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.18;
  renderer.localClippingEnabled=true;renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate=false;renderer.shadowMap.needsUpdate=true;
  canvas.setAttribute('role','img');canvas.setAttribute('aria-label','Вращаемая 3D-модель гостиной с выбранным полом');
  canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();disable('3D прервалось. Оставили рабочую схему.');},{once:true});
  host.append(canvas);
  const scene=new THREE.Scene();scene.background=new THREE.Color('#ead5b2');scene.add(new THREE.HemisphereLight('#fff8e7','#a59277',2.08));
  const sun=new THREE.DirectionalLight('#fff1d2',2.22);sun.position.set(-3.2,6,3);sun.castShadow=true;sun.shadow.mapSize.set(1024,1024);Object.assign(sun.shadow.camera,{left:-7,right:7,top:6,bottom:-6,near:.6,far:16});sun.shadow.normalBias=.023;sun.shadow.bias=-.00015;scene.add(sun);
  const fill=new THREE.DirectionalLight('#deeaff',.65);fill.position.set(5,3,-3);scene.add(fill);
  const camera=new THREE.PerspectiveCamera(42,1,.1,65);camera.position.set(5.65,5.2,8.9);
  const controls=new OrbitControls(camera,canvas);controls.target.set(0,.64,0);controls.enablePan=false;controls.enableDamping=false;
  controls.minPolarAngle=.28;controls.maxPolarAngle=1.23;controls.minAzimuthAngle=.06;controls.maxAzimuthAngle=1.05;controls.minDistance=7.6;controls.maxDistance=16.5;
  touchOrbit(canvas,controls);
  controls.update();controls.addEventListener('change',render);
  const gltf=await new GLTFLoader().loadAsync(new URL('./living-room.glb',import.meta.url).href);
  if(token!==ticket){controls.dispose();renderer.dispose();return;}
  const furniture=gltf.scene.getObjectByName('Furniture');if(!furniture)throw Error('Missing furniture group');
  const box=new THREE.Box3().setFromObject(gltf.scene);if(box.isEmpty())throw Error('Empty room model');
  gltf.scene.traverse(o=>{if(o.isMesh){o.castShadow=true;o.receiveShadow=true;}});
  scene.add(gltf.scene);
  const pedestal=new THREE.Mesh(new THREE.BoxGeometry(8.13,.14,4.95),new THREE.MeshStandardMaterial({color:'#827263',roughness:.94}));pedestal.position.y=-.09;scene.add(pedestal);
  const geo=new THREE.PlaneGeometry(W,D).rotateX(-Math.PI/2);
  const base=new THREE.Mesh(geo,new THREE.MeshStandardMaterial({map:texture({id:0,color:'#9d9890',pattern:'cement'}),roughness:.96}));
  base.position.y=0;base.receiveShadow=true;scene.add(base);
  const clip=new THREE.Plane(new THREE.Vector3(1,0,0),4),finish=new THREE.Mesh(geo,new THREE.MeshStandardMaterial({roughness:.83,clippingPlanes:[clip]}));
  finish.position.y=.002;finish.receiveShadow=true;scene.add(finish);
  const mover=new THREE.Mesh(new THREE.BoxGeometry(.035,.019,D),new THREE.MeshBasicMaterial({color:'#fff3df'}));mover.position.y=.013;scene.add(mover);
  view={renderer,scene,camera,controls,base,finish,mover,furniture,clip};
  new ResizeObserver(()=>size()).observe(host);starting=false;show();
 }catch(e){if(token===ticket)disable('Схема доступна. Этот браузер не смог открыть 3D.');}
}
function show(){
 showing=true;panel.hidden=false;id('scene').setAttribute('hidden','');switcher.textContent='Вернуться к схеме';switcher.setAttribute('aria-pressed','true');
 status.textContent=window.matchMedia?.('(any-pointer: coarse)').matches
  ? 'Проведите вбок, чтобы повернуть комнату, или вверх и вниз, чтобы прокрутить страницу.'
  : 'Потяните мышью, чтобы повернуть комнату. Колесо меняет масштаб.';
 size(false);update();
}
function showDiagram(){
 showing=false;panel.hidden=true;id('scene').removeAttribute('hidden');switcher.textContent='Открыть 3D';switcher.setAttribute('aria-pressed','false');status.textContent='Схема: свет и ракурс фиксированы.';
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
