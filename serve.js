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
 */
const http = require('http');
const https = require('https');
const fs = require('fs');
const path = require('path');
const { URL } = require('url');

const args = process.argv.slice(2);
const proxyIndex = args.indexOf('--proxy');
const proxyTarget = proxyIndex === -1 ? null : args[proxyIndex + 1];
const port = Number(args.find((value) => /^\d+$/.test(value))) || 8080;
const root = __dirname;

/** Paths that belong to the backend rather than to this folder. */
const API_PREFIXES = ['/identityverify', '/api'];

function forward(request, response) {
  const upstream = new URL(request.url, proxyTarget);
  const client = upstream.protocol === 'https:' ? https : http;
  const headers = { ...request.headers, host: upstream.host };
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
    response.end('Proxy to ' + proxyTarget + ' failed: ' + error.message);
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
    if (proxyTarget) console.log('API calls under ' + API_PREFIXES.join(', ') + ' → ' + proxyTarget);
  });
