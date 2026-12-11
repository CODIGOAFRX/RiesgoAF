'use strict';
const $=s=>document.querySelector(s);
const $$=s=>[...document.querySelectorAll(s)];
const formats=new Map();
function fmt(n,d=0){
 if(!formats.has(d))formats.set(d,new Intl.NumberFormat('es-ES',{minimumFractionDigits:d,maximumFractionDigits:d,useGrouping:'always'}));
 return formats.get(d).format(Math.abs(n)<.5*10**(-d)?0:n).replace('-','−');
}
const eur=(n,d=0)=>fmt(n,d)+' €';
const signed=n=>(n>=.5?'+':'')+eur(n);
const pct=(n,d=1)=>fmt(n*100,d)+' %';
const sign=n=>n<0?'negative':n>0?'positive':'';
const escapeText=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const paths={
  download:'M4 15v4h16v-4M12 3v11m-5-5 5 5 5-5',upload:'M4 15v4h16v-4M12 15V4m-5 5 5-5 5 5',
  plus:'M5 12h14M12 5v14',close:'M5 5l14 14m0-14L5 19',edit:'M15 5l4 4M4 20l5-1L21 7l-4-4L5 15z',
  book:'M12 6C9 4 6 4 2 5v14q5-2 10 1 5-3 10-1V5q-5-1-10 1v14',
  info:'M12 2a10 10 0 1 0 0 20 10 10 0 1 0 0-20M12 11v5m0-9v.4',
  down:'M12 4v16m-6-6 6 6 6-6',up:'M12 20V4m-6 6 6-6 6 6',right:'M5 12h14m-6-6 6 6-6 6'
};
const icon=k=>'<svg width="18" height="18" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="'+paths[k]+'"/></svg>';
$$('[data-icon]').forEach(i=>i.innerHTML=icon(i.dataset.icon));
$$('.help').forEach(el=>el.innerHTML=icon('info'));
const types={EQUITY:'Renta variable',BOND:'Renta fija',GOLD:'Oro',CASH:'Efectivo'};
const presets={joint:[-15,100,-6,5],y22:[-19.44,237,6.27,.4],y20:[16.26,-100,-8.27,24.6],rates:[0,200,0,0],dollar:[0,0,-12,0],crash:[-30,-75,4,10],rally:[15,-50,0,-5],neutral:[0,0,0,0]};
const sliders=[['equity','Bolsa global',50,.01],['rates','Tipos de interés',500,1],['usd','Dólar frente al euro',30,.01],['gold','Oro en dólares',50,.01]];
const dialog=$('#dialog');
let portfolio,analysis,stress,example=true,sort='tailLoss',order=-1,version=0,stressId=0,timer;
const selection=()=>({days:+$('#days').value,confidence:+$('#level').value});
const shock=()=>Object.fromEntries(sliders.map(([k])=>[k,+$('#'+k).value]));
function alertBox(id,msg=''){
 const e=$(id);e.hidden=!msg;e.textContent=msg;
}
async function load(positions,demo=example,capital=null,seed=analysis?.seed??721031){
 const id=++version;
 stopRun();
 ++stressId;
 clearTimeout(timer);
 alertBox('#error');
 alertBox('#formError');
 $('#loading').hidden=!!analysis;
 $('#results').setAttribute('aria-busy','true');
 $('#results').inert=true;
 $('#export').disabled=true;
 const candidate={positions,...selection()};
 let first;
 try{
  first=await request('runs',{portfolio:candidate,capital,seed});
  if(id!==version){cancelRun(first.id);return;}
  const s=await request('stress',{portfolio:first.portfolio,shock:shock()});
  if(id!==version){cancelRun(first.id);return;}
  portfolio=first.portfolio; analysis=first.analysis; stress=s; example=demo;
  if(dialog.open)dialog.close();
  $('#results').hidden=false;
  $('#badge').textContent=demo?'Ejemplo':'Personalizada';
  $('#portfolioName').textContent=demo?'Cartera global':'Mi cartera';
  $('#reset').hidden=demo;
  startRun(first);
  holdings(); buildMatrix(); reprice(); route();
  if(id===1)window.scrollTo(0,0);
 }catch(e){
  if(first?.id)cancelRun(first.id);
  if(id!==version)return;
  if(portfolio){$('#days').value=portfolio.days;$('#level').value=portfolio.confidence;resetCapital();restoreRun();}
  alertBox(dialog.open?'#formError':'#error',e.message);
 }finally{
  if(id===version){$('#loading').hidden=true;$('#export').disabled=!analysis;$('#results').inert=false;$('#results').setAttribute('aria-busy','false');}
 }
}
async function reset(){
 try{
  const r=await fetch('cartera.csv');
  await load(await request('import',await r.text()),true,null,721031);
 }catch(e){$('#loading').hidden=true;alertBox('#error',e.message);}
}
function route(){
 const page=['escenarios','correlaciones'].includes(location.hash.slice(1))?location.hash.slice(1):'resumen';
 $$('.page').forEach(el=>el.hidden=el.id!==page);
 $$('nav a').forEach(a=>a.hash==='#'+page?a.setAttribute('aria-current','page'):a.removeAttribute('aria-current'));
 $('#timeLabel').hidden=$('#levelLabel').hidden=page!=='resumen';
 $('#metrics').classList.toggle('printOnly',page!=='resumen');
 if(analysis&&page==='resumen') window.terrain?.update();
}
window.addEventListener('hashchange',()=>{route();window.scrollTo(0,0);});
for(const input of ['#days','#level']) $(input).onchange=()=>{if(portfolio)load(portfolio.positions);};
function summary(){
 const a=analysis,p=portfolio;
 const level=$('#level').selectedOptions[0].textContent;
 const cards=[
  ['Valor en riesgo',eur(a.var,a.var>0&&a.var<100?2:0),'VaR '+level+' · '+pct(a.var/a.value,2)+' del total','var'],
  ['Expected Shortfall',eur(a.es,a.es>0&&a.es<100?2:0),'ES '+level+' · '+pct(a.es/a.value,2)+' del total','es'],
  ['Volatilidad anual',pct(a.annualVol,2),'Modelo de factores','vol']
 ];
 cards.forEach(([name,number,sub,id])=>{
  const metric=$('#'+id+'Metric');
  if(!metric.children.length)metric.innerHTML=`<div class="sub">${name}<button class="help" data-info="${id}" aria-label="Explicar ${name}">${icon('info')}</button></div><strong></strong><small></small>`;
  metric.querySelector('strong').textContent=number;
  metric.querySelector('small').textContent=sub;
 });
 $('#tail').innerHTML='<b></b>Peor '+pct(a.tailCount/a.simulations,p.confidence===97.5?1:0);
 $('#insight').innerHTML=`En los <strong>${fmt(a.tailCount)} peores resultados</strong> a ${$('#days').selectedOptions[0].textContent}, la pérdida media es de <strong>${eur(a.es)}</strong>.`;
 const ranked=a.rows.map(r=>({...r,share:a.es>0?r.tailLoss/a.es:0})).sort((l,r)=>r.share-l.share);
 const max=Math.max(...ranked.flatMap(r=>[Math.abs(r.share),r.weight]))*1.04;
 $('#bars').innerHTML=ranked.map(r=>`<div class="share" title="${r.code} · Peso ${pct(r.weight)} · Aporte al ES ${eur(r.tailLoss,2)}"><span>${r.code}</span><div class="bar"><em class="${r.share<0?'hedge':''}" style="width:${100*Math.abs(r.share)/max}%"></em><i style="left:${100*r.weight/max}%"></i></div><span class="${r.share<0?'positive':''}">${a.es>0?pct(r.share):'—'}</span></div>`).join('');
 const top=ranked[0];
 $('#concentration').innerHTML=a.es>0?`<strong>${top.code}</strong> concentra el <strong>${pct(top.share)}</strong> del ES con un peso del ${pct(top.weight)}.`:'No hay pérdidas en la cola del modelo.';
}
function positionLabel(p){
 return `<td>${p.code}<span>${escapeText(p.name)}</span></td>`;
}
function holdings(){
 const p=portfolio.positions;
 $('#nPos').textContent=p.length;
 $('#add').disabled=p.length>=40;
 const cols=[['code','Activo'],['kind','Clase'],['currency','Divisa'],['value','Valor'],['weight','Peso'],['volatility','Vol. anual'],['tailLoss','Aporte al ES']];
 const rows=p.map((v,i)=>({...v,...analysis.rows[i],i})).sort((a,b)=>order*(typeof a[sort]==='number'?a[sort]-b[sort]:a[sort].localeCompare(b[sort])));
 $('#holdings').innerHTML='<thead><tr>'+cols.map(([k,v])=>`<th aria-sort="${k===sort?(order===-1?'descending':'ascending'):'none'}"><button class="sort" data-sort="${k}">${v}${k===sort?icon(order===-1?'down':'up'):''}</button></th>`).join('')+'<th class="edit"><span class="sr">Editar</span></th></tr></thead><tbody>'+
 rows.map(r=>`<tr>${positionLabel(r)}<td>${types[r.kind]}</td><td>${r.currency}</td><td>${eur(r.value,2)}</td><td>${pct(r.weight)}</td><td>${pct(r.volatility)}</td><td class="${r.tailLoss<0?'positive':''}">${eur(r.tailLoss,2)}</td><td class="edit"><button class="plain" data-edit="${r.i}" aria-label="Editar ${r.code}">${icon('edit')}</button></td></tr>`).join('')+'</tbody>';
}
function buildMatrix(){
 const a=analysis,p=portfolio.positions;
 $('#correlation').style.minWidth=(p.length+1)*78+'px';
 $('#correlation').innerHTML='<thead><tr><th></th>'+p.map(r=>'<th>'+r.code+'</th>').join('')+'</tr></thead><tbody>'+p.map((r,i)=>`<tr><th>${r.code}</th>`+a.correlation[i].map((c,j)=>{
  const color=c===null?'var(--soft)':`color-mix(in srgb,${c>=0?'#254ccd':'#aa4936'} ${Math.abs(c)*100}%,var(--soft))`;
  return `<td><button data-pair="${i},${j}" aria-label="${r.code} y ${p[j].code}, ${c===null?'sin variación':fmt(c,2)}" style="background:${color};color:${Math.abs(c)>.62?'white':'var(--ink)'}">${c===null?'—':fmt(c,2)}</button></td>`;
 }).join('')+'</tr>').join('')+'</tbody>';
 $('.matrix').classList.toggle('large',p.length>14);
 const pairs=[];
 p.forEach((v,i)=>p.slice(0,i).forEach((w,j)=>{
   const c=a.correlation[i][j];
   if(c!==null)pairs.push({text:v.code+' / '+w.code,c});
 }));
 pairs.sort((a,b)=>Math.abs(b.c)-Math.abs(a.c));
 $('#printPairs').innerHTML='<h3>Pares con mayor correlación en valor absoluto</h3>'+pairs.slice(0,12).map(v=>'<p>'+v.text+' · '+fmt(v.c,3)+'</p>').join('');
 pair(0,p.length>1?1:0);
}
function pair(i,j){
 const v=analysis.correlation[i][j],p=portfolio.positions;
 $('#pair').textContent=p[i].name+' / '+p[j].name+' · '+(v===null?'La correlación no está definida cuando una posición no varía.':fmt(v,3)+' · '+(i===j?'Misma posición.':v>0?'Tienden a moverse en la misma dirección.':v<0?'Tienden a moverse en direcciones opuestas.':'Sin correlación lineal en el modelo.'));
 $$('#correlation button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.pair===i+','+j)));
}
function reprice(){
 const rows=stress.rows.map((r,i)=>({...r,...portfolio.positions[i]})).sort((a,b)=>a.pnl-b.pnl);
 const max=Math.max(...rows.map(r=>Math.abs(r.pnl)),.001);
 $('#delta').className=sign(stress.pnl);
 $('#delta').innerHTML=signed(stress.pnl)+' <small>'+pct(stress.pnl/analysis.value,2)+'</small>';
 $('#after').textContent=eur(analysis.value)+' iniciales · '+eur(stress.after)+' tras el escenario';
 $('#waterfall').innerHTML=rows.map(r=>{
  const width=Math.abs(r.pnl)/max*50;
  return `<div class="change"><span>${r.code}</span><div class="bar"><em class="${r.pnl>0?'gain':''}" style="width:${width}%;left:${r.pnl<0?50-width:50}%"></em></div><span class="${sign(r.pnl)}">${signed(r.pnl)}</span></div>`;
 }).join('');
 const worst=rows[0];
 $('#driver').textContent=worst.pnl<0?worst.name+' registra la mayor caída del escenario con '+eur(-worst.pnl,2)+' de pérdida.':'Ninguna posición pierde valor con estos cambios.';
 $('#stressRows').innerHTML='<thead><tr><th>Activo</th><th>Valor inicial</th><th>Efecto del activo</th><th>Efecto divisa</th><th>Variación</th><th>Valor final</th></tr></thead><tbody>'+rows.map(r=>`<tr>${positionLabel(r)}<td>${eur(r.value,2)}</td><td>${eur(r.localPnl,2)}</td><td>${eur(r.currencyPnl,2)}</td><td class="${sign(r.pnl)}">${eur(r.pnl,2)}</td><td>${eur(r.after,2)}</td></tr>`).join('')+'</tbody>';
}
function shockLabels(){
 const preset=$('#preset').value;
 const year=preset==='y20'?2020:preset==='y22'?2022:null;
 $('#scenarioNote').innerHTML=year?'Cambios anuales de '+year+' aplicados de una vez a tu cartera actual. Aproximación con el S&P 500 y el Tesoro de EE. UU. a 10 años. <button class="source" data-info="history">Fuentes y cálculo</button>':'Variaciones hipotéticas e instantáneas. 100 puntos básicos (pb) equivalen a un punto porcentual.';
 for(const [k] of sliders){
  const n=+$('#'+k).value;
  $('#out-'+k).value=(n>0?'+':'')+fmt(n,Number.isInteger(n)?0:2)+(k==='rates'?' pb':' %');
 }
}
function setPreset(key){
 sliders.forEach(([k],i)=>$('#'+k).value=presets[key][i]);
 shockLabels();
}
function updateStress(){
 shockLabels();
 const current=++stressId;
 clearTimeout(timer);
 $('#export').disabled=true;
 timer=setTimeout(async()=>{
  try{
   const result=await request('stress',{portfolio,shock:shock()});
   if(current!==stressId)return;
   stress=result; reprice();
   $('#export').disabled=false;
   alertBox('#error');
  }catch(e){if(current===stressId)alertBox('#error','No se actualizó el escenario. '+e.message);}
 },80);
}
$('#sliders').innerHTML=sliders.map(([k,label,limit,step])=>`<label><span class="split">${label}<output id="out-${k}" for="${k}"></output></span><input id="${k}" type="range" min="-${limit}" max="${limit}" step="${step}" aria-label="${label}"></label>`).join('');
$('#sliders').oninput=()=>{$('#preset').value='custom';updateStress();};
$('#preset').onchange=e=>{setPreset(e.target.value);updateStress();};
setPreset('joint');

const help={
 history:['Escenarios históricos','Usamos el S&P 500 sin dividendos como aproximación al mercado y la variación del rendimiento del Tesoro estadounidense a 10 años como desplazamiento paralelo de los tipos. Datos de <a href="https://www.spglobal.com/spdji/en/documents/commentary/market-attributes-us-equities-202308.pdf#page=5" rel="noopener" target="_blank">S&P Dow Jones Indices</a>. El oro en dólares y en euros procede del World Gold Council para <a href="https://www.gold.org/goldhub/research/outlook-2021" rel="noopener" target="_blank">2020</a> y <a href="https://www.gold.org/goldhub/research/gold-market-commentary-december-2022" rel="noopener" target="_blank">2022</a>. Aproximamos el cambio del dólar dividiendo el factor de crecimiento del oro en euros entre el del oro en dólares y restando uno. Es una revaloración instantánea de tus posiciones actuales, sin reconstruir el recorrido del año.'],
 value:['Valor de cartera','Introduce el valor de mercado de cada posición ya convertido a euros. La divisa indica si conserva exposición al dólar. El motor no consulta precios ni tipos de cambio.'],
 var:['Valor en riesgo (VaR)','Umbral de pérdida que no se supera con la confianza elegida dentro del modelo. Al 95 %, aproximadamente un 5 % de las simulaciones puede registrar una pérdida superior. No representa la pérdida máxima.'],
 es:['Expected Shortfall (ES)','Pérdida media de la cola de la cartera. Al 95 %, se promedian las pérdidas de los 2.500 peores resultados del conjunto de 50.000 simulaciones.'],
 vol:['Volatilidad anual','Se calcula con los pesos actuales y la matriz de covarianzas de los rendimientos logarítmicos anuales. No se ha estimado con datos históricos.'],
 hist:['Distribución 3D','Cada fila agrupa 1.000 escenarios en 25 intervalos. De izquierda a derecha se leen las pérdidas y ganancias en euros. La altura representa la frecuencia y las filas más recientes aparecen delante. El coral indica la zona de pérdidas a partir del VaR. La curva interpola los recuentos para visualizar el relieve. Arrastra para girar o abre Explorar 3D para recorrer los lotes.'],
 share:['Contribución al riesgo','En los peores resultados de la cartera, se promedia la pérdida de cada posición y se divide entre el ES total. Una aportación negativa, en verde, indica que ese activo compensa parte de las pérdidas. La línea negra marca el peso por valor.'],
 stress:['Prueba de estrés','El escenario se aplica de una vez. La bolsa se mueve según (1 + variación) elevado a la beta. Para bonos se usa exp(−duración × cambio de tipos en decimal). El oro sigue el cambio elegido. Después se aplica el movimiento del dólar al nuevo valor de cada posición USD.'],
 corr:['Correlación del modelo','Coeficiente entre −1 y 1 calculado a partir de factores compartidos. El signo indica la dirección de la relación lineal. La volatilidad propia de cada posición es independiente. El efectivo en euros no varía y su correlación no está definida.']
};
function modal(title,body){
 $('#modalHeading').textContent=title;
 $('#content').innerHTML=body;
 alertBox('#formError');
 if(!dialog.open)dialog.showModal();
 dialog.scrollTop=0;
}
$('#close').onclick=()=>dialog.close();
$('#guide').onclick=()=>modal('Metodología',`<p>Modelo multifactorial ilustrativo. Las sensibilidades y volatilidades son hipótesis. No hay precios en directo ni calibración histórica.</p>
<h3>Simulación reproducible</h3><p>Java 21 calcula 50 lotes de 1.000 escenarios. La velocidad regula cuándo se pide el siguiente lote. Completar calcula todos los restantes de una vez. Los indicadores son provisionales hasta llegar a 50.000. Semilla actual ${analysis?.seed??721031}. Repetir conserva la muestra y Volver a simular genera otra.</p><p>Se usan 252 sesiones al año, factores normales correlacionados y rendimientos lognormales con retorno esperado cero en euros. Cada cambio de capital mantiene los pesos, salvo redondeo al céntimo.</p>
<h3>Supuestos anuales</h3><p>Bolsa global del 18 %, dólar del 9 %, oro del 16 % y cambios de tipos con desviación de 100 pb. La renta variable aplica su beta, los bonos su duración y cada posición suma una volatilidad propia independiente.</p>
${['var','es','share','stress','corr'].map(k=>'<h3>'+help[k][0]+'</h3><p>'+help[k][1]+'</p>').join('')}
<h3>Límites</h3><p>No se modelan impagos, liquidez, cupones, costes, saltos ni cambios de correlación. Los escenarios no son previsiones. Los importes se redondean solo al mostrarlos.</p>`);
document.addEventListener('click',e=>{
 const b=e.target.closest('button');
 if(!b)return;
 const d=b.dataset;
 if(d.info)modal(help[d.info][0],'<p>'+help[d.info][1]+'</p><button class="linkrow" id="more">Ver metodología completa '+icon('right')+'</button>');
 if(b.id==='more')$('#guide').click();
 if(d.sort){order=d.sort===sort?-order:-1;sort=d.sort;holdings();}
 if(d.edit!==undefined)edit(+d.edit);
 if(d.pair)pair(...d.pair.split(',').map(Number));
});
function confirmAction(title,text,label,action){
 modal(title,'<p>'+text+'</p><div class="right"><button id="back">Cancelar</button><button id="yes" class="ink">'+label+'</button></div>');
 $('#back').onclick=()=>dialog.close();
 $('#yes').onclick=action;
}
$('#reset').onclick=()=>confirmAction('Volver a la cartera de ejemplo','Se sustituirán las posiciones actuales. Puedes exportarlas a CSV antes de continuar.','Restaurar',reset);
function edit(index){
 const p=portfolio.positions[index]||{code:'',name:'',kind:'EQUITY',value:'',currency:'EUR',exposure:1,residual:0};
 modal(index==null?'Añadir posición':'Editar '+p.code,`
 <form id="editForm">
 <div class="formgrid">
 <label>Código<input required id="code" maxlength="16" value="${p.code}" placeholder="SPX"></label>
 <label>Clase<select id="kind">${Object.entries(types).map(([k,v])=>'<option value="'+k+'">'+v+'</option>').join('')}</select></label>
 <label class="wide">Nombre<input id="assetName" value="${escapeText(p.name)}" required maxlength="60"></label>
 <label>Valor actual en EUR<input id="value" type="number" step=".01" min=".01" max="1000000000" required value="${p.value}"></label>
 <label>Divisa de exposición<select id="fx"><option>EUR</option><option>USD</option></select></label>
 <label id="exLabel"><span id="exText">Beta</span><input type="number" step="any" min="0" required id="exposure" value="${p.exposure}"></label>
 <label id="resLabel">Vol. propia anual (%)<input type="number" step="any" min="0" max="80" required id="specific" value="${p.residual}"></label>
 <p class="wide sub">El valor se introduce en euros para todas las divisas. La volatilidad propia representa el riesgo adicional a los factores comunes.</p>
 </div>
 <div class="right">${index!=null&&portfolio.positions.length>1?'<button class="remove" type="button" id="delete">Eliminar</button>':''}<button class="primary">Guardar y calcular</button></div></form>`);
 $('#kind').value=p.kind;$('#fx').value=p.currency;
 function fields(changed){
  const k=$('#kind').value;
  $('#exLabel').hidden=$('#exposure').disabled=['CASH','GOLD'].includes(k);
  $('#resLabel').hidden=$('#specific').disabled=k==='CASH';
  $('#exText').textContent=k==='BOND'?'Duración (años)':'Beta de mercado';
  $('#exposure').max=k==='BOND'?40:3;
  if(changed){
   $('#exposure').value=k==='BOND'?5:k==='CASH'?0:1;
   $('#specific').value=0;
  }
 }
 fields(false);$('#kind').onchange=()=>fields(true);
 if($('#delete'))$('#delete').onclick=()=>confirmAction('Eliminar '+p.code,'Se recalculará la cartera sin esta posición.','Eliminar',()=>load(portfolio.positions.filter((_,i)=>i!==index),false));
 $('#editForm').onsubmit=e=>{
  e.preventDefault();
  const next=portfolio.positions.slice();
  next[index??next.length]={code:$('#code').value.trim().toUpperCase(),name:$('#assetName').value.trim(),kind:$('#kind').value,
   value:+$('#value').value,currency:$('#fx').value,exposure:+$('#exposure').value,residual:+$('#specific').value};
  load(next,false);
 };
}
$('#add').onclick=()=>edit();
$('#import').onclick=()=>{
 modal('Importar cartera',`<p>El CSV sustituirá las posiciones de esta sesión. Usa la plantilla con 1 a 40 filas, columnas separadas por comas y punto decimal. No incluyas comas en los nombres.</p>
 <p><a download href="cartera.csv">Descargar plantilla CSV</a></p>
 <label>Archivo CSV en UTF-8<input id="file" type="file" accept=".csv,text/csv"></label>
 <h3>Campos del modelo</h3><p>Tipo EQUITY, BOND, GOLD o CASH. Para exposición usa la beta, la duración en años, 1 para oro y 0 para efectivo. Indica el valor en EUR y la divisa de riesgo en EUR o USD.</p>
 <p class="sub">Los datos se procesan en memoria en tu equipo. Al recargar se vuelve al ejemplo. Exporta el CSV para conservar tus cambios.</p>
 <button class="primary" id="readCsv">Importar y calcular</button>`);
 $('#readCsv').onclick=async()=>{
  const file=$('#file').files[0];
  if(!file||file.size>32768)return alertBox('#formError','Selecciona un CSV de hasta 32 kB.');
  try{const positions=await request('import',await file.text());await load(positions,false);}
  catch(e){alertBox('#formError',e.message);}
 };
};
function download(name,rows){
 const blob=new Blob(['\uFEFF'+rows.map(row=>row.join(',')).join('\r\n')+'\r\n'],{type:'text/csv;charset=utf-8'});
 const a=document.createElement('a');
 a.href=URL.createObjectURL(blob);a.download='riesgoaf-'+name+'.csv';a.click();
 setTimeout(()=>URL.revokeObjectURL(a.href),1000);
}
$('#export').onclick=()=>{
 if(!portfolio)return;
 modal('Exportar',`<p>Guarda la cartera para otra sesión o descarga los resultados del análisis actual.</p>
 <button id="report" class="linkrow">Informe imprimible / PDF ${icon('download')}</button>
 <button id="data" class="linkrow">Posiciones · CSV reutilizable ${icon('download')}</button>
 <button id="risk" class="linkrow">Resultados de riesgo · CSV ${icon('download')}</button>`);
 if(live.phase!=='done'){
  $('#risk').disabled=$('#report').disabled=true;
  const reviewing=live.phase==='review';
  const action=reviewing?'Ver resultado final':live.id?'Completar simulación':'Reiniciar simulación';
  $('#content').insertAdjacentHTML('beforeend','<p class="sub">El informe y los resultados se exportan con la muestra completa de 50.000 escenarios.</p><button id="exportFinish" class="primary">'+action+'</button>');
  $('#exportFinish').onclick=()=>{if(reviewing){review(live.history.length);return;}dialog.close();if(live.id)complete();else load(portfolio.positions);};
 }
 $('#report').onclick=()=>{dialog.close();window.print();};
 $('#data').onclick=()=>download('cartera',[['codigo','nombre','tipo','divisa','valor_eur','exposicion','vol_propia_pct'],...portfolio.positions.map(p=>[p.code,p.name,p.kind,p.currency,p.value.toFixed(2),p.exposure,p.residual])]);
 $('#risk').onclick=()=>download('riesgo',[
  ['codigo','valor_eur','peso_pct','vol_anual_pct','aporte_es_eur','impacto_activo_eur','impacto_divisa_eur','escenario_eur','var_cartera_eur','es_cartera_eur','confianza_pct','dias','bolsa_pct','tipos_pb','usd_pct','oro_pct','semilla','simulaciones'],
  ...analysis.rows.map((r,i)=>[r.code,portfolio.positions[i].value.toFixed(2),(100*r.weight).toFixed(4),(100*r.volatility).toFixed(4),r.tailLoss.toFixed(2),
    stress.rows[i].localPnl.toFixed(2),stress.rows[i].currencyPnl.toFixed(2),stress.rows[i].pnl.toFixed(2),analysis.var.toFixed(2),analysis.es.toFixed(2),portfolio.confidence,portfolio.days,...Object.values(shock()),analysis.seed,analysis.simulations])
 ]);
};
