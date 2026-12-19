// Shared navigation and floor finder. Product names, prices and availability come from the page.
window.FloorGuide=(()=>{
 const q=new URLSearchParams(location.search), key='commerce-guide-v1';
 const read=()=>{try{return JSON.parse(sessionStorage.getItem(key))||{}}catch{return {}}};
 const save=patch=>{try{sessionStorage.setItem(key,JSON.stringify({...read(),...patch}))}catch{}};
 const num=x=>/^\d{1,3}([.,]\d+)?$/.test(String(x).trim())?Number(String(x).replace(',','.')):NaN;
 const valid=(a,r)=>num(a)>=.1&&num(a)<=900&&num(r)>=0&&num(r)<=50;
 const fromQuery=valid(q.get('area'),q.get('reserve'));
 const initial=fromQuery?{area:String(num(q.get('area'))),reserve:String(num(q.get('reserve')))}:{area:'20',reserve:'10'};
 let size=initial,items=[],selected=Number(q.get('product'))||read().id||10,route;
 const by=id=>items.find(p=>p.id===Number(id));
 function choose(id){if(by(id)){selected=Number(id);save({id:selected})}}
 function measure(a,r){if(valid(a,r))size={area:String(num(a)),reserve:String(num(r))}}
 const money=x=>x.toLocaleString('en-GB')+' RUB';
 function url(page,id,hash='',dims=size){
  const params=new URLSearchParams();
  if(id!=null)params.set('product',id);
  if(valid(dims.area,dims.reserve)&&(num(dims.area)!==20||num(dims.reserve)!==10)){
   params.set('area',num(dims.area));params.set('reserve',num(dims.reserve))
  }
  if(q.has('telegram'))params.set('telegram','1');
  return (page==='room'?'room-en.html':'en.html')+(params.size?'?'+params:'')+hash;
 }
 const room=(id,dims=size,hash='')=>url('room',id,hash,dims);
 const shop=(id,hash='')=>url('index',id,hash);
 const paths={menu:'M4 6h16M4 12h16M4 18h16',finder:'M4 7h6m4 0h6M4 17h11m4 0h1M10 4v6m6 4v6',catalog:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',compare:'M3 5h18v14H3zM12 2v20M8 10l-2 2 2 2m8-4 2 2-2 2',favorites:'M12 21 3.8 12C-2 4 8 0 12 7c4-7 14-3 8.2 5Z',cart:'M4 7h16l1 14H3zM8 9V6a4 4 0 0 1 8 0v3',home:'M3 10 12 3l9 7v11H3zM9 21v-8h6v8',scene:'M12 2 2 7v10l10 5 10-5V7ZM2 7l10 5 10-5M12 12v10',composition:'M2 7l10-5 10 5-10 5zM2 12l10 5 10-5M2 17l10 5 10-5',quote:'M5 2h14v20H5zM8 6h8v3H8zM9 13h.5m5 0h.5M9 17h.5m5 0h.5',close:'M6 6l12 12M6 18 18 6',back:'M19 12H5m7-7-7 7 7 7'};
 const icon=k=>'<svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+paths[k]+'"/></svg>';
 const win=document.createElement('dialog');
 win.id='floor-guide';win.setAttribute('aria-labelledby','guide-title');
 document.body.append(win);
 const find=s=>win.querySelector(s);
 const close=()=>win.close();
 win.addEventListener('click',e=>{if(e.target===win)close()});
 function shell(title,back=false){
  win.innerHTML='<div class="fg-shell"><div class="fg-head">'+(back?'<button class="fg-back" aria-label="Back to menu">'+icon('back')+'</button>':'')+'<h2 id="guide-title">'+title+'</h2><button class="fg-close" aria-label="Close">'+icon('close')+'</button></div><div class="fg-body"></div></div>';
  if(back)find('.fg-back').onclick=menu;
  find('.fg-close').onclick=close;
  if(!win.open)win.showModal();
  find('.fg-close').focus({preventScroll:true});
  win.scrollTop=0;
  return find('.fg-body');
 }
 function go(action,id=selected){
  if(action==='finder')return finder(true);
  close();choose(id);
  if(route(action,id,size))return;
  if(action==='scene'||action==='composition')location.assign(room(id,size,action==='composition'?'#composition':''));
  else if(action==='quote')location.assign(shop(id,'#calculate'));
  else location.assign(shop(null,action==='home'?'':'#'+action));
 }
 function menu(){
  const body=shell('Menu'),focus=by(selected)||by(10);
  const row=(k,label)=>'<button data-go="'+k+'">'+icon(k)+label+'<i aria-hidden="true">›</i></button>';
  body.innerHTML='<nav aria-label="Shop sections">'+row('finder','Find your floor')+
    row('catalog','Catalogue')+row('compare','Compare floors')+
    '<div class="fg-current"><img alt=""><div><small>Currently viewing</small><strong></strong></div></div>'+
    row('scene','Try in the room')+row('composition','Explore layers')+row('quote','Estimate cost')+
    '<div class="fg-rule"></div>'+row('favorites','Favourites')+row('cart','Basket')+row('home','Home')+'</nav>';
  find('.fg-current strong').textContent=focus.name;
  find('.fg-current img').src=focus.image;
  for(const b of body.querySelectorAll('[data-go]'))b.onclick=()=>go(b.dataset.go,focus.id);
 }
 function finder(back=false){
  const body=shell('Find your floor',back),prev=read();
  const group=(id,title,opts)=>'<fieldset><legend>'+title+'</legend><div class="fg-options">'+opts.map(([val,label])=>'<button data-'+id+'="'+val+'" aria-pressed="false">'+label+'</button>').join('')+'</div></fieldset>';
  const mats=[['','All'],['laminate','Laminate'],['spc','SPC'],['tile','Tile']],tones=[['','Any'],['light','Light'],['mid','Medium'],['dark','Dark']];
  let mat=mats.some(v=>v[0]===prev.mat)?prev.mat:'',tone=tones.some(v=>v[0]===prev.tone)?prev.tone:'';
  body.innerHTML=group('kind','Material',mats)+group('shade','Shade',tones)+
    '<div class="fg-fields"><label>Up to, RUB/m²<input id="fg-limit" inputmode="numeric" placeholder="Any price" maxlength="7"></label><label>Area, m²<input id="fg-area" inputmode="decimal" maxlength="6"></label><label>Waste allowance, %<input id="fg-reserve" inputmode="decimal" maxlength="5"></label></div>'+
    '<div class="fg-line"><strong role="status"></strong><button class="fg-clear">Reset filters</button></div><div class="fg-results"></div><p class="fg-note">Demo prices only. Area including waste is rounded up to the nearest square metre. Pack sizes and delivery are not included.</p>';
  const limit=find('#fg-limit'),area=find('#fg-area'),reserve=find('#fg-reserve');
  limit.value=/^\d{1,7}$/.test(prev.limit)?prev.limit:'';
  area.value=size.area.replace('.',',');reserve.value=size.reserve.replace('.',',');
  function render(){
   const cap=limit.value.trim(),status=find('[role=status]'),list=find('.fg-results');
   for(const b of body.querySelectorAll('[data-kind]'))b.setAttribute('aria-pressed',String(b.dataset.kind===mat));
   for(const b of body.querySelectorAll('[data-shade]'))b.setAttribute('aria-pressed',String(b.dataset.shade===tone));
   list.replaceChildren();
   const qty=Math.ceil(num(area.value)*(1+num(reserve.value)/100)-1e-10);
   if(cap&&(!/^\d+$/.test(cap)||Number(cap)<1)){status.textContent='Enter a price above zero in RUB.';return}
   save({mat,tone,limit:cap});
   if(!valid(area.value,reserve.value)){status.textContent='Area: 0.1 to 900 m². Waste allowance: 0 to 50%.';return}
   if(qty>999){status.textContent='Reduce the area or waste allowance to 999 m² or less in total.';return}
   const matches=items.filter(p=>(!mat||p.kind===mat)&&(!tone||p.tone===tone)&&(!cap||p.price<=Number(cap))).sort((a,b)=>a.price-b.price);
   status.textContent=matches.length?'Found '+matches.length+' · for '+qty+' m²':'No matches';
   if(!matches.length){list.textContent='Try a different shade or increase the price per square metre.';return}
   for(const p of matches){
    const row=document.createElement('article');
    row.className='fg-result';
    row.innerHTML='<img alt=""><div><h3></h3><span></span><strong></strong></div><div class="fg-cta"><button>Try in room</button><button>Get an estimate</button></div>';
    row.querySelector('img').src=p.image;
    row.querySelector('h3').textContent=p.name;
    row.querySelector('span').textContent=mats.find(x=>x[0]===p.kind)[1]+' · '+money(p.price)+'/m²'+(p.unavailable?' · Made to order':'');
    row.querySelector('strong').textContent=money(p.price*qty)+' for '+qty+' m²';
    row.querySelectorAll('button').forEach((b,i)=>{b.setAttribute('aria-label',b.textContent+' — '+p.name);b.onclick=()=>{measure(area.value,reserve.value);go(i?'quote':'scene',p.id)}});
    list.append(row);
   }
  }
  for(const b of body.querySelectorAll('[data-kind]'))b.onclick=()=>{mat=b.dataset.kind;render()};
  for(const b of body.querySelectorAll('[data-shade]'))b.onclick=()=>{tone=b.dataset.shade;render()};
  find('.fg-clear').onclick=()=>{mat=tone=limit.value='';render()};
  for(const input of [limit,area,reserve])input.oninput=render;
  render();
 }
 function start(floors,handler){
  items=floors.map(p=>({...p,tone:[2,6,8,10,12].includes(p.id)?'light':[3,9].includes(p.id)?'dark':'mid'}));
  route=handler;choose(by(selected)?selected:10);
 }
 return {menu,finder,start,room,shop,choose,measure,icon,initial,get size(){return size},get id(){return selected}};
})();
