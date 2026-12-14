/* Ola, vendored browser build from https://github.com/franciscop/ola .
   Git blob: ef9b873f7ec932bf99fd4268c637e2038a06a0d1.
MIT License

Copyright (c) 2019 Francisco Presencia

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
*/
(function(global,factory){typeof exports==="object"&&typeof module!=="undefined"?module.exports=factory():typeof define==="function"&&define.amd?define(factory):(global=global||self,global.Ola=factory())})(this,function(){"use strict";const position=(x0,v0,t1,t)=>{const a=(v0*t1+2*x0)/t1**3;const b=-(2*v0*t1+3*x0)/t1**2;const c=v0;const d=x0;return a*t**3+b*t**2+c*t+d};const speed=(x0,v0,t1,t)=>{const a=(v0*t1+2*x0)/t1**3;const b=-(2*v0*t1+3*x0)/t1**2;const c=v0;return 3*a*t**2+2*b*t+c};const each=function(values,cb){const multi=typeof values==="number"?{value:values}:values;Object.entries(multi).map(([key,value])=>cb(value,key))};function Single(init,time){this.start=new Date/1e3;this.time=time;this.from=init;this.current=init;this.to=init;this.speed=0}Single.prototype.get=function(now){const t=now/1e3-this.start;if(t<0){throw new Error("Cannot read in the past")}if(t>=this.time){return this.to}return this.to-position(this.to-this.from,this.speed,this.time,t)};Single.prototype.getSpeed=function(now){const t=now/1e3-this.start;if(t>=this.time){return 0}return speed(this.to-this.from,this.speed,this.time,t)};Single.prototype.set=function(value,time){const now=new Date;const current=this.get(now);this.speed=this.getSpeed(now);this.start=now/1e3;this.from=current;this.to=value;if(time){this.time=time}return current};function Ola(values,time=300){if(typeof values==="number"){values={value:values}}each(values,(init,key)=>{const value=new Single(init,time/1e3);Object.defineProperty(values,"_"+key,{value:value});Object.defineProperty(values,"$"+key,{get:()=>value.to});Object.defineProperty(values,key,{get:()=>value.get(new Date),set:val=>{value.set(val)},enumerable:true})});Object.defineProperty(values,"get",{get:()=>(function(name="value",now=new Date){return this["_"+name].get(now)})});Object.defineProperty(values,"set",{get:()=>(function(values,time=0){each(values,(value,key)=>{this["_"+key].set(value,time/1e3)})})});return values}return Ola});
;(() => {
  "use strict";
  const duration = 240;
  const property = "--fit-animated-pos";
  window.FloorFitMotion = scene => {
    const preference = window.matchMedia("(prefers-reduced-motion: reduce)");
    let frame = 0, tween = null, target = null;
    const paint = n => scene.style.setProperty(property, Math.max(0, Math.min(100, n)).toFixed(2) + "%");
    function stop() {
      if (frame) window.cancelAnimationFrame(frame);
      frame = 0;
      tween = null;
      target = null;
      scene.style.removeProperty(property);
    }
    function animate(from, to) {
      if (preference.matches || typeof window.Ola !== "function") {
        stop();
        return;
      }
      if (tween && target === to) return;
      if (!tween && from === to) return;
      if (!tween) {
        tween = window.Ola({ amount: from }, duration);
        paint(from);
      }
      if (frame) window.cancelAnimationFrame(frame);
      target = to;
      tween.set({ amount: to }, duration);
      const start = window.performance.now();
      function draw(now) {
        if (now - start >= duration) {
          stop(); // The React-selected position already holds the final value.
          return;
        }
        paint(tween.amount);
        frame = window.requestAnimationFrame(draw);
      }
      frame = window.requestAnimationFrame(draw);
    }
    preference.addEventListener?.("change", stop);
    return { animate, stop, dispose() {
      stop();
      preference.removeEventListener?.("change", stop);
    } };
  };
})();
