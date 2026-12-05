// Immutable app delivery and explicitly requested, authenticated temporary storage.
import {workspace} from '../server/workspace.js';
const securityHeaders = {
  'X-Content-Type-Options': 'nosniff',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Embedder-Policy': 'require-corp',
  'Cross-Origin-Resource-Policy': 'same-origin',
  'Referrer-Policy': 'no-referrer',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
  'Content-Security-Policy': "default-src 'self'; script-src 'self' 'wasm-unsafe-eval' 'unsafe-inline' 'unsafe-eval'; worker-src 'self' blob:; style-src 'self' 'unsafe-inline'; font-src 'self' data: blob:; img-src 'self' data: blob:; connect-src 'self' blob:; frame-src 'self' blob:; object-src 'none'; base-uri 'self'; form-action 'self'"
};

function response(body, status = 200, headers = {}) {
  return new Response(body, {status, encodeBody:'manual', headers: {...securityHeaders, 'Cache-Control':'private, no-store', ...headers}});
}

async function authorized(request, env) {
  const provided = request.headers.get('X-Release-Token') || '';
  const secrets = [
    [env.STUDIO_UPLOAD_TOKEN, env.STUDIO_UPLOAD_UNTIL],
    [env.RELEASE_UPLOAD_TOKEN, env.RELEASE_UPLOAD_EXPIRES]
  ].filter(([value, until]) => value && Number(until) > Date.now());
  if (!provided || !secrets.length) return false;
  const hash = value => crypto.subtle.digest('SHA-256', new TextEncoder().encode(value)).then(x => new Uint8Array(x));
  const actual = await hash(provided);
  for (const [value] of secrets) {
    const expected = await hash(value);
    let mismatch = 0;
    for (let i=0; i<actual.length; i++) mismatch |= actual[i] ^ expected[i];
    if (!mismatch) return true;
  }
  return false;
}

function selection(range, size) {
  if (!range) return {first:0, last:size - 1};
  const match = /^bytes=([0-9]*)-([0-9]*)$/i.exec(range);
  if (!match || (!match[1] && !match[2]) || !size) return null;
  let first, last;
  if (match[1]) {
    first = Number(match[1]);
    last = match[2] ? Math.min(Number(match[2]),size - 1) : size - 1;
  } else {
    first = Math.max(0,size-Number(match[2]));
    last = size - 1;
  }
  return Number.isSafeInteger(first) && Number.isSafeInteger(last) && first <= last && first < size ? {first,last} : null;
}

function assetHeaders(path, asset) {
  const headers = {
    'Content-Type':asset.type, 'Content-Length':String(asset.size),
    'ETag':'"'+asset.sha256+'"', 'X-Resource-SHA256':asset.sha256,
    'Cache-Control':asset.downloadName || path.startsWith('/downloads/') ? 'private, max-age=31536000, immutable' : 'private, max-age=0, must-revalidate'
  };
  if(asset.encoding) headers['Content-Encoding']=asset.encoding;
  if(asset.downloadName) {
    headers['Accept-Ranges']='bytes';
    headers['Content-Disposition']='attachment; filename="'+asset.downloadName+'"';
  }
  if(path.startsWith('/studio/') || path==='/index.html') {
    let policy = securityHeaders['Content-Security-Policy'].replace("frame-src", "media-src 'self' data: blob:; frame-src");
    if(path.startsWith('/studio/create/')) {
      policy = policy.replace("connect-src 'self' blob:", "connect-src 'self' blob: data: https://queue.fal.run https://fal.run https://*.fal.run https://fal.media https://*.fal.media https://*.fal.ai https://storage.googleapis.com https://fal-cdn.batuhan-941.workers.dev");
      policy = policy.replace("img-src 'self' data: blob:", "img-src 'self' data: blob: https://fal.media https://*.fal.media");
    }
    headers['Content-Security-Policy']=policy;
  }
  return headers;
}

function objectIsValid(object, part) {
  return object && object.size===part.size && object.customMetadata?.sha256===part.sha256;
}

async function serveAsset(request, env, path, asset, inline) {
  const headers = assetHeaders(path, asset);
  if(request.headers.get('If-None-Match')===headers.ETag) {
    delete headers['Content-Length'];
    return response(null,304,headers);
  }
  let range = asset.downloadName && request.headers.get('Range');
  if(request.headers.has('If-Range') && request.headers.get('If-Range')!==headers.ETag) range=null;
  const selected = selection(range,asset.size);
  if(!selected) return response(null,416,{'Content-Range':'bytes */'+asset.size, 'Accept-Ranges':'bytes'});
  const {first,last}=selected;
  if(range) {
    headers['Content-Length']=String(last-first+1);
    headers['Content-Range']='bytes '+first+'-'+last+'/'+asset.size;
  }
  const status=range ? 206 : 200;
  if(Object.hasOwn(inline, asset.sha256)) {
    const bytes=request.method==='HEAD' ? null : Uint8Array.from(atob(inline[asset.sha256]), c=>c.charCodeAt(0)).subarray(first,last+1);
    return response(bytes,status,headers);
  }
  const segments=[];
  let start=0;
  for(const part of asset.parts || [asset]) {
    const end=start+part.size-1;
    if(end>=first && start<=last) segments.push({part,offset:Math.max(0,first-start),length:Math.min(end,last)-Math.max(start,first)+1});
    start=end+1;
  }
  const unavailable=()=>response('Release asset is not yet available. Please retry shortly.',503,{'Retry-After':'15'});
  if(request.method==='HEAD') {
    for(const {part} of segments) if(!objectIsValid(await env.BUCKET.head('assets/'+part.sha256),part)) return unavailable();
    return response(null,status,headers);
  }
  async function openSegment(segment) {
    const {part,offset,length}=segment;
    const options=length===part.size ? undefined : {range:{offset,length}};
    const object=await env.BUCKET.get('assets/'+part.sha256,options);
    if(!objectIsValid(object,part)) {
      if(object?.body) await object.body.cancel();
      return null;
    }
    return object.body;
  }
  if(!segments.length) return response(new Uint8Array(),status,headers);
  const initial=await openSegment(segments[0]);
  if(!initial) return unavailable();
  if(segments.length===1) return response(initial,status,headers);
  let index=0, reader=initial.getReader();
  const stream=new ReadableStream({
    async pull(controller) {
      try {
        while(index<segments.length) {
          if(!reader) {
            const body=await openSegment(segments[index]);
            if(!body) throw Error('Missing release segment');
            reader=body.getReader();
          }
          const chunk=await reader.read();
          if(!chunk.done) {controller.enqueue(chunk.value);return;}
          reader.releaseLock(); reader=null; index++;
        }
        controller.close();
      } catch(error) {controller.error(error);}
    },
    async cancel(){if(reader) await reader.cancel();}
  });
  return response(stream,status,headers);
}

export function createHandler(assets,previousAssets={},inline={},priorCatalog=null) {
  const byHash=new Map([...Object.values(previousAssets),...Object.values(assets)].flatMap(a=>(a.parts||[a]).map(p=>[p.sha256,p])));
  return async function handle(request, env) {
    const url=new URL(request.url);
    if(url.pathname==='/api/workspace'||url.pathname.startsWith('/api/workspace/'))return workspace(request,env);
    if (url.pathname.startsWith('/api/releases/upload/')) {
      if (!await authorized(request,env)) return response('Forbidden',403);
      if (request.method!=='PUT') return response('Method not allowed',405,{'Allow':'PUT'});
      const hash=url.pathname.slice('/api/releases/upload/'.length), asset=byHash.get(hash);
      if (!asset || Number(request.headers.get('Content-Length'))!==asset.size || !request.body) return response('Unrecognized release asset',400);
      const previous=await env.BUCKET.head('assets/'+hash);
      if (previous?.size===asset.size && previous.customMetadata?.sha256===hash) return response(JSON.stringify({sha256:hash,size:previous.size,existing:true}));
      try {
        const stored=await env.BUCKET.put('assets/'+hash,request.body,{sha256:hash,customMetadata:{sha256:hash},httpMetadata:{contentType:asset.type}});
        return response(JSON.stringify({sha256:hash,size:stored.size}),201,{'Content-Type':'application/json'});
      } catch {
        return response('Asset upload or integrity check failed',422);
      }
    }
    if (!['GET','HEAD'].includes(request.method)) return response('Method not allowed',405,{'Allow':'GET, HEAD'});
    let path;
    try {path=decodeURIComponent(url.pathname)} catch {return response('Bad request',400)}
    const staged=(env.STUDIO_RELEASE_STAGE_ONLY ?? env.RELEASE_STAGE_ONLY)==='1';
    if(!staged && (path==='/' || path==='/index.html') && ['writer','calc','impress'].includes(url.searchParams.get('app'))) {
      const id=url.searchParams.get('app');
      url.pathname='/'+id+'.html'; url.searchParams.delete('app');
      return response(null,302,{'Location':url.pathname+url.search});
    }
    if(path.endsWith('/')) path+='index.html';
    const published=staged ? previousAssets : assets;
    if(!Object.hasOwn(published,path)) return response('Not found',404);
    const asset=path==='/studio/downloads.json' && env.STUDIO_CATALOG_STAGING==='1' && priorCatalog ? priorCatalog : published[path];
    return serveAsset(request,env,path,asset,inline);
  };
}
