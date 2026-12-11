'use strict';
// A single worker owns the Java engine for this tab. The portfolio never leaves it over HTTP.
const engineWorker=new Worker('simulation.js');
const waiting=new Map();
let sequence=0,broken=false;
engineWorker.onmessage=({data:{key,result}})=>{
 const entry=waiting.get(key);
 if(!entry)return;
 waiting.delete(key);
 if(result.error)entry.reject(Error(result.error));else entry.resolve(result);
};
engineWorker.onerror=()=>{
 broken=true;
 for(const {reject} of waiting.values())reject(Error('No se pudo cargar el motor de riesgo. Recarga la página.'));
 waiting.clear();
};
function request(path,data){
 if(broken)return Promise.reject(Error('Recarga la página para reiniciar el motor de riesgo.'));
 if(path.startsWith('runs/')){
  const [id,query]=path.slice(5).split('?');
  const params=new URLSearchParams(query);
  data={id:+id,offset:+params.get('offset'),finish:params.get('finish')==='true'};
  path='next';
 }else if(path==='import')data={csv:data};
 const key=++sequence;
 return new Promise((resolve,reject)=>{
  waiting.set(key,{resolve,reject});
  engineWorker.postMessage({key,path,data});
 });
}
const cancelRun=id=>request('cancel',{id}).catch(()=>{});
