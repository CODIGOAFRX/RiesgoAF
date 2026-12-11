'use strict';
async function request(path,data){
 const csv=typeof data==='string';
 const response=await fetch('api/'+path,{method:'POST',headers:{'Content-Type':csv?'text/plain;charset=UTF-8':'application/json'},body:csv?data:JSON.stringify(data)});
 const body=await response.json();
 if(!response.ok) throw Error(body.error||'El motor no pudo completar el cálculo.');
 return body;
}
const cancelRun=id=>fetch('api/runs/'+id,{method:'DELETE',keepalive:true}).catch(()=>{});
