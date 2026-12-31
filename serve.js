/**
 * Serves this folder on http://localhost:8080 — no dependencies.
 *
 *   node serve.js                                   then open http://localhost:8080/demo.html
 *   node serve.js 3001                              pick another port
 *   node serve.js --proxy https://api.example.com   forward API calls to a backend
 *
 * A plain file:// open will not work: the SDK fetches its config, model and wasm over HTTP.
 *
 * The proxy exists because a verification backend usually does not send CORS headers for browser
 * origins. Forwarding through this server removes the cross-origin hop while you are testing; in
 * production the backend must allow your real origin instead. Tick "route API calls through this
 * origin" in the demo, or set baseUrl to this server with the backend's path.
 *
 * This server also answers /api/token, exactly as the deployment's serverless function does, so
 * the pages behave the same here as they do on Vercel. Put the partner credentials in a .env
 * beside this file — never in a page, which the browser hands to anyone who asks:
 *
 *   EKYC_CLIENT_ID=…
 *   EKYC_CLIENT_SECRET=…
 */
const http = require('http');
const https = require('https');
const fs = require('fs');
const path = require('path');
const { URL } = require('url');

const args = process.argv.slice(2);
const proxyIndex = args.indexOf('--proxy');
// Forwarded by default. Neither service accepts a browser on http://localhost — the gateway
// answers a preflight with 403 and no CORS headers, and the liveness server only answers origins
// registered with it — so a folder served without forwarding cannot complete a verification at
// all. `--proxy <url>` overrides the gateway; `--no-proxy` turns forwarding off entirely.
const proxyTarget = args.includes('--no-proxy')
  ? null
  : proxyIndex === -1
    ? process.env.EKYC_API_TARGET || 'https://testidentity.digitalsignature.com.bd:7000'
    : args[proxyIndex + 1];
const padIndex = args.indexOf('--pad');
const padTarget = args.includes('--no-proxy')
  ? null
  : padIndex === -1
    ? process.env.EKYC_PAD_TARGET || 'https://livenessuat.ecipher.co:8443'
    : args[padIndex + 1];
const port = Number(args.find((value) => /^\d+$/.test(value))) || 8080;
const root = __dirname;

/** Paths that belong to the gateway rather than to this folder. */
const API_PREFIXES = ['/identityverify', '/api'];

/**
 * The liveness signalling prefix. Stripped before forwarding, because the liveness server serves
 * /config and /offer at its root. Only those two calls pass through here — the video itself is a
 * peer-to-peer WebRTC connection that never touches this process.
 */
const PAD_PREFIX = '/ekyc-pad';

// ── /api/token ─────────────────────────────────────────────────────────────────────────────────

/** A .env beside this file: KEY=value a line, # comments and surrounding quotes allowed. */
function readEnvFile() {
  const values = {};
  const file = path.join(root, '.env');
  if (!fs.existsSync(file)) return values;
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    if (/^\s*(#|$)/.test(line)) continue;
    const match = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/.exec(line);
    if (match) values[match[1]] = match[2].trim().replace(/^["']|["']$/g, '');
  }
  return values;
}

// A real environment variable wins over the file, so a one-off run can override it.
const env = { ...readEnvFile(), ...process.env };
const TOKEN_UPSTREAM = env.EKYC_API_TARGET || proxyTarget || 'https://testidentity.digitalsignature.com.bd:7000';
const TOKEN_PATH = env.EKYC_TOKEN_PATH || '/identityverify/api/v9/bpl/partner-tokens/ekyc';

async function issueToken(response) {
  const send = (status, body) => {
    response.writeHead(status, {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store'
    });
    response.end(JSON.stringify(body));
  };

  if (!env.EKYC_CLIENT_ID || !env.EKYC_CLIENT_SECRET) {
    send(503, {
      error: 'No credentials configured',
      detail:
        'Put EKYC_CLIENT_ID and EKYC_CLIENT_SECRET in a .env file beside serve.js, or in the ' +
        'environment, then restart.'
    });
    return;
  }

  const target = TOKEN_UPSTREAM.replace(/\/$/, '') + TOKEN_PATH;

  try {
    const upstream = await fetch(target, {
      method: 'GET',
      headers: {
        'client-id': env.EKYC_CLIENT_ID,
        'client-secret': env.EKYC_CLIENT_SECRET,
        accept: 'application/json'
      }
    });

    const payload = await upstream.json().catch(() => ({}));
    const data = payload.data || payload;
    const token = data.token || data.apiKey || data.accessToken || data.access_token;

    if (!upstream.ok || !token) {
      console.error('token request failed', upstream.status, payload);
      send(upstream.ok ? 502 : upstream.status, {
        error: 'The backend issued no token',
        detail: payload.message || payload.error || 'upstream returned ' + upstream.status
      });
      return;
    }

    console.log('🔑 /api/token → ' + String(token).slice(0, 12) + '…');
    // Only the token and its expiry travel back. The credentials stay on this side.
    send(200, { apiKey: token, expiry: data.expiry ?? data.expiresIn ?? null });
  } catch (error) {
    console.error('token request failed:', target, error.message);
    send(502, { error: 'Token request failed', detail: error.message });
  }
}

function forward(request, response, target = proxyTarget, stripPrefix = '') {
  const incoming = stripPrefix ? request.url.slice(stripPrefix.length) || '/' : request.url;
  const upstream = new URL(incoming, target);
  const client = upstream.protocol === 'https:' ? https : http;
  // origin and referer go no further: the backend answers 403 to anything carrying a browser
  // Origin, which is what this forwarding is here to avoid in the first place.
  const headers = { ...request.headers, host: upstream.host };
  delete headers.origin;
  delete headers.referer;
  const proxied = client.request(
    { protocol: upstream.protocol, hostname: upstream.hostname, port: upstream.port,
      path: upstream.pathname + upstream.search, method: request.method, headers,
      rejectUnauthorized: false },
    (upstreamResponse) => {
      response.writeHead(upstreamResponse.statusCode, upstreamResponse.headers);
      upstreamResponse.pipe(response);
    }
  );
  proxied.on('error', (error) => {
    console.error('proxy error:', error.message);
    response.writeHead(502, { 'Content-Type': 'text/plain' });
    response.end('Proxy to ' + target + ' failed: ' + error.message);
  });
  request.pipe(proxied);
}
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.wasm': 'application/wasm',
  '.onnx': 'application/octet-stream',
  '.bin': 'application/octet-stream',
  '.jpg': 'image/jpeg',
  '.png': 'image/png',
  '.md': 'text/markdown; charset=utf-8'
};

http
  .createServer((request, response) => {
    const url = decodeURIComponent(request.url.split('?')[0]);

    // Before the proxy check: this route is answered here, not forwarded.
    if (url === '/api/token') {
      issueToken(response);
      return;
    }

    if (padTarget && url.startsWith(PAD_PREFIX)) {
      forward(request, response, padTarget, PAD_PREFIX);
      return;
    }

    if (proxyTarget && API_PREFIXES.some((prefix) => url.startsWith(prefix))) {
      forward(request, response);
      return;
    }

    const file = path.join(root, url === '/' ? 'index.html' : url);
    if (!file.startsWith(root)) {
      response.writeHead(403).end('Forbidden');
      return;
    }
    fs.readFile(file, (error, data) => {
      if (error) {
        response.writeHead(404, { 'Content-Type': 'text/plain' }).end('Not found: ' + url);
        return;
      }
      response.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream' });
      response.end(data);
    });
  })
  .listen(port, () => {
    console.log('eKYC demo running: http://localhost:' + port + '/');
    console.log('developer sandbox:   http://localhost:' + port + '/demo.html');
    console.log(
      '/api/token:          ' +
        (env.EKYC_CLIENT_ID && env.EKYC_CLIENT_SECRET
          ? 'credentials loaded → ' + TOKEN_UPSTREAM + TOKEN_PATH
          : 'no credentials — add EKYC_CLIENT_ID and EKYC_CLIENT_SECRET to .env beside serve.js')
    );
    if (proxyTarget) console.log('API calls under ' + API_PREFIXES.join(', ') + ' → ' + proxyTarget);
    if (padTarget) console.log('liveness signalling ' + PAD_PREFIX + ' → ' + padTarget);
    if (!proxyTarget && !padTarget) console.log('forwarding is off (--no-proxy): API calls will fail from a browser');
  });
