const prefix='/proyecto/riesgoaf';

export default {
  async fetch(request,env){
    const url=new URL(request.url);
    if(url.pathname===prefix){
      url.pathname+='/';
      return Response.redirect(url,308);
    }
    if(url.pathname.startsWith(prefix+'/')){
      url.pathname=url.pathname.slice(prefix.length);
    }else if(url.hostname==='www.pedrogomez.dev'||url.hostname==='pedrogomez.dev'){
      return fetch(request);
    }
    if(!['GET','HEAD'].includes(request.method))return new Response(null,{status:405,headers:{Allow:'GET, HEAD'}});
    const asset=await env.ASSETS.fetch(new Request(url,request));
    const response=new Response(asset.body,asset);
    response.headers.set('Content-Security-Policy',"default-src 'self'; worker-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'");
    response.headers.set('X-Content-Type-Options','nosniff');
    response.headers.set('Referrer-Policy','no-referrer');
    response.headers.set('Permissions-Policy','camera=(), microphone=(), geolocation=()');
    response.headers.set('Cache-Control','public, max-age=0, must-revalidate');
    return response;
  }
};
