/**
 * Forwards /identityverify/* to the verification backend, and /ekyc-pad/* to the liveness server.
 *
 * vercel.json rewrites /identityverify/:path* to /api/proxy?path=:path*, so the path arrives as a
 * query parameter. A `[...path].mjs` catch-all would read better and did not deploy at all, so
 * this stays a plain file. /ekyc-pad/:path* arrives the same way with `pad=1` alongside it.
 *
 * .mjs on purpose: a .js function would be read as CommonJS unless the deployment carries a
 * package.json with "type": "module", and this folder deliberately has none.
 *
 * The backend answers a browser preflight with 403 and no Access-Control-Allow-Origin, so a page
 * cannot call it directly. ekyc-pad is stricter still: it only answers an origin registered with
 * it, which a fresh deployment URL is not. This function runs on the server side of the
 * deployment, where neither applies, and the browser only ever talks to its own origin.
 *
 * Only the two signalling calls (/config and /offer) go through here. The liveness video is a
 * peer-to-peer WebRTC connection between the browser and ekyc-pad and never touches this function.
 *
 * Set EKYC_API_TARGET and EKYC_PAD_TARGET in the Vercel project to point at other environments.
 */
const UPSTREAM = process.env.EKYC_API_TARGET || 'https://testidentity.digitalsignature.com.bd:7000';
const PAD_UPSTREAM = process.env.EKYC_PAD_TARGET || 'https://livenessuat.ecipher.co:8443';

export default async function handler(request, response) {
  // `path` is the rewritten route; everything else the caller sent stays a query parameter.
  const incoming = new URL(request.url, 'http://localhost');
  const segments = incoming.searchParams.getAll('path').join('/').replace(/^\//, '');
  const toPad = incoming.searchParams.get('pad') === '1';
  incoming.searchParams.delete('path');
  incoming.searchParams.delete('pad');
  const rest = incoming.searchParams.toString();
  // ekyc-pad serves /config and /offer at its root, so it takes no path prefix of its own.
  const base = toPad ? PAD_UPSTREAM.replace(/\/$/, '') + '/' : UPSTREAM.replace(/\/$/, '') + '/identityverify/';
  const target = base + segments + (rest ? '?' + rest : '');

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
