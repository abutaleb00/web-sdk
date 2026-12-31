# eKYC Web SDK — demo and delivery package

Everything needed to run the SDK, with no build step and no npm install. Node.js is the only
requirement, and only to serve the files.

## Run it

**Windows** — double-click `start-demo.bat`. The browser opens at the demo.

**macOS / Linux** — `./start-demo.sh`

**Any platform, manually**

```bash
node serve.js            # then open http://localhost:8080/   (sandbox: /demo.html)
node serve.js 3001       # a different port

# For a live API test: the backend sends no CORS headers for browser origins, so forward
# through this server and tick "route API calls through this origin" in the demo.
node serve.js --proxy https://testidentity.digitalsignature.com.bd:7000
```

## The auth token

The pages ask this server for their token rather than carrying a credential, the same way they ask
the deployment's `/api/token`. Put the partner credentials in a `.env` beside `serve.js`:

```
EKYC_CLIENT_ID=your-partner-client-id
EKYC_CLIENT_SECRET=your-partner-client-secret
```

Restart, and `curl http://localhost:8080/api/token` answers `{"apiKey":"…","expiry":…}`. Keep that
file out of version control: a secret in a page, or in a repository, is a secret anyone can read.
Without it the scan step still works — it runs on the device — but verification needs a token.

Opening `demo.html` straight from disk will **not** work — the SDK fetches its configuration,
model and wasm over HTTP, which `file://` blocks. Any static server does: the included
`serve.js`, `npx serve`, `python -m http.server`, nginx, S3.

## What to try

On the sample page (`/`): press **Verify my identity**, scan or upload your NID, check the details,
and the result comes back on the page.

In the sandbox (`/demo.html`), for a closer look:

1. **scanNid()** then the "old card" button loads a sample NID, and **Read Card** reads it on the
   device — nothing is uploaded.
2. **startVerification()** runs the whole flow.
3. Change a colour, toggle a step, or edit the JSON and press **Apply** — it applies at once.
4. The browser console carries the OCR report: every line read, its score, and which line each
   field came from.

## What is in here

| Path | What |
|---|---|
| `demo.html` | the sandbox: the SDK beside a live editor for colours, endpoints and the raw JSON |
| `ekyc-sdk.js` | the SDK itself — React and every screen inside, publishes the global `EkycSdk` |
| `sdk-config.json` | the configuration the SDK reads at start-up; edit it and reload |
| `nid-ocr/` | the on-device NID OCR model and its charset |
| `ort/` | onnxruntime-web wasm (serve gzipped in production) |
| `docs/` | the integration guide, as a printable page |
| `quickstart.html` | a complete working integration, written to be read and copied |
| `.env.example` | copy to `.env` and add your partner credentials, for the local token route |
| `SDK_INTEGRATION.md` | the full integration guide |

## Use it in your own page

```html
<div id="ekyc"></div>
<script src="/ekyc-sdk.js"></script>
<script>
  const ekycSdk = EkycSdk.init({
    container: "#ekyc",
    baseUrl: "https://your-backend.example.com",
    apiKey: "<token your backend fetched>",   // optional for scanNid()
    configUrl: "/sdk-config.json"
  });

  ekycSdk.startVerification({
    nid, dob, name, trx_id,
    onVerificationSuccess: (result) => console.log(result),
    onVerificationFailed: (error) => console.warn(error),
    onError: (error) => console.error(error)
  });
</script>
```

Copy `nid-ocr/`, `ort/` and `sdk-config.json` to your web root alongside `ekyc-sdk.js`, or point
`flows.ocr.model.*` at wherever you host them. The liveness step hosts nothing: set
`flows.liveness.pad_base_url` to your ekyc-pad, and register this page's address with it.

Requirements: `.wasm` served as `application/wasm`; CSP allowing
`script-src 'self' 'wasm-unsafe-eval'`; HTTPS (or localhost) for the camera. No COOP/COEP headers
are needed.

Built from the project on 2026-12-31.
