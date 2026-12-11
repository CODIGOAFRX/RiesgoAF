'use strict';

// Each request advances the Java RNG. The browser only sets the cadence and draws returned samples.
const live={id:null,target:50000,phase:'idle',timeout:null,pending:false,buffer:null,history:[],finishing:false};
const reducedMotion=matchMedia('(prefers-reduced-motion: reduce)');
const delay=()=>Number($('#speed').value);
function stopRun(){
 clearTimeout(live.timeout);
 if(live.id)cancelRun(live.id);
 live.id=null;
 live.pending=live.finishing=false;
 live.buffer=null;

}
function restoreRun(){
 if(live.phase==='review'){review(live.history.length);return;}
 live.phase=analysis.simulations===live.target?'done':'interrupted';
 renderControls();
}
function startRun(first){
 Object.assign(live,{id:first.id,target:first.target,phase:'running',history:[],pending:false,buffer:null,finishing:false});
 resetCapital();
 paintFrame(first);
}
function renderControls(){
 const current=analysis.simulations;
 const done=live.phase==='done',interrupted=live.phase==='interrupted';
 const reviewing=live.phase==='review';
 const canReview=(done||reviewing)&&live.history.length===live.target/1000;
 const names={running:'Calculando',paused:'En pausa',done:'Completado',review:'Revisión',interrupted:'Interrumpido',finishing:'Completando'};
 $('#live').dataset.state=live.phase;
 if($('#state').textContent!==names[live.phase])$('#state').textContent=names[live.phase];
 $('#runs').textContent=fmt(current)+' / '+fmt(live.target);
 $('#progressLabel').textContent=canReview?'Explorar lotes':pct(current/live.target,0);
 $('#replay').hidden=!canReview;
 $('progress').hidden=canReview;
 if(canReview){
  $('#replay').max=live.history.length;
  $('#replay').value=current/1000;
  $('#replay').setAttribute('aria-valuetext',fmt(current)+' escenarios');
 }
 $('progress').value=current;
 $('#pause').disabled=live.finishing;
 $('#pause').textContent=reviewing?'Ver final':done||interrupted?'Repetir':live.phase==='paused'?'Reanudar':'Pausar';
 $('#pause').title=done?'Recalcular con la misma semilla':'';
 $('#runAgain').title='Generar otra muestra de 50.000 escenarios';
 $('#finish').hidden=done||interrupted||reviewing;
 $('#finish').disabled=live.finishing;
 $('#runAgain').hidden=!done&&!interrupted&&!reviewing;
 $('#speed').disabled=live.finishing;
 $('#export').title=done?'Exportar informe y datos':'Solo se pueden exportar posiciones hasta completar la simulación.';
 if(dialog.open&&$('#risk')){
  $('#risk').disabled=$('#report').disabled=!done;
  if(done&&$('#exportFinish')){$('#exportFinish').previousElementSibling.remove();$('#exportFinish').remove();}
 }
}
function schedule(){
 clearTimeout(live.timeout);
 if(live.phase==='running'&&!live.pending&&live.id)
  live.timeout=setTimeout(nextBatch,delay());
}
async function nextBatch(){
 const id=live.id;
 if(!id||live.pending||live.phase==='paused')return;
 live.pending=true;
 const finish=live.finishing;
 try{
  const path='runs/'+id+'?offset='+analysis.simulations+'&finish='+finish;
  const frame=await request(path,{});
  if(live.id!==id)return;
  live.pending=false;
  if(live.phase==='paused'){live.buffer=frame;return;}
  paintFrame(frame);
  if(live.finishing&&live.id)nextBatch();
 }catch(e){
  if(live.id!==id)return;
  stopRun();
  live.finishing=false;
  restoreRun();
  alertBox('#error','Cálculo incompleto. '+e.message+' Pulsa Repetir para reiniciar.');
 }
}
function paintFrame(frame){
 const a=frame.analysis;
 const prev=live.history.length?analysis:null;
 analysis=a;
 live.history.push(...(frame.intermediate||[]),a);
 if(a.simulations===live.target){
  live.phase='done';
  live.id=null;
  live.finishing=false;
 }
 summary();renderControls();trace();
 window.terrain?.update();
 if(prev){
  if(live.phase==='done')holdings();
  else sortedContributions();
 }
 schedule();
}
function sortedContributions(){
 // Keep the edit buttons in place while estimates are converging.
 const byCode=new Map(analysis.rows.map(r=>[r.code,r.tailLoss]));
 for(const tr of $$('#holdings tbody tr')){
  const loss=byCode.get(tr.cells[0].firstChild.textContent);
  if(loss===undefined)continue;
  tr.cells[6].textContent=eur(loss,2);
  tr.cells[6].className=loss<0?'positive':'';
 }
}
function complete(){
 if(!live.id)return;
 clearTimeout(live.timeout);
 live.finishing=true;
 live.phase='finishing';
 renderControls();
 if(live.buffer){const frame=live.buffer;live.buffer=null;paintFrame(frame);}
 nextBatch();
}
$('#finish').onclick=complete;
$('#pause').onclick=()=>{
 if(live.phase==='review'){review(live.history.length);return;}
 if(!live.id){load(portfolio.positions);return;}
 if(live.phase==='running'){
  clearTimeout(live.timeout);
  live.phase='paused';

 }else if(live.phase==='paused'){
  live.phase='running';
  if(live.buffer){const f=live.buffer;live.buffer=null;paintFrame(f);}
  else nextBatch();
 }
 renderControls();
};
$('#speed').onchange=schedule;
$('#runAgain').onclick=()=>load(portfolio.positions,example,null,crypto.getRandomValues(new Uint32Array(1))[0]);

function review(batch){

 analysis=live.history[batch-1];
 live.phase=batch===live.history.length?'done':'review';
 summary();trace();holdings();renderControls();
 window.terrain?.update();
}
$('#replay').oninput=e=>review(+e.target.value);
function trace(){
 const values=live.history.map(v=>v.var);
 const low=Math.min(...values),diff=Math.max(...values)-low;
 const coords=live.history.map(a=>[4+392*a.simulations/live.target,diff?31-26*(a.var-low)/diff:18]);
 const [x,y]=coords[live.history.indexOf(analysis)];
 $('#trace').innerHTML='<path d="M4 18H396" stroke="#323744" stroke-dasharray="3 4"/>'+
  '<polyline fill="none" stroke="#70a0ff" stroke-width="1.7" vector-effect="non-scaling-stroke" points="'+coords.map(c=>c.join(',')).join(' ')+'"/>'+
  '<circle cx="'+x+'" cy="'+y+'" r="3.6" fill="#70a0ff"/>';
 $('#latest').textContent=eur(analysis.var);
}
const amount=$('#capital');
function resetCapital(){
 amount.value=fmt(analysis.value,Number.isInteger(analysis.value)?0:2);
 $('#capitalPrint').textContent=amount.value+' €';
 $('#amountActions').hidden=true;
 $('#capitalNote').textContent='Editar importe · '+portfolio.positions.length+(portfolio.positions.length===1?' posición':' posiciones');
 amount.setCustomValidity('');
}
amount.onfocus=()=>{
 if($('#amountActions').hidden)amount.value=amount.value.replaceAll('.','');
 amount.select();
 $('#capitalNote').textContent='Se mantendrán los pesos de la cartera.';
 $('#amountActions').hidden=false;
};
amount.oninput=()=>amount.setCustomValidity('');
amount.onkeydown=e=>{
 if(e.key==='Escape'){e.preventDefault();resetCapital();amount.blur();}
};
$('#undo').onclick=resetCapital;
$('#capitalForm').addEventListener('focusout',()=>{
 setTimeout(()=>{
  if(!$('#capitalForm').contains(document.activeElement)&&!$('#amountActions').hidden)resetCapital();
 },0);
});
$('#capitalForm').onsubmit=e=>{
 e.preventDefault();
 let s=amount.value.trim().replace(/[€\s]/g,'');
 if(/^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(s))s=s.replaceAll('.','');
 s=s.replace(',','.');
 if(!/^\d{1,11}(\.\d{1,2})?$/.test(s)||Number(s)<=0){
  amount.setCustomValidity('Escribe un importe positivo, por ejemplo 25.000,50.');
  amount.reportValidity();
  return;
 }
 amount.blur();
 load(portfolio.positions,false,s);
};
route();
reset();
