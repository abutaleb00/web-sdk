/**
 * Forwards /identityverify/* to the verification backend.
 *
 * vercel.json rewrites /identityverify/:path* to /api/proxy?path=:path*, so the path arrives as a
 * query parameter. A `[...path].mjs` catch-all would read better and did not deploy at all, so
 * this stays a plain file.
 *
 * .mjs on purpose: a .js function would be read as CommonJS unless the deployment carries a
 * package.json with "type": "module", and this folder deliberately has none.
 *
 * The backend answers a browser preflight with 403 and no Access-Control-Allow-Origin, so a page
 * cannot call it directly. This function runs on the server side of the deployment, where CORS
 * does not apply, and the browser only ever talks to its own origin.
 *
 * Set EKYC_API_TARGET in the Vercel project to point at another environment.
 */
const UPSTREAM = process.env.EKYC_API_TARGET || 'https://testidentity.digitalsignature.com.bd:7000';

export default async function handler(request, response) {
  // `path` is the rewritten route; everything else the caller sent stays a query parameter.
  const incoming = new URL(request.url, 'http://localhost');
  const segments = incoming.searchParams.getAll('path').join('/').replace(/^\//, '');
  incoming.searchParams.delete('path');
  const rest = incoming.searchParams.toString();
  const target =
    UPSTREAM.replace(/\/$/, '') + '/identityverify/' + segments + (rest ? '?' + rest : '');

  // Only forward what the backend needs; host and encoding belong to this hop.
  //
  // origin and referer are dropped on purpose. The backend answers 403 to anything carrying a
  // browser Origin, which is the very reason this function exists — forwarding it would hand the
  // problem straight back to the backend. Server-to-server, neither header means anything.
  const DROP = ['host', 'connection', 'content-length', 'accept-encoding', 'origin', 'referer'];
  const headers = {};
  for (const [name, value] of Object.entries(request.headers)) {
    if (DROP.includes(name.toLowerCase())) continue;
    headers[name] = value;
  }

  try {
    const upstream = await fetch(target, {
      method: request.method,
      headers,
      body: ['GET', 'HEAD'].includes(request.method)
        ? undefined
        : typeof request.body === 'string'
          ? request.body
          : JSON.stringify(request.body ?? {}),
      redirect: 'manual'
    });

    const body = await upstream.arrayBuffer();
    response.status(upstream.status);
    const type = upstream.headers.get('content-type');
    if (type) response.setHeader('Content-Type', type);
    response.setHeader('Cache-Control', 'no-store');
    response.send(Buffer.from(body));
  } catch (error) {
    console.error('proxy failed:', target, error.message);
    response.status(502).json({ error: 'Upstream request failed', detail: error.message, target });
  }
}
