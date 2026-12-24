// Proxy con caché de la API del killboard de Albion para Vercel (en desarrollo lo hace Vite).
// vercel.json manda aquí /albion-api/<servidor>/<ruta>. La respuesta se guarda unos segundos en la red de
// Vercel: si varios usuarios piden lo mismo, normalmente se consulta a Albion una sola vez.

const HOSTS = {
  americas: 'gameinfo.albiononline.com',
  europe: 'gameinfo-ams.albiononline.com',
  asia: 'gameinfo-sgp.albiononline.com',
};
// Solo lo que usa la app: [ruta, segundos en caché].
const ROUTES = [
  [/^events$/, 20],
  [/^players\/[\w-]{5,64}\/(?:kills|deaths)$/, 30],
  [/^players\/[\w-]{5,64}$/, 120],
  [/^search$/, 120],
];
const PARAMS = ['limit', 'offset', 'guildId', 'q'];

const fail = (status, message) =>
  Response.json({ error: message }, { status, headers: { 'Cache-Control': 'no-store' } });

export async function GET(request) {
  const url = new URL(request.url);
  // Según cómo llegue el rewrite, la ruta viene en la dirección original o en ?path=
  const path = url.pathname.startsWith('/albion-api/')
    ? url.pathname.slice('/albion-api/'.length)
    : (url.searchParams.get('path') ?? '');
  const [server, ...rest] = path.split('/').filter(Boolean);
  const route = rest.join('/');
  const ttl = ROUTES.find(([re]) => re.test(route))?.[1];
  if (!Object.hasOwn(HOSTS, server ?? '') || !ttl) return fail(404, 'Ruta no permitida');

  const query = new URLSearchParams();
  for (const k of PARAMS) if (url.searchParams.has(k)) query.set(k, url.searchParams.get(k).slice(0, 100));

  let res;
  try {
    res = await fetch(`https://${HOSTS[server]}/api/gameinfo/${route}${query.size ? `?${query}` : ''}`, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(20_000),
    });
  } catch {
    return fail(504, 'La API de Albion no respondió');
  }
  // Los errores (429, 5xx, 404) pasan tal cual y sin caché: la app ya sabe esperar y reintentar.
  if (!res.ok) return fail(res.status, `La API de Albion respondió ${res.status}`);

  return new Response(res.body, {
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'public, max-age=0, must-revalidate',
      'Vercel-CDN-Cache-Control': `max-age=${ttl}, stale-while-revalidate=${ttl}`,
    },
  });
}
