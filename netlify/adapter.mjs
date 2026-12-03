export function adapt(handler) {
  return async function(request) {
    const url = new URL(request.url);
    const query = Object.create(null);
    for(const [key,value] of url.searchParams) query[key] = value;
    let body;
    if(!['GET','HEAD'].includes(request.method)) {
      const raw = await request.text();
      if(raw) {
        if((request.headers.get('content-type') || '').includes('application/json')) {
          try { body = JSON.parse(raw); } catch { return new Response('Invalid JSON',{status:400}); }
        } else { body = raw; }
      }
    }
    const req = {method:request.method,headers:Object.fromEntries(request.headers),query,body,url:url.pathname+url.search};
    const headers = new Headers({'X-Content-Type-Options':'nosniff','Referrer-Policy':'strict-origin-when-cross-origin'});
    let status = 200, payload = null, finished = false;
    const res = {
      setHeader(name,value){headers.set(name,String(value));return this;},
      status(code){status=code;return this;},
      json(value){headers.set('Content-Type','application/json; charset=utf-8');payload=JSON.stringify(value);finished=true;return this;},
      send(value){payload=value;finished=true;return this;},
      end(value){payload=value??null;finished=true;return this;}
    };
    try {
      await handler(req,res);
      if(!finished) return new Response(null,{status:500});
      return new Response(request.method==='HEAD'||[204,205,304].includes(status)?null:payload,{status,headers});
    } catch { return new Response(null,{status:500}); }
  };
}
