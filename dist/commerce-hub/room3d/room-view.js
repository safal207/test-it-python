import * as THREE from 'three';
import {OrbitControls} from './vendor/controls/OrbitControls.js';
import {GLTFLoader} from './vendor/loaders/GLTFLoader.js';

const id=x=>document.getElementById(x);
const panel=id('three-panel'),host=id('three-host'),status=id('three-status'),switcher=id('three-toggle');
const light=new THREE.Color('#ead5b2');
let view, current={id:0,split:100,furnished:true,color:'#ada69a',pattern:'cement'}, paintKey='', showing=false, starting=false, unavailable=false, ticket=0;
const W=8, D=4.82, PX=768;
function pointColor(hex,amount){
 const k=parseInt(hex.slice(1),16),c=(x)=>Math.max(0,Math.min(255,x+amount));
 return 'rgb('+[c(k>>16),c(k>>8&255),c(k&255)].join(',')+')';
}
function texture(p){
 const canvas=document.createElement('canvas');canvas.width=PX;canvas.height=PX;const g=canvas.getContext('2d',{alpha:false});
 let seed=9421;const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
 g.fillStyle=p.color;g.fillRect(0,0,PX,PX);
 const seams=pointColor(p.color,-32);
 function board(x,y,w,h,vertical=false){
  const n=Math.floor((rand()-.5)*47);
  g.fillStyle=pointColor(p.color,n);g.fillRect(x+.55,y+.55,w-1.1,h-1.1);
  g.save();g.beginPath();g.rect(x+1,y+1,w-2,h-2);g.clip();
  for(let i=0;i<9;i++){
   const k=rand();g.beginPath();g.strokeStyle=pointColor(p.color,n+(i%2?34:-20));g.globalAlpha=.23;g.lineWidth=.55+rand()*.7;
   if(vertical){g.moveTo(x+k*w,y);g.bezierCurveTo(x+(k-.22)*w,y+h*.34,x+(k+.21)*w,y+h*.64,x+k*w,y+h);}
   else{g.moveTo(x,y+k*h);g.bezierCurveTo(x+w*.34,y+(k-.25)*h,x+w*.64,y+(k+.22)*h,x+w,y+k*h);}
   g.stroke();
  }
  g.restore();
 }
 if(p.pattern==='board'){
  g.fillStyle=seams;g.fillRect(0,0,PX,PX);
  for(let r=0;r<25;r++)for(let c=-2;c<7;c++)board(c*165+(r%3)*55,r*31,165,31);
 }else if(p.pattern==='zig'){
  const long=117,short=32;g.fillStyle=seams;g.fillRect(0,0,PX,PX);
  g.translate(PX/2,PX/2);g.rotate(-Math.PI/4);
  for(let i=-9;i<=9;i++)for(let j=-20;j<=20;j++){
    const x=i*(long+short)+j*short,y=j*short;
    board(x,y,long,short);board(x+long,y,short,long,true);
  }
 }else{
  const bare=!p.id,cement=p.pattern==='cement',tile=cement?96:128;
  if(!bare){g.fillStyle=seams;g.fillRect(0,0,PX,PX);}
  for(let y=0;y<PX;y+=tile)for(let x=0;x<PX;x+=tile){
   const pad=bare?0:1.1;g.fillStyle=pointColor(p.color,Math.floor((rand()-.5)*(bare?4:18)));g.fillRect(x+pad,y+pad,tile-2*pad,tile-2*pad);
   for(let j=0;j<(bare?290:125);j++){
    const ox=x+pad+rand()*(tile-2*pad-3),oy=y+pad+rand()*(tile-2*pad-3);
    const chips=['#e9d8bd','#a87e6d','#74645b','#f4e3cd'];g.fillStyle=p.pattern==='terrazzo'?chips[Math.floor(rand()*chips.length)]:pointColor(p.color,Math.floor((rand()-.5)*47));
    g.globalAlpha=p.pattern==='terrazzo'?.64:.23;const n=p.pattern==='terrazzo'?2+rand()*5:.5+rand()*2.5;
    g.fillRect(ox,oy,n,n*.67);
   }g.globalAlpha=1;
  }
 }
 const tex=new THREE.CanvasTexture(canvas);tex.colorSpace=THREE.SRGBColorSpace;tex.anisotropy=Math.min(view?.renderer.capabilities.getMaxAnisotropy()||1,6);return tex;
}
function render(){if(!view||!showing)return;view.renderer.render(view.scene,view.camera);panel.dataset.rendered='true';}
function size(){
 if(!view||!showing)return;
 const {width,height}=host.getBoundingClientRect();if(width<1||height<1)return;
 view.camera.aspect=width/height;view.camera.updateProjectionMatrix();view.renderer.setSize(width,height,false);render();
}
function update(){
 if(!view)return;
 const {finish,mover,furniture,clip}=view;
 if(current.id && paintKey!==String(current.id)){
   const map=texture(current);finish.material.map?.dispose();finish.material.map=map;finish.material.needsUpdate=true;paintKey=String(current.id);
 }
 finish.visible=Boolean(current.id&&current.split>0);
 const edge=-W/2+W*(1-current.split/100);
 clip.constant=-edge;
 mover.visible=Boolean(current.id&&current.split>0&&current.split<100);
 mover.position.x=edge;furniture.visible=current.furnished;
 panel.dataset.finish=String(current.id);panel.dataset.coverage=String(current.split);panel.dataset.furnished=String(current.furnished);
 if(current.id && finish.visible) view.renderer.shadowMap.needsUpdate=true;
 render();
}
function goHome(){
 if(!view)return;view.camera.position.set(5.65,5.2,8.9);view.controls.target.set(0,.64,0);view.controls.update();render();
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
  const renderer=new THREE.WebGLRenderer({antialias:true,powerPreference:'low-power',alpha:false});
  renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,1.65));
  renderer.outputColorSpace=THREE.SRGBColorSpace;
  renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.18;
  renderer.localClippingEnabled=true;renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;
  const canvas=renderer.domElement;canvas.setAttribute('role','img');canvas.setAttribute('aria-label','Вращаемая 3D-модель гостиной с выбранным полом');
  canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();disable('3D прервалось. Оставили рабочую схему.');},{once:true});
  host.append(canvas);
  const scene=new THREE.Scene();scene.background=light.clone();scene.add(new THREE.HemisphereLight('#fff8e7','#a59277',2.08));
  const sun=new THREE.DirectionalLight('#fff1d2',2.22);sun.position.set(-3.2,6,3);sun.castShadow=true;sun.shadow.mapSize.set(1024,1024);Object.assign(sun.shadow.camera,{left:-7,right:7,top:6,bottom:-6,near:.6,far:16});sun.shadow.normalBias=.023;sun.shadow.bias=-.00015;scene.add(sun);
  const fill=new THREE.DirectionalLight('#deeaff',.65);fill.position.set(5,3,-3);scene.add(fill);
  const camera=new THREE.PerspectiveCamera(42,1,.1,65);camera.position.set(5.65,5.2,8.9);
  const controls=new OrbitControls(camera,canvas);controls.target.set(0,.64,0);controls.enablePan=false;controls.enableDamping=false;
  controls.minPolarAngle=.28;controls.maxPolarAngle=1.23;controls.minAzimuthAngle=.06;controls.maxAzimuthAngle=1.05;controls.minDistance=7.6;controls.maxDistance=16.5;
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
  base.position.y=.007;base.receiveShadow=true;scene.add(base);
  const clip=new THREE.Plane(new THREE.Vector3(1,0,0),4),finish=new THREE.Mesh(geo,new THREE.MeshStandardMaterial({roughness:.83,clippingPlanes:[clip]}));
  finish.position.y=.018;finish.receiveShadow=true;scene.add(finish);
  const mover=new THREE.Mesh(new THREE.BoxGeometry(.035,.019,D),new THREE.MeshBasicMaterial({color:'#fff3df'}));mover.position.y=.029;scene.add(mover);
  view={renderer,scene,camera,controls,finish,mover,furniture,clip};
  new ResizeObserver(size).observe(host);starting=false;show();
 }catch(e){if(token===ticket)disable('Схема доступна. Этот браузер не смог открыть 3D.');}
}
function show(){
 showing=true;panel.hidden=false;id('scene').setAttribute('hidden','');switcher.textContent='Вернуться к схеме';switcher.setAttribute('aria-pressed','true');status.textContent='В 3D можно менять угол и приближать комнату.';
 size();update();
}
function showDiagram(){
 showing=false;panel.hidden=true;id('scene').removeAttribute('hidden');switcher.textContent='Открыть 3D';switcher.setAttribute('aria-pressed','false');status.textContent='Схема: свет и ракурс фиксированы.';
}
switcher.addEventListener('click',()=>showing?showDiagram():start());
id('three-reset').addEventListener('click',goHome);
function cameraMove(rotate,zoom){
 if(!view)return;const {camera,controls}=view;
 const spherical=new THREE.Spherical().setFromVector3(camera.position.clone().sub(controls.target));
 spherical.theta+=rotate;spherical.radius*=zoom;
 camera.position.copy(new THREE.Vector3().setFromSpherical(spherical).add(controls.target));controls.update();render();
}
id('three-left').addEventListener('click',()=>cameraMove(-.17,1));
id('three-right').addEventListener('click',()=>cameraMove(.17,1));
id('three-near').addEventListener('click',()=>cameraMove(0,.86));
id('three-far').addEventListener('click',()=>cameraMove(0,1.16));
document.addEventListener('commerce-floor',e=>{current=e.detail;update();});document.dispatchEvent(new Event('commerce-floor-request'));
switcher.hidden=false;
