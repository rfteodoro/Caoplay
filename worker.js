// Worker do CaoPlay: serve os arquivos estáticos e faz o proxy dos streams
// http:// que o navegador bloquearia por conteúdo misto em páginas HTTPS.

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === '/proxy') return proxy(request, url);

    return env.ASSETS.fetch(request);
  },
};

async function proxy(request) {
  const target = new URL(request.url).searchParams.get('url');
  if (!target || !/^https?:\/\//i.test(target)) {
    return new Response('url invalida', { status: 400 });
  }

  const headers = new Headers();
  for (const name of ['range', 'accept', 'user-agent', 'referer']) {
    const value = request.headers.get(name);
    if (value) headers.set(name, value);
  }

  let upstream;
  try {
    upstream = await fetch(target, { headers, redirect: 'follow' });
  } catch {
    return new Response('falha ao buscar a origem', { status: 502 });
  }

  const out = new Headers();
  for (const name of ['content-type', 'content-length', 'content-range', 'accept-ranges', 'cache-control', 'last-modified', 'etag']) {
    const value = upstream.headers.get(name);
    if (value) out.set(name, value);
  }
  out.set('access-control-allow-origin', '*');
  out.set('access-control-allow-headers', 'range');

  return new Response(upstream.body, { status: upstream.status, headers: out });
}
