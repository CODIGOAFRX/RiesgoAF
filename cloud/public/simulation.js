'use strict';
importScripts('engine.js');
main();
self.onmessage=({data:{key,path,data}})=>{
 try{
  self.postMessage({key,result:self.calculate(path,data)});
 }catch(error){
  console.error(error);
  self.postMessage({key,result:{error:'No se pudo completar el cálculo. Revisa los datos de la cartera.'}});
 }
};
