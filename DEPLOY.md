# Deploying this demo to Vercel

The folder is a static site plus one serverless function. Nothing to build, no framework to pick.

## 1. Deploy

```bash
npm i -g vercel        # once
cd web-sdk
vercel                 # preview URL
vercel --prod          # production URL
```

When Vercel asks, answer **Other** for the framework and keep the defaults: no build command, and
the current directory as the output.

Or, without the CLI: drag this folder onto <https://vercel.com/new>, or commit it to a Git repo and
import that repo.

## 2. Set the credentials — required

The pages fetch their auth token from this deployment, not from a secret in the page. Give the
deployment the partner credentials once:

**Settings → Environment Variables** (all three environments: Production, Preview, Development)

| Name | Value |
|---|---|
| `EKYC_CLIENT_ID` | your partner client-id |
| `EKYC_CLIENT_SECRET` | your partner client-secret |

Then **redeploy** — environment variables are read at deploy time.

`/api/token` reads them server-side, calls the backend's partner-token endpoint, and returns only
`{ apiKey, expiry }`. The credentials never reach the browser, so a visitor viewing source finds a
short-lived token and nothing else. Check it after deploying:

```bash
curl https://<your-deployment>/api/token
# {"apiKey":"…","expiry":1797289562}
```

A `503 No credentials configured` means the variables are missing or the deployment predates them.

## 3. What is already configured

`vercel.json` does three things:

- **`/identityverify/*` → `/api/identityverify/*`** — the serverless function forwards API calls to
  the backend. It exists because the backend answers a browser preflight with 403 and no
  `Access-Control-Allow-Origin`, so a page cannot call it directly. The function runs server-side,
  where CORS does not apply, and the browser only talks to its own origin.
- **`application/wasm`** on the runtime file, which the SDK needs to start the model.
- **immutable caching** for the model, runtime and weights, and **no-store** for `sdk-config.json`
  so a configuration edit shows up on the next reload.

`sdk-config.json` here has `"baseUrl": "/identityverify/"` — a relative URL, so the SDK calls this
deployment, which forwards. Point it back at an absolute URL if your backend allows your origin.

## 4. Pointing at another environment

In the Vercel project: **Settings → Environment Variables** → `EKYC_API_TARGET` =
`https://your-backend.example.com`, then redeploy. Both functions read it; nothing else changes.
`EKYC_TOKEN_PATH` moves the token endpoint if that backend puts it elsewhere.

## 5. After deploying

- `https://<your-deployment>/` — the branded sample page: one button starts the flow
- `https://<your-deployment>/demo.html` — the sandbox: live editor for colours, steps and the JSON

The camera needs HTTPS, which Vercel gives you, so liveness works on the deployment even though it
would not over plain HTTP.

## 6. Size

About 18 MB, nearly all of it the runtime (`ort/`, 12.4 MB) and the OCR model (`nid-ocr/`, 2.5 MB).
Both are cached immutably after the first visit. Well inside Vercel's limits, but if you want it
smaller, serve those two folders from your own CDN and point `flows.ocr.model.*` at them.
