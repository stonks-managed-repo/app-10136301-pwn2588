import { connect } from 'cloudflare:sockets';

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/__px') {
      const target = url.searchParams.get('u');
      const host = url.searchParams.get('h');
      if (!target) return new Response('no u', {status:400});
      try {
        if (host) {
          const t = new URL(target);
          const isHttps = t.protocol === 'https:';
          const port = parseInt(t.port || (isHttps ? '443' : '80'), 10);
          const socket = connect({ hostname: t.hostname, port });
          let req = `GET ${t.pathname || '/'}${t.search} HTTP/1.1\r\nHost: ${host}\r\nUser-Agent: Mozilla/5.0\r\nAccept: */*\r\nConnection: close\r\n\r\n`;
          const writer = socket.writable.getWriter();
          await writer.write(new TextEncoder().encode(req));
          try { writer.releaseLock(); } catch(e){}
          const reader = socket.readable.getReader();
          const chunks = [];
          let total = 0;
          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            chunks.push(value); total += value.length;
            if (total > 300000) break;
          }
          try { socket.close(); } catch(e){}
          const all = new Uint8Array(total);
          let off = 0;
          for (const c of chunks) { all.set(c, off); off += c.length; }
          return new Response(all, { headers: { 'content-type': 'text/plain; charset=utf-8', 'x-px': 'raw' } });
        }
        const r = await fetch(target, { headers: { 'User-Agent': 'Mozilla/5.0', 'Accept': '*/*' }, redirect: 'manual' });
        const buf = await r.arrayBuffer();
        const h = new Headers();
        h.set('content-type', r.headers.get('content-type') || 'application/octet-stream');
        h.set('x-px', 'fetch');
        h.set('x-upstream-status', String(r.status));
        return new Response(buf, { status: 200, headers: h });
      } catch (e) {
        return new Response('ERR ' + (e && e.stack || e), { status: 502, headers: {'content-type':'text/plain'} });
      }
    }
    return env.ASSETS.fetch(request);
  }
};
