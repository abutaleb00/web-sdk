# eKYC Web SDK — integration guide

Plain JavaScript. The host page needs no React, no build step and no framework: one `<script>` tag
publishes one global, `EkycSdk`, whose method names match the mobile SDK in the integration-flow
document (`init`, `scanNid`, `startVerification`).

---

## 1. Install

The SDK is a single JavaScript file with no runtime dependencies and no build step on your side.
It works in any stack — a static page, a server-rendered template, React, Angular, Vue — because
it renders its own screens into a container element you provide.

### A. Script tag (any stack)

```html
<div id="ekyc"></div>
<script src="/ekyc-sdk.js"></script>
<script>
  const sdk = EkycSdk.init({ container: "#ekyc", apiKey: tokenFromYourBackend });
</script>
```

One global, `EkycSdk`. Its method names match the mobile SDK (`init`, `scanNid`,
`startVerification`), so one integration document covers both platforms.

### B. Bundlers and frameworks

```js
import EkycSdk from "ekyc-sdk";           // the same object as the global
import { EkycSDK } from "ekyc-sdk";       // a React component, if you already use React
```

The npm package is CommonJS (`main` → `dist/index.js`), which webpack, Vite, Rollup, esbuild and
Parcel all consume through their standard interop. React and React DOM are peer dependencies, so a
host that already uses React shares its copy rather than loading a second one.

`dist/ekyc-sdk.js` is the standalone UMD build used by the script tag above: React and every
screen inside it, no peer dependencies, one global. It is the path the included sample uses and the
one to prefer when the host application is not already a JavaScript build.

### Files to host next to the page

| Path | What | Size | Required |
|---|---|---|---|
| `/ekyc-sdk.js` | the SDK | ~440 KB | always |
| `/sdk-config.json` | flow, copy, endpoints, theme | ~9 KB | always — override with `init({ configUrl })` |
| `/nid-ocr/*` | card-reading model and charset | ~2.6 MB | card scanning only — `flows.ocr.model.modelBase` |
| `/ort/*` | ONNX runtime (WebAssembly) | ~13 MB, serve gzipped | card scanning only — `flows.ocr.model.wasmPaths` |

`/nid-ocr/` and `/ort/` are fetched lazily, on the first card read, and cached immutably
afterwards. Nothing else in the SDK touches them: **the liveness check downloads no model at all**,
because it runs on the server. If you collect the NID number and date of birth in your own
interface and set `features.enableOcr: false`, omit both folders — that is roughly 15.6 MB of 16 MB,
leaving only the SDK and its configuration.

### Trying it before you integrate

A complete working integration ships with this package as `quickstart.html`, together with a
dependency-free local server. Node 18 or newer, nothing to install:

```
node serve.js        # then open http://localhost:8080/quickstart.html
```

`sandbox.html` in the same folder mounts the SDK beside a live editor for colours, endpoints and
the raw configuration — the quickest way to see what a configuration change does.

Server settings: `.wasm` must be served as `application/wasm`. CSP needs
`script-src 'self' 'wasm-unsafe-eval'; connect-src 'self' <api host> <ekyc-pad host>`, and
`media-src blob:` for the camera preview. No COOP/COEP headers are needed — the runtime is
single-threaded on purpose.

**Your page's address must be registered with ekyc-pad**, including the port. Only registered
addresses can open a liveness session, and the page must be served over HTTPS (`http://localhost`
also works for development).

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
  auth: { enabled: false },                    // demand a host token; see Authentication
  features: { enableSetPin: true },
  branding: { logo_url: "/logo.svg", app_name: "Your App" },
  theme: { mode: "dark" }
});
```

### Pointing the SDK at a different backend

Three ways, in increasing precedence — pick whichever fits your deployment:

```jsonc
// 1. the sdk-config.json hosted beside the SDK — no rebuild, no code
{ "baseUrl": "https://staging.yourhost.com/identity11/",
  "apis": { "auth_token": "api/v9/bpl/partner-tokens/ekyc",
            "nid_submit": "api/v11/nid-face-verification",
            "transaction_result": "api/v11/transaction-result" },
  "flows": { "liveness": { "pad_base_url": "https://liveness.staging.yourhost.com" } } }
```

> **Never put `clientId` or `clientSecret` in this file.** The browser fetches it, so anything in
> it is public. Credentials belong on your backend, which exchanges them for the short-lived token
> you pass to `init({ apiKey })` — see [Authentication](#3-authentication).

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
`theme.light` / `theme.dark`), so a mobile config response merges in directly — except for the
liveness block, whose challenges are now the server's to choose.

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

The liveness check runs on **ekyc-pad**, not in the browser. The SDK opens the camera, sends one
video track over WebRTC, and shows what comes back on the data channel. Every decision — whether
the face is live, and whether it matches the NID photograph — is made on the server.

That has one consequence worth stating plainly: **there is no step list to configure.** ekyc-pad
chooses the challenges and their order, and sends the wording to display. An older config's
`steps`, `randomize_steps`, `turn`, `smile`, `anti_spoof` and `models` keys are ignored.

| Key | Default | What |
|---|---|---|
| `pad_base_url` | `https://livenessuat.ecipher.co:8443` | where ekyc-pad lives, no trailing slash |
| `data_channel` | `"session"` | the channel label; the server replies on whatever the browser opens |
| `relay_only` | `false` | force TURN, for a network that blocks direct connections |
| `session_timeout_seconds` | `250` | how long one attempt may run (ekyc-pad closes at 180) |
| `voice_enabled` | `true` | speak each instruction with the browser's speech synthesis |
| `voice_lang` | `"en-US"` | which installed voice to prefer |
| `voice_rate` | `1` | 0.5 slow … 2 fast |
| `screen_title`, `subtitle`, `btn_text` | — | the screen's own copy |

The instruction is spoken as well as shown — a customer turning their head cannot read the screen
at that moment. Only *changes* are spoken, so the same sentence is never looped, and the customer
can mute from the header (the choice is remembered). The words are always the server's.

The two calls the browser makes are `GET {pad_base_url}/config` and `POST {pad_base_url}/offer`,
both carrying `Authorization: Bearer <token>` and `X-Transaction-Id: <transaction>`. The
transaction is the one the NID verification step returned, so **liveness cannot run before it** —
without a transaction there is no NID to match against.

Once ekyc-pad reports a matched face, the SDK fetches the verification record and its certificate
with `POST {baseUrl}api/v11/transaction-result` (`apis.transaction_result`), whose whole body is
`{ "transactionId": "…" }`. The browser never submits a selfie and never asks for a face match.

> **`transaction-result` is not deployed yet.** On `testidentity…:7000/identity11/` it answers
> `404 No static resource` as of 31 Dec 2026. The path is the one the eKYC team specified, so it
> is wired up and will work the moment the endpoint appears — until then the liveness step reaches
> its verdict and fails on the final **Continue**. Point `apis.transaction_result` elsewhere if the
> endpoint lands under a different name.

### API versions

`identity11` is the context root and most endpoints are `api/v11`, but not all of them — verified
against the UAT host on 31 Dec 2026:

| Endpoint | Version | Status |
|---|---|---|
| `api/v9/bpl/partner-tokens/ekyc` | **v9** | 200 — `api/v11` of it answers 403 |
| `api/v11/web-config` | v11 | 200 |
| `api/v11/nid-face-verification` | v11 | live |
| `api/v11/sdk-lookups/*` | v11 | 200 |
| `api/v11/transaction-result` | v11 | **404 — not deployed** |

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
| Step 1 — a cancelled or failed scan falls back to typing | `flows.ocr.allow_manual_entry` (true by default) keeps the form reachable from the scanner | done |
| Step 1 — scanning needs no auth token | `init({ container })` without `apiKey` is enough to scan | done |
| Step 1 — keep the full object, use NID/DOB/name | `card.fields` carries every readable field, `card.values` the raw read | done |
| Step 2 — OTP from CBVMP | your backend, before the SDK is launched | out of scope (backend) |
| Step 3 — eKYC auth token | your backend → `init({ apiKey: sdkAuthToken })` | done |
| Step 4 — launch with nid, dob, name, trx_id | `startVerification({ nid, dob, name, trx_id, … })` | done |
| Step 4 — three callbacks | `onVerificationSuccess` / `onVerificationFailed` / `onError` | done |
| Step 5 — selfie, liveness, face match inside the SDK | the liveness screen (`flows.liveness`), which streams to ekyc-pad; the decision is the server's | done |
| Step 5 — failure carries a reason and a code | failure payload: `{ errorCode, message, reason, trx_id, nid }` | done |
| Step 6 — `result.signature` carries the certificate | at the result root, with `signatureClaims` decoded beside it | done |
| §3.2 — verify the certificate against the CA public key | your backend: the SDK decodes the claims so the binding checks are possible, but pins no key and makes no trust decision | out of scope (by design) |
| Step 6 — certificate, verification and the CBVMP approval call | your backend and the CA | out of scope (not the SDK) |
| Step 7 — SIM activation | your app | out of scope |

### What the SDK hands back

```js
onVerificationSuccess: (result) => {
  result.nid;              // as verified
  result.dob;              // dd/mm/yyyy
  result.name;
  result.trx_id;           // YOUR trx_id, the one passed to startVerification
  result.transactionId;    // the face-match transaction (the certificate's fr_trn_id)

  // Step 6 — the certificate, for your backend to verify and forward as ca_id
  result.signature;        // the compact JWS exactly as issued
  result.signatureClaims;  // its payload, decoded (see below) — NOT verified
  result.signatureHeader;  // alg, kid and the x5c chain, for picking the verification key

  result.data;             // the raw server responses, for whatever your backend needs next
}

onVerificationFailed: (error) => {
  error.errorCode; // E100 / E102 / E103 / E500
  error.reason;    // a message you can show the customer
  error.trx_id;
}
```

`signatureClaims` carries the verification claims the document's Step 6 expects:

| Claim | What | Note |
|---|---|---|
| `sub` | the NID | the document calls this `nid`; the certificate uses `sub` |
| `dob` | date of birth | `dd/mm/yyyy` |
| `name`, `fathers_name`, `mothers_name` | the verified person | Bangla names included |
| `nid_result`, `name_result`, `dob_result` | `1` matched, `0` not | |
| `fr_result` | face-match score | a string with a percent sign, e.g. `"88.93%"` |
| `fr_trn_id`, `fr_time` | the face-match transaction and its time | |
| `iss` | the issuing CA | `"BPSCA"` |
| `iat`, `exp` | issued-at and expiry | **seconds** since the epoch, and short-lived |
| `trx_id` | your transaction id | compare against `result.trx_id` |

**Decoded is not verified.** `signatureClaims` is the certificate's contents, not proof of them.
§3.1 puts the CA verification public key (Public Key #1) on your side and §3.2 puts the check on
your backend, so the SDK reads the claims and stops there — a browser cannot hold a pinned key or
make a trust decision. Your backend must still verify the signature against the CA public key and
run the §3.2 binding checks before setting `ca_id`:

```
issuer is the expected CA · now is inside iat/exp · claims.sub === the NID from Step 1
claims.dob === the DOB from Step 1 · claims.fr_trn_id === this session · fr_result >= threshold
```

Minting the certificate, verifying it against the CA public key, and the CBVMP approval call all
live on your side. The SDK never mints or validates one.

The device-side OCR is a convenience for Step 1 and a quality hint — the server remains the
authority on the verification result.
