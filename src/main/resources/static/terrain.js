'use strict';
window.terrain=(()=>{
 const small=$('#surface'),studio=$('#studio'),large=$('#scene'),record=$('#record');
 const clamp=(v,l=0,h=1)=>Math.max(l,Math.min(v,h));
 const ease=v=>v*v*(3-2*v);
 const FULL=50, DURATION=12000;
 const orbit=()=>({yaw:0,pitch:0});
 const preview=orbit(),camera=orbit();
 const rows=new WeakMap();
 let raf=0,stamp=0,added=0,scroll=0,desired=0,drag=null;
 let time=1,goal=1,playing=false,follow=true,recorder=null,output=null,visible=true,endHold=0;
 const status=t=>$('#cinemaStatus').textContent=t;
 const hint=matchMedia('(pointer:coarse)').matches?'Desliza en vertical para avanzar y en horizontal para girar':'Scroll para avanzar · Arrastra para girar · Espacio para reproducir';
 const cash=v=>Math.abs(v)>=1e6?fmt(v/1e6,1)+' M€':Math.abs(v)>=10000?fmt(v/1000)+' k€':eur(v);
 const current=()=>analysis.simulations/1000;
 // Each ridge contains 25 groups of four adjacent bins from one independent batch.
 function row(i){
  const a=live.history[i],prior=live.history[i-1];
  if(rows.has(a))return rows.get(a);
  const counts=Array(25).fill(0);
  a.histogram.forEach((b,j)=>{
   counts[a.histogram.length===1?12:Math.floor(j/4)]+=b.count-(prior?.histogram[j].count||0);
  });
  rows.set(a,counts);
  return counts;
 }
 function size(el){
  const d=Math.min(devicePixelRatio||1,2),w=el.clientWidth,h=el.clientHeight;
  if(el.width!==Math.round(w*d)||el.height!==Math.round(h*d)){
   el.width=Math.round(w*d);el.height=Math.round(h*d);
  }
  return [w,h,d];
 }
 function path(ctx,points){
  ctx.beginPath();
  points.forEach(([x,y],j)=>j?ctx.lineTo(x,y):ctx.moveTo(x,y));
 }
 // Catmull-Rom tangents keep the curve on its measured vertices.
 function ridge(ctx,points){
  ctx.beginPath();ctx.moveTo(...points[0]);
  for(let i=1;i<points.length;i++){
   const a=points[i-2]||points[i-1],b=points[i-1],c=points[i],d=points[i+1]||c;
   ctx.bezierCurveTo(b[0]+(c[0]-a[0])/6,b[1]+(c[1]-a[1])/6,
    c[0]-(d[0]-b[0])/6,c[1]-(d[1]-b[1])/6,c[0],c[1]);
  }
 }
 function render(el,frame,angle,detail=false,movie=false){
  if(!movie&&(!el.clientWidth||!el.clientHeight))return;
  const [w,h,d]=movie?[el.width,el.height,1]:size(el);
  if(!w||!h||!live.history.length)return;
  const g=el.getContext('2d',{alpha:false});
  g.setTransform(d,0,0,d,0,0);
  const count=clamp(Math.ceil(frame),1,live.history.length);
  const a=live.history[count-1],flat=a.histogram.length===1;
  const extent=flat?0:a.histogram[1].upper-2*a.histogram[1].lower;
  const cut=flat?-4:clamp(-3*a.var/extent,-3,3);
  const pitch=clamp(angle.pitch,.1,1.22),yaw=clamp(angle.yaw,-1.16,1.16);
  const cx=Math.cos(yaw),sx=Math.sin(yaw),cy=Math.cos(pitch),sy=Math.sin(pitch);
  const narrow=w<540,short=h<450;
  const area=detail?(movie?.64:short?.55:.64):.77;
  // Yaw around the vertical axis, pitch around the camera's right axis, then perspective divide.
  function project(x,y,z){
   const u=x*cx-z*sx,depth=z*cx+x*sx;
   const q=11/(11-depth*cy-y*sy);
   return [u*q,(depth*sy-y*cy)*q];
  }
  const bounds=[];
  for(const z of [-1.4,1.4]){
   for(const x of [-3,3])bounds.push(project(x,0,z));
   for(const x of [-.65,.65])bounds.push(project(x,1.64,z));
  }
  const xs=bounds.map(p=>p[0]),ys=bounds.map(p=>p[1]);
  const left=Math.min(...xs),right=Math.max(...xs),top=Math.min(...ys),bottom=Math.max(...ys);
  const scaleX=Math.min(w*(narrow?.89:.90)/(right-left),h*area/(bottom-top)*1.62);
  const scaleY=Math.min(h*area/(bottom-top),scaleX*(narrow?1.38:1.04));
  const ox=w*.5-scaleX*(right+left)/2,oy=h*(movie?.53:detail?.51:.515)-scaleY*(bottom+top)/2;
  const P=(x,y,z)=>{const [u,v]=project(x,y,z);return [ox+u*scaleX,oy+v*scaleY];};
  const line=(points,color,width=1)=>{path(g,points);g.strokeStyle=color;g.lineWidth=width;g.stroke();};
  function label(txt,x,y,color,font=12,weight=450,align='left'){
   g.font=weight+' '+font+'px Geist, Arial';g.fillStyle=color;g.textAlign=align;g.fillText(txt,x,y);
  }
  const sky=g.createRadialGradient(w*.52,h*.46,0,w*.5,h*.45,w*.72);
  sky.addColorStop(0,'#10182a');sky.addColorStop(.52,'#060911');sky.addColorStop(1,'#000000');
  g.fillStyle=sky;g.fillRect(0,0,w,h);
  // A ground plane in data coordinates. Coral denotes the loss side of the current VaR.
  for(let i=-12;i<=12;i++){
   const x=i*.25;
   line([P(x,0,-1.4),P(x,0,1.4)],i===0?'#99cdff80':i%4?'#6888c52b':'#789dde4a',.8);
  }
  for(let i=0;i<=10;i++){
   const z=-1.4+.28*i;
   line([P(-3,0,z),P(3,0,z)],'#789dde40',.8);
  }
  if(!flat){
   path(g,[P(-3,0,-1.4),P(cut,0,-1.4),P(cut,0,1.4),P(-3,0,1.4)]);
   g.fillStyle='#ff5a491a';g.fill();
   line([P(cut,0,-1.4),P(cut,0,1.4)],'#ff886e98');
  }
  let max=123;
  const sets=[];
  for(let i=0;i<count;i++){const r=row(i);sets.push(r);max=Math.max(max,...r);}
  let last,front;
  g.lineJoin='round';
  for(let i=0;i<count;i++){
   const r=sets[i],prior=sets[i-1];
   const growth=i===count-1?ease(clamp(frame-i)):1;
   const z=2.8*(i?i-1+growth:0)/(FULL-1)-1.4;
   const points=[P(-3,0,z)];
   for(let j=0;j<25;j++){
    const height=prior?prior[j]*(1-growth)+r[j]*growth:r[j]*growth;
    points.push(P((j-12)*.24,1.58*height/max,z));
   }
   points.push(P(3,0,z));
   front=points;
   const peak=Math.min(...points.map(p=>p[1]));
   const floor=Math.max(points[0][1],points.at(-1)[1]);
   const fill=g.createLinearGradient(0,peak,0,floor+1);
   fill.addColorStop(0,'#387ef5e0');fill.addColorStop(.36,'#1b4acded');
   fill.addColorStop(.77,'#0e235ddc');fill.addColorStop(1,'#08132f85');
   ridge(g,points);g.closePath();g.fillStyle=fill;g.fill();
   if(last){
    for(let j=1;j<=25;j++)line([last[j],points[j]],'#90c8ff55',.67);
   }
   const end=i===count-1;
   const lighting=g.createLinearGradient(0,peak,0,floor);
   lighting.addColorStop(0,end?'#ffffff':'#93f5ff');
   lighting.addColorStop(.46,end?'#7ceaff':'#5caaff');
   lighting.addColorStop(1,end?'#86ceff':'#3664d6');
   ridge(g,points);g.strokeStyle=lighting;g.lineWidth=end?1.9:detail?1.12:.9;g.stroke();
   if(!flat){
    // Interpolate the boundary between the two sample points surrounding -VaR.
    const n=clamp((cut+2.88)/.24+1,0,25.99),k=Math.floor(n),f=n-k;
    const edge=points[k].map((v,j)=>v+f*(points[k+1][j]-v));
    const tail=points.slice(0,k+1).concat([edge]);
    ridge(g,tail);g.lineTo(...P(cut,0,z));g.closePath();g.fillStyle='#ec563b87';g.fill();
    ridge(g,tail);g.strokeStyle=end?'#ffdab4':'#ff8b67';g.lineWidth=end?2:1;g.stroke();
   }
   last=points;
  }
  for(const [x,y] of front.slice(1,-1)){
   g.beginPath();g.arc(x,y,detail?2:1.25,0,Math.PI*2);g.fillStyle='#daffff';g.fill();
  }
  const font=detail&&!narrow?14:narrow?10:11;
  for(const x of flat?[0]:[-2.4,0,2.4]){
   const [u,v]=P(x,0,1.4);
   label(cash(x*extent/3),u,v+font+4,'#b7cdf6',font,470,'center');
  }
  const pad=detail?w*.045:narrow?11:16;
  if(detail){
   const y=movie?h*.09:short?h*.23:h*.16, fs=narrow?13:short?14:18;
   if(movie)label('RIESGOAF    /    MONTE CARLO',pad,y,'#b7d3ff',16,620);
   label(fmt(a.simulations)+' escenarios',pad,y+(movie?43:0),'white',fs*1.65,550);
   label('VaR '+fmt(portfolio.confidence,portfolio.confidence===97.5?1:0)+' %   '+eur(a.var)+'     ·     ES   '+eur(a.es),pad,y+(movie?74:fs*1.7),'#abccff',fs,460);
   if(!short){
    const lx=movie?w-pad:pad;
    label('Pérdidas en la cola',lx,movie?y+35:y+fs*3.35,'#ffa082',fs*.88,510,movie?'right':'left');
   }
   if(movie){
    label('Cartera   '+eur(a.value)+'    /    '+portfolio.days+(portfolio.days===1?' día':' días'),w-pad,y,'#d7e7ff',18,500,'right');
    label('Cada fila representa 1.000 escenarios   ·   Altura por frecuencia   ·   Modelo ilustrativo',pad,h-42,'#bed2f4',16);
    line([[pad,h-24],[w-pad,h-24]],'#526398');
    line([[pad,h-24],[pad+(w-pad*2)*frame/50,h-24]],'#91dcff',3);
   }
  }else{
   label('LOTE   '+String(count).padStart(2,'0')+'  /  50',pad,narrow?22:27,'#bdd6ff',narrow?10:11,580);
  }
 }

 const pathCamera=t=>({
  yaw:-.74+1.46*ease(clamp(t/.69))-1.22*ease(clamp((t-.69)/.31))+camera.yaw,
  pitch:.23+.54*Math.sin(Math.PI*t)**2+.21*t+camera.pitch
 });
 function invalidate(){if(!raf)raf=requestAnimationFrame(tick);}
 function tick(now){
  raf=0;
  if(!analysis||!live.history.length)return;
  const dt=Math.max(0,Math.min(60,now-stamp));stamp=now;
  const followRate=reducedMotion.matches?1:1-Math.exp(-dt/85);
  if(studio.open){
   if(follow){time=goal=live.history.length/FULL;}
   if(playing){
    goal=time=Math.min(1,time+dt/(recorder?DURATION-1100:DURATION));
    if(time>=1){
     endHold+=dt;
     playing=!!recorder&&endHold<1100;
     if(!recorder)status(hint);
    }
   }else if(Math.abs(time-goal)>.0001){
    time+=(goal-time)*followRate;
    invalidate();
   }else time=goal;
   const frame=clamp(time*FULL,1,live.history.length);
   const angle=pathCamera(time);
   render(large,frame,angle,true);
   if(recorder&&recorder.state==='recording'){
    render(output,frame,angle,true,true);
    if(!playing)recorder.stop();
   }
   $('#scrub').value=Math.round(time*1000);
   $('#filmFrame').textContent=Math.ceil(frame)+' / 50';
   $('#playFilm').textContent=follow?(live.id?'Completar':'Reiniciar'):playing?'Pausar':time>=.999?'Repetir':'Reproducir';
   if(playing)invalidate();
   return;
  }
  if($('#resumen').hidden)return;
  const age=clamp((now-added)/Math.min(delay(),210));
  const animate=live.phase==='running'&&!reducedMotion.matches;
  const frame=current()-(animate?.94*(1-age):0);
  scroll+=(desired-scroll)*followRate;
  const turn=reducedMotion.matches?0:.28*(frame/FULL-1)+.67*scroll;
  render(small,frame,{yaw:-.43+turn+preview.yaw,pitch:.42+.22*scroll+preview.pitch});
  small.dataset.lot=Math.ceil(frame);
  if(visible&&animate&&age<1||Math.abs(desired-scroll)>.001)invalidate();
 }
 function update(){
  added=performance.now();
  record.disabled=live.history.length<FULL;
  $('#scrub').disabled=record.disabled;
  $('#playFilm').disabled=live.finishing;
  if(studio.open&&follow){
   if(live.history.length===FULL){follow=false;time=goal=1;status(hint);}
   else status('El recorrido se habilita al completar los 50 lotes');
  }
  invalidate();
 }
 function seek(t){
  if(recorder||live.history.length!==FULL)return;
  follow=playing=false;goal=clamp(t);
  status(hint);
  invalidate();
 }
 function play(){
  if(follow&&!live.id){studio.close();load(portfolio.positions);return;}
  if(follow){complete();return;}
  if(recorder||live.history.length!==FULL)return;
  follow=false;
  if(!playing&&time>.998)time=0;
  playing=!playing;goal=time;
  status(hint);invalidate();
 }
 $('#expand').onclick=()=>{
  Object.assign(camera,orbit());
  follow=live.history.length<FULL;
  playing=!follow&&!reducedMotion.matches;
  time=goal=playing?0:current()/FULL;
  status(hint);
  studio.showModal();
  large.focus();
  update();
 };
 $('#exitStudio').onclick=()=>studio.close();
 studio.onclose=()=>{
  playing=false;
  if(recorder&&recorder.state==='recording'){recorder.discard=true;recorder.stop();}
  invalidate();
 };
 $('#homeCamera').onclick=()=>{Object.assign(camera,orbit());invalidate();};
 $('#playFilm').onclick=play;
 $('#scrub').oninput=e=>seek(e.target.value/1000);
 studio.addEventListener('wheel',e=>{
  e.preventDefault();
  seek(goal+e.deltaY*(e.deltaMode===1?.018:.00058));
 },{passive:false});
 studio.addEventListener('keydown',e=>{
  if(e.code==='Space'&&e.target.tagName!=='BUTTON'){e.preventDefault();play();}
  if(['PageUp','PageDown','Home','End'].includes(e.key)){
   e.preventDefault();
   seek(e.key==='Home'?0:e.key==='End'?1:goal+(e.key==='PageUp'?-.1:.1));
  }
 });
 for(const el of [small,large]){
  const cam=el===large?camera:preview;
  el.onpointerdown=e=>{
   if(recorder)return;
   el.setPointerCapture(e.pointerId);
   drag={x:e.clientX,y:e.clientY,...cam,start:goal};
  };
  el.onpointermove=e=>{
   if(!drag||!el.hasPointerCapture(e.pointerId))return;
   const x=e.clientX-drag.x,y=e.clientY-drag.y;
   cam.yaw=clamp(drag.yaw-x*3/el.clientWidth,-1.6,1.6);
   if(el===large&&e.pointerType==='touch')seek(drag.start-y/el.clientHeight);
   else cam.pitch=clamp(drag.pitch+y*1.6/el.clientHeight,-.58,.85);
   invalidate();
  };
  el.onlostpointercapture=()=>drag=null;
  el.ondblclick=()=>{Object.assign(cam,orbit());invalidate();};
  el.onkeydown=e=>{
   if(!e.key.startsWith('Arrow')||recorder)return;
   e.preventDefault();
   cam.yaw=clamp(cam.yaw+(e.key==='ArrowRight'?.09:e.key==='ArrowLeft'?-.09:0),-1.6,1.6);
   cam.pitch=clamp(cam.pitch+(e.key==='ArrowUp'?.07:e.key==='ArrowDown'?-.07:0),-.58,.85);
   invalidate();
  };
 }
 function pageScroll(){
  if(!visible||reducedMotion.matches)return;
  const r=small.getBoundingClientRect();
  desired=clamp((innerHeight*.63-r.top-r.height/2)/innerHeight,-.48,.78);
  invalidate();
 }
 new IntersectionObserver(([entry])=>{visible=entry.isIntersecting;pageScroll();invalidate();}).observe(small);
 const resize=new ResizeObserver(()=>{pageScroll();invalidate();});
 resize.observe(small);resize.observe(large);
 window.addEventListener('scroll',pageScroll,{passive:true});

 const type=window.MediaRecorder&&HTMLCanvasElement.prototype.captureStream&&
  ['video/webm;codecs=vp9','video/webm;codecs=vp8','video/webm','video/mp4'].find(t=>MediaRecorder.isTypeSupported(t));
 if(!type)record.hidden=true;
 function lock(locked){
  for(const id of ['#playFilm','#scrub','#homeCamera'])$(id).disabled=locked;
  record.textContent=locked?'Cancelar grabación':'Grabar vídeo';
 }
 record.onclick=()=>{
  if(recorder){
   recorder.discard=true;
   if(recorder.state==='recording')recorder.stop();
   playing=false;
   return;
  }
  const chunks=[];
  let stream;
  function cleanup(){
   stream?.getTracks().forEach(t=>t.stop());
   recorder=output=null;
   lock(false);
  }
  try{
   output=document.createElement('canvas');
   output.width=1280;output.height=720;
   Object.assign(camera,orbit());
   render(output,1,pathCamera(0),true,true);
   stream=output.captureStream(30);
   const encoder=new MediaRecorder(stream,{mimeType:type,videoBitsPerSecond:6500000});
   recorder=encoder;
   encoder.ondataavailable=e=>{if(e.data.size)chunks.push(e.data);};
   encoder.onerror=()=>{encoder.failed=true;};
   encoder.onstop=()=>{
    cleanup();
    if(encoder.discard){status(hint);return;}
    if(encoder.failed||!chunks.length){status('No se pudo codificar el recorrido en este navegador.');return;}
    const link=document.createElement('a');
    link.href=URL.createObjectURL(new Blob(chunks,{type}));
    link.download='riesgoaf-'+analysis.seed+(type.includes('mp4')?'.mp4':'.webm');
    link.click();
    setTimeout(()=>URL.revokeObjectURL(link.href),30000);
    status('Vídeo generado · 1280 × 720');
   };
   encoder.start();
   lock(true);
   follow=false;endHold=0;time=goal=0;playing=true;
   status('Grabando el recorrido · Mantén esta pestaña visible');
   invalidate();
  }catch{
   cleanup();status('Este navegador no ha podido iniciar la grabación.');
  }
 };
 window.addEventListener('beforeprint',()=>{if(analysis)render(small,current(),{yaw:-.43,pitch:.42});});
 return {update};
})();
