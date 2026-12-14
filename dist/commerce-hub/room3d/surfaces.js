import {WIDTH as W, DEPTH as D, boards, herringbone, tiles} from './floor-layout.js';
export const slot = id => [2,5,8,9,10,11,3,6,12,13].indexOf(id);
function load(file){
 const img=new Image();
 img.src=new URL('../media/loft/'+file+'.webp',import.meta.url).href;
 return img;
}
export const atlas=load('samples'), room=load('room');
let empty;
export const photo=withFurniture=>withFurniture?room:(empty ||=load('empty'));
function canvas(w,h){
 const c=document.createElement('canvas');c.width=w;c.height=h;return c;
}
// Keep a small gutter between the sixteen independent material scans.
export function patch(i){
 const c=canvas(304,304),g=c.getContext('2d');
 if(!atlas.naturalWidth)return c;
 const u=atlas.naturalWidth/4;
 g.drawImage(atlas,u*(i%4)+5,u*Math.floor(i/4)+5,u-10,u-10,0,0,304,304);
 return c;
}
let last, cached;
export function floorMap(p){
 if(last===p.id&&cached)return cached;
 const ppm=210, c=canvas(W*ppm,Math.round(D*ppm)), g=c.getContext('2d');
 const idx=slot(p.id),photoMap=patch(idx<0?5:idx);
 let seed=9421+(p.id||0);
 const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
 g.scale(ppm,ppm);
 g.fillStyle=p.color;g.fillRect(0,0,W,D);
 function grain(x,y,w,h,vertical=false,tile=false){
  const length=vertical?h:w,depth=vertical?w:h;
  g.save();g.translate(vertical?x+w:x,y);
  if(vertical)g.rotate(Math.PI/2);
  if(rand()<.5){g.translate(length,0);g.scale(-1,1)}
  if(rand()<.5){g.translate(0,depth);g.scale(1,-1)}
  const a=tile?195+rand()*105:230+rand()*70, b=tile?a:(p.pattern==='zig'?82:58)+rand()*28;
  g.drawImage(photoMap,(304-a)*rand(),(304-b)*rand(),a,b,-.0008,-.0008,length+.0016,depth+.0016);
  const k=rand()-.5+(p.pattern==='zig'?(vertical?-.19:.19):0);
  g.fillStyle=k>0?'#fff5dc':'#291908';g.globalAlpha=Math.abs(k)*(tile?.12:.25);g.fillRect(0,0,length,depth);
  g.globalAlpha=tile?.73:.45;g.lineWidth=tile?.0048:.0028;g.strokeStyle=tile?(p.id===3?'#c3b9a7':'#6b5444'):'#634327';
  g.strokeRect(0,0,length,depth);
  g.globalAlpha=.33;g.strokeStyle='#fffaed';g.lineWidth=.002;
  g.beginPath();g.moveTo(.003,depth);g.lineTo(.003,.003);g.lineTo(length,.003);g.stroke();
  g.restore();
 }
 if(p.pattern==='board')boards(grain);
 else if(p.pattern==='zig'){
  g.translate(W/2,D/2);g.rotate(-Math.PI/4);herringbone(grain);
 }else if(!p.id||p.pattern==='cement'){
  for(let i=0;i<4;i++)for(let j=0;j<3;j++){
   g.save();g.translate(2*(i+i%2),2*(j+j%2));g.scale(i%2?-1:1,j%2?-1:1);
   g.drawImage(photoMap,0,0,2.01,2.01);g.restore();
  }
 }else tiles(p.id,(x,y,side)=>grain(x,y,side,side,false,true));
 if(p.id&&atlas.naturalWidth){cached=c;last=p.id}
 return c;
}
// Project the same metre grid as WebGL onto the floor of a fixed camera.
// Only the lower half changes. Save the original soft shadows and reflected light.
export function project(p,image){
 const map=floorMap(p),width=1296,height=432;
 const c=canvas(width,height),g=c.getContext('2d',{willReadFrequently:true});
 g.drawImage(image,0,-height,width,height*2);
 const light=g.getImageData(0,0,width,height).data;
 for(let y=0;y<height;y++){
  const t=y/height, z=1+3.75*t,span=map.width*.645/z;
  const row=map.height*(t*4.75/z)*.94;
  g.drawImage(map,(map.width-span)*.5,row,span,Math.max(1,10.48/(z*z)),0,y,width,1);
 }
 const pixels=g.getImageData(0,0,width,height),a=pixels.data;
 for(let i=0;i<a.length;i+=4){
  const shine=Math.max(0,light[i+1]-158);
  for(let j=0;j<3;j++){
   const L=light[i+j]/[184,164,147][j];
   a[i+j]=a[i+j]*Math.pow(L,1.12)+shine*(p.kind==='tile'?.68:.43);
  }
 }
 g.putImageData(pixels,0,0);
 return c.toDataURL('image/jpeg',.91);
}
