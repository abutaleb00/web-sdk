# eKYC Web SDK — integration guide

Plain JavaScript. The host page needs no React, no build step and no framework: one `<script>` tag
publishes one global, `EkycSdk`, whose method names match the mobile SDK in the integration-flow
document (`init`, `scanNid`, `startVerification`).

---

## 1. Install

### A. Script tag (any stack)

```html
<div id="ekyc"></div>
<script src="/ekyc-sdk.js"></script>
```

Build that file with `npm run build:sdk` → `dist/ekyc-sdk.js` (≈1.6 MB, React and all screens
inside). It is also copied to `public/ekyc-sdk.js`, which is what the sandbox page loads.

**Try it first**

| Where | Command | What you get |
|---|---|---|
| this repo | `npm start` → <http://localhost:3000/verify.html> | a branded sample page; one button starts the flow |
| this repo | <http://localhost:3000/demo.html> | the sandbox: a live editor for colours, steps, endpoints and the raw JSON |
| a folder you can send | `npm run build:demo` → `ekyc-sdk-delivery/` | double-click `start-demo.bat`, no install |
| hosted | `npm run build:vercel` → `vercel-demo/` | `cd vercel-demo && vercel` — see its DEPLOY.md |
| hosted from a repo | `npm run build:deploy` → `../web-sdk/` | writes into the deploy repo, then commit and push |

### B. npm

```js
import EkycSdk from "ekyc-sdk";           // same object as the global
import { EkycSDK } from "ekyc-sdk";       // React component, if the host already uses React
```

### Files to host next to the page

| Path | What | Configurable in |
|---|---|---|
| `/sdk-config.json` | the whole UI/flow/theme config | `init({ configUrl })` |
| `/nid-ocr/v0097/*` | NID OCR model + charset (2.7 MB) | `flows.ocr.model.modelBase` |
| `/ort/*` | onnxruntime-web wasm (13 MB, serve gzipped) | `flows.ocr.model.wasmPaths` |
| `/models/best_model.onnx` | anti-spoof model | `flows.liveness.anti_spoof.model` |
| `/models/face-mesh-model/*` | face detector weights | `flows.liveness.models.detector_url` |
| `/samples/*` | sample cards for the sandbox page (optional) | — |

Server settings: `.wasm` must be served as `application/wasm`. CSP needs
`script-src 'self' 'wasm-unsafe-eval'; connect-src 'self' <api host>`. No COOP/COEP headers are
needed — the runtime is single-threaded on purpose.

---

## 2. The three calls

```js
// init — Step 4 of the flow document. The auth token comes from your backend (Step 3).
const ekycSdk = EkycSdk.init({
  container: "#ekyc",            // CSS selector, element id, or an element
  apiKey: sdkAuthToken,          // optional for scanNid()
  configUrl: "/sdk-config.json", // optional, this is the default

  // Shortcuts — each one folds into the same config the JSON file provides, and wins over it:
  baseUrl: "https://ekyc.yourhost.com",
  apis: { nid_submit: "api/v2/nid" },          // only the paths you want to change
  auth: { clientId: "…", clientSecret: "…" },  // used only when no apiKey is given
  features: { enableSetPin: true },
  branding: { logo_url: "/logo.svg", app_name: "Your App" },
  theme: { mode: "dark" }
});
```

### Pointing the SDK at a different backend

Three ways, in increasing precedence — pick whichever fits your deployment:

```jsonc
// 1. public/sdk-config.json — no rebuild, no code
{ "baseUrl": "https://staging.yourhost.com",
  "apis": { "auth_token": "identityverify/auth/token", "nid_submit": "api/v1/sdk/request-with-ocr-data" },
  "auth": { "clientId": "…", "clientSecret": "…", "msisdn": "…" } }
```

```js
// 2. a different config file per environment
EkycSdk.init({ container: "#ekyc", configUrl: "/config/staging.json" });

// 3. inline at init — highest precedence
EkycSdk.init({ container: "#ekyc", baseUrl: "https://staging.yourhost.com" });
```

A path in `apis.*` is resolved against `baseUrl`; a full `https://…` URL there is used as-is, so a
single endpoint can live on another host. `auth` is only used when the host does not pass `apiKey` —
in production your backend should fetch the token (Step 3) and hand it in, so no secret ships in the
page.

### `scanNid()` — Step 1, optional, no token required

Opens the card scanner, reads the card **on the device**, returns every field it could read, then
closes itself.

```js
ekycSdk.scanNid({
  onScanned: (card) => {
    const fields = card.fields;   // keep the whole object, use what you need
    nid  = fields.doc_id;
    dob  = fields.dob;            // dd/mm/yyyy
    name = fields.name_en;
  },
  onError: (error) => { /* cancelled or failed — fall back to manual entry */ }
});
```

`card.fields` — exactly the object the flow document specifies:

```json
{
  "doc_id": "1234567890123",
  "name_en": "MD MANIR HOSSAIN",
  "name_bn": "<bangla name>",
  "dob": "01/12/1992",
  "father_name": "<father name>",
  "mother_name": "<mother name>",
  "doc_type": "Nid",
  "doc_expiary": "",
  "Address": "<address>"
}
```

`card` also carries `values` (the SDK's internal keys), `quality` (line counts and scores per side)
and `hints` (retake advice). The read never leaves the device.

### `startVerification()` — Step 4

```js
ekycSdk.startVerification({
  nid, dob, name,                 // from Step 1 — typed or scanned
  trx_id: trxId,
  onVerificationSuccess: (result) => { /* result.trx_id, result.data... */ },
  onVerificationFailed:  (error)  => {},
  onError:               (error)  => {}
});
```

Both methods also return a Promise, so `await ekycSdk.scanNid()` works if you prefer that.

### Housekeeping

```js
ekycSdk.getConfig();                 // the resolved config
ekycSdk.setTheme({ mode: "dark" });  // repaint without restarting
ekycSdk.close();                     // unmount, release camera + model
ekycSdk.destroy();                   // close() and reset the config
```

---

## 3. Everything is config

Config is resolved once, at start-up, from four layers — later ones win:

1. `src/config/sdk-config.json` — bundled, so the SDK always works
2. `<origin>/sdk-config.json` — the hosted copy; edit without rebuilding
3. the UI-config API — only when `features.useRemoteConfig` is `true`
4. whatever you passed to `init({ config })`

Key names match the mobile config API (`apis`, `features`, `flows.nid_info`, `flows.set_pin`,
`theme.light` / `theme.dark`, liveness `steps`), so a mobile config response merges in directly.

### Features — which screens run

```json
"features": {
  "useRemoteConfig": false,
  "enableWelcome": true,
  "enableNid": true,          // Step 1 form (type or scan)
  "enableOcr": true,          // the card scanner
  "enableFaceMatch": true,    // liveness
  "enableSetPin": false,
  "enableResultScreen": true,
  "submitNidToServer": true   // false = collect only, no nid_submit call
}
```

Examples:

| Goal | Config |
|---|---|
| Skip OCR, type the NID | `enableOcr: false` |
| Skip OCR **and** the form — straight to liveness | `enableOcr: false, enableNid: false, enableWelcome: false` |
| Scanner only, no server call | `enableFaceMatch: false, submitNidToServer: false` (or just `scanNid()`) |
| Add the PIN step | `enableSetPin: true` |

### Fields — `flows.nid_info`

Each of `nid_num`, `dob`, `eng_name`, `bn_name`, `father_name`, `mother_name`, `address` takes
`enable`, `visible`, `required`, `editable`, `editable_after_scan`, `label`, `hint`,
`error_message`, and optionally `max_length`, `digit_only`, `multiline`, and `rules` (regex +
message). Hiding a field or making it optional is a JSON edit; nothing is hard-coded in the screens.

**Editable or locked after the scan** — three keys, most specific first:

| Key | Scope | Effect |
|---|---|---|
| `<field>.editable_after_scan` | one field, once the scanner filled it | overrides everything below |
| `editable_after_scan` (flow level) | every field the scanner filled | the usual switch |
| `<field>.editable` | one field, always | locks it even when typed |

```json
"nid_info": {
  "editable_after_scan": false,          // lock everything the OCR read
  "dob": { "editable_after_scan": true },// …except the date of birth
  "address": { "editable": false }       // always read-only
}
```

A locked field is shown disabled, with a "Locked" badge (`locked_label` / `locked_hint` set the
copy) and is ignored by the change handler, so no edit can slip through. Fields the customer typed
themselves stay editable unless `editable` says otherwise.

### Liveness — `flows.liveness`

`steps` uses the mobile action names (`TURN_HEAD_LEFT`, `BLINK`, `TURN_HEAD_RIGHT`, `SMILE`),
`randomize_steps` shuffles all but the last, and `anti_spoof.threshold`, `step_timeout_seconds`,
`face_detection_threshold` and the model URLs are all configurable.

### Colours — `theme`

`mode` is `light`, `dark` or `system`. Each palette has `brand`, `button`, `input`, `content`,
`feedback` and `surfaces` — the same blocks as the mobile theme. They become CSS custom properties
(`--ekyc-primary`, `--ekyc-bg`, `--ekyc-card`, `--ekyc-text`, `--ekyc-error`, …) on the host
element, and every screen paints from them. Shades the JSON does not carry (hover tints, muted
text, disabled fills) are derived, so changing `brand.primaryColor` alone rebrands the whole flow.

---

## 4. Conformance with the integration-flow document

| Flow document | Web SDK | Status |
|---|---|---|
| Step 1 — user enters **or scans** NID & DOB | `scanNid()` returns `card.fields`; or the `nid_info` screen for typing | done |
| Step 1 — scanning needs no auth token | `init({ container })` without `apiKey` is enough to scan | done |
| Step 1 — keep the full object, use NID/DOB/name | `card.fields` carries every readable field, `card.values` the raw read | done |
| Step 2 — OTP from CBVMP | your backend, before the SDK is launched | out of scope (backend) |
| Step 3 — eKYC auth token | your backend → `init({ apiKey: sdkAuthToken })` | done |
| Step 4 — launch with nid, dob, name, trx_id | `startVerification({ nid, dob, name, trx_id, … })` | done |
| Step 4 — three callbacks | `onVerificationSuccess` / `onVerificationFailed` / `onError` | done |
| Step 5 — selfie, liveness, face match inside the SDK | the liveness screen (`flows.liveness`) | done |
| Step 5 — failure carries a reason and a code | failure payload: `{ errorCode, message, reason, trx_id, nid }` | done |
| Step 6 — certificate, verification and the CBVMP approval call | your backend and the CA | out of scope (not the SDK) |
| Step 7 — SIM activation | your app | out of scope |

### What the SDK hands back

```js
onVerificationSuccess: (result) => {
  result.nid;      // as verified
  result.dob;      // dd/mm/yyyy
  result.name;
  result.trx_id;
  result.data;     // the raw server responses, for whatever your backend needs next
}

onVerificationFailed: (error) => {
  error.errorCode; // E100 / E102 / E103 / E500
  error.reason;    // a message you can show the customer
  error.trx_id;
}
```

The certificate in Step 6, its verification against the CA public key, and the CBVMP approval call
all live on your side. The SDK does not mint, read or validate a certificate — §3.2 of the document
puts that on the backend with the CA key pinned there, and a browser is the wrong place for it.

The device-side OCR is a convenience for Step 1 and a quality hint — the server remains the
authority on the verification result.
