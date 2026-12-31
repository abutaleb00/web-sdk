# sdk-config.json — the complete format

One JSON document drives the whole SDK: which screens run and in what order, every label and
message, which fields exist and whether they can be edited, the API endpoints, and every colour.
Nothing listed here is hard-coded in the code.

One thing it no longer drives is the liveness challenge list: that moved to the server. See
[liveness](#liveness) below.

Where it is read from, later layers winning over earlier ones:

1. `src/config/sdk-config.json` — bundled into the build, so the SDK always has a complete config
2. `<origin>/sdk-config.json` — the hosted copy; edit and reload, no rebuild
3. the UI-config API (`apis.ui_config`) — only when `features.useRemoteConfig` is `true`
4. whatever the host passes to `EkycSdk.init({ config })` or its shortcuts

Merging is per key and recursive, so a layer only has to carry what it changes:

```js
EkycSdk.init({ container: "#ekyc", theme: { light: { brand: { primaryColor: "#7C3AED" } } } });
// everything else stays as the file had it
```

---

## The whole document

```jsonc
{
  // Identification — shown in logs, useful when a config is served per environment.
  "configVersion": "web-2026.12.31.01",
  "minVersion": "1.0.0",
  "languageType": "EN",

  // ── backend ───────────────────────────────────────────────────────────────────────────────
  // A path in `apis` is resolved against baseUrl. A full https:// URL there is used as-is, so a
  // single endpoint can live on another host.
  "baseUrl": "https://testidentity.digitalsignature.com.bd:7000/identity11/",

  "apis": {
    // v9, not v11: the token endpoint was not versioned up with the rest — api/v11 of it answers
    // 403 while api/v9 under the identity11 root answers 200. Only used when the SDK fetches its
    // own token; normally your backend passes one to init({ apiKey }).
    "auth_token": "api/v9/bpl/partner-tokens/ekyc",
    "ui_config": "api/v11/web-config",                 // only when features.useRemoteConfig
    "nid_submit": "api/v11/nid-face-verification",     // Step 1 confirm
    // Step 5, after liveness. Body is { transactionId } and nothing else: ekyc-pad already ran
    // the face match, so this only collects the record and its certificate. There is no
    // browser-side face-match endpoint any more.
    //
    // NOT YET DEPLOYED on testidentity…:7000 — it answers 404 as of 31 Dec 2026. The path is the
    // one the eKYC team specified; the liveness step will fail at the final Continue until it is
    // live. Everything before that works.
    "transaction_result": "api/v11/transaction-result",
    "set_pin": "api/sdk-set-pin",
    "file_upload": "api/sdk-file-upload",              // carried for parity; no web screen yet
    "dynamic_form": "api/sdk-dynamic-form/submit",     // carried for parity; no web screen yet
    "personal_info": "api/v11/sdk-lookups/personal-info",
    "address_lookup": "api/v11/sdk-lookups/address"
  },

  // How the SDK fetches its own token, used ONLY when the host passes no apiKey.
  //
  // DO NOT put clientId or clientSecret in this file. The browser fetches sdk-config.json, so
  // every value in it is public — and the SDK ignores credentials arriving from the config API
  // for exactly that reason. The supported path is: your backend holds the credentials, exchanges
  // them for a short-lived token, and the page passes it as init({ apiKey }).
  //
  // The keys below describe the request SHAPE, which differs per backend and is not secret.
  // init({ clientId, clientSecret }) exists for local development, where it keeps them out of the
  // configuration file — it does not make them private, because page source is readable too.
  "auth": {
    "msisdn": "<subscriber msisdn, if your backend requires one>",

    // The request shape differs per backend. This is the partner-token endpoint of the
    // integration document: GET, credentials as headers, token nested under data.
    "enabled": true,                 // false = never try; demand a host token
    "method": "get",                // or "post"
    "credentials_in": "headers",    // "headers" | "body" | "query"
    "header_names": {                // config key -> the header the backend wants
      "clientId": "client-id",
      "clientSecret": "client-secret"
    },                               // when present, ONLY these keys are sent
    "form": false,                   // body mode only: form-encoded instead of JSON
    "headers": {},                   // any extra headers
    "token_field": "token",         // where the token sits (payload or payload.data)
    "expires_field": "expiry"       // a Unix timestamp or a duration in seconds — both work
  },

  // ── branding (the loading screen, and anywhere the product is named) ──────────────────────
  "branding": {
    "logo_url": "",                        // an image; falls back to the wordmark below
    "logo_text": "eKYC",
    "app_name": "Identity Verification",
    "footer_text": "Secured end-to-end",
    "show_footer": true
  },

  // ── which screens run, and in what order ──────────────────────────────────────────────────
  // Order is fixed: welcome → nid_scan → nid_info → liveness → pin_setup → result.
  // A screen appears only when its feature is on, so these flags are the whole flow control.
  "features": {
    "useRemoteConfig": false,     // pull and merge apis.ui_config at start-up
    "enableWelcome": true,
    "enableOcr": true,            // the card scanner — comes BEFORE the form
    "enableNid": true,            // the NID details form (review after a scan, or manual entry)
    "enableFaceMatch": true,      // liveness
    "enableSetPin": false,
    "enableResultScreen": true,
    "submitNidToServer": true     // false = collect only, never call nid_submit
  },

  "flows": {
    // ── welcome ─────────────────────────────────────────────────────────────────────────────
    "welcome": {
      "screen_id": "welcome",
      "title": "Identity Verification",
      "subtitle": "Keep your NID card ready and make sure you are in a well-lit place.",
      "btn_text": "Start Verification",
      "requirements_text": "Keep your NID card to hand, hold the camera steady…"
    },

    // ── the card scanner ────────────────────────────────────────────────────────────────────
    "ocr": {
      "screen_id": "nid_scan",
      "title": "Scan Your NID",
      "subtitle": "Capture or upload clear photographs of both sides of your NID card.",
      "btn_text": "Read Card",
      "skip_btn_text": "Enter manually",
      // false removes the way past the scanner, so the details can only come from a card that
      // was read and checked — never from a number somebody typed.
      // Whether the customer may type the details instead of scanning. True by default, because
      // the integration flow's Step 1 makes typing a first-class path and asks the host to fall
      // back to it when a scan is cancelled or fails. Set false only when a hand-typed NID — a
      // number nobody checked against the card in the customer's hand — is unacceptable, and
      // accept that a failed scan then has no way forward.
      "allow_manual_entry": true,
      "front_label": "Front side",            // slot headings
      "front_hint": "Photo, name and NID number",
      "back_label": "Back side",
      "back_hint": "Address and barcode",
      "tips_title": "For the best read",
      "tips_light": "Lay the card on a flat surface in even light…",
      "tips_steady": "Hold steady so the printed lines stay sharp…",

      "modes": ["upload", "camera"],          // drop one to show a single mode
      "default_mode": "upload",
      "require_back": true,                   // false = the front alone is enough
      "max_file_mb": 4,
      "gate": "warn",                         // "warn" hints and lets the customer continue
      "debug": "auto",                        // "auto" = localhost, or any host with ?ocrDebug=1

      // Retake hints: below either floor the customer is told to take the photo again.
      "quality": {
        "front": { "minLines": 5, "minMeanConfidence": 0.8 },
        "back":  { "minLines": 3, "minMeanConfidence": 0.8 }
      },

      // Where the on-device reader loads from, and how hard it works.
      "model": {
        "modelBase": "/nid-ocr/",
        "modelFile": "nid-ocr-fp16.onnx",
        "wasmPaths": "/ort/",
        "maxLongSide": 1600,                  // the photo is shrunk to this before reading
        "batchSize": 8                        // 0 = one call for the whole card
      }
    },

    // ── the NID details form ────────────────────────────────────────────────────────────────
    "nid_info": {
      "screen_id": "nid_info",
      "title": "NID Information",
      "subtitle": "Enter the details exactly as printed on your NID card.",
      "btn_text": "Submit",
      "scan_btn_text": "Scan NID card",
      "rescan_btn_text": "Scan again",
      "submitting_title": "Verifying your identity…",
      "submitting_subtitle": "Checking your details against the national register.",
      "api_enabled": true,                    // false = do not call nid_submit from this screen

      // Editability, most specific wins:
      //   <field>.editable_after_scan  →  <this>  →  <field>.editable
      "editable_after_scan": true,            // false = lock everything the scanner filled
      "locked_label": "Locked",
      "locked_hint": "Read from your card",

      // Every field takes the same shape. Remove one, or set enable/visible false, and it is gone.
      "nid_num": {
        "enable": true,          // false = not part of the flow at all
        "visible": true,         // false = kept in the data, hidden from the customer
        "editable": true,        // false = always read-only
        "editable_after_scan": true,   // optional per-field override of the flow-level switch
        "required": true,
        "label": "NID Number",
        "hint": "10, 13 or 17 digits",
        "digit_only": true,
        "max_length": 17,
        "multiline": false,
        "rules": [               // regex + the message shown when it fails
          { "rule": "^\\d{10}$|^\\d{13}$|^\\d{17}$", "description": "NID must be 10, 13 or 17 digits" }
        ],
        "error_message": "Please enter your NID number"
      },
      "dob":          { "…": "same shape" },
      "eng_name":     { "…": "same shape" },
      "bn_name":      { "…": "same shape" },
      "father_name":  { "…": "same shape" },
      "mother_name":  { "…": "same shape" },
      "address":      { "…": "same shape, with multiline: true" }
    },

    // ── liveness ────────────────────────────────────────────────────────────────────────────
    // The check itself runs on ekyc-pad. The browser opens the camera, sends one video track
    // over WebRTC, and shows the instructions and the verdict that come back on the data
    // channel — so there is no step list, no threshold and no model here. ekyc-pad chooses the
    // challenges and their order, and sends the wording to display.
    //
    // An older config's `steps`, `randomize_steps`, `final_step`, `step_timeout_seconds`,
    // `face_detection_threshold`, `turn`, `smile`, `anti_spoof` and `models` keys are read by
    // nothing and can be deleted. The `voice_*` keys below still apply — the prompts are spoken,
    // they are just the server's words now rather than the SDK's.
    "liveness": {
      "screen_id": "liveness",
      "screen_title": "Liveness Check",
      "subtitle": "Your camera opens when you start the check.",
      "btn_text": "Start liveness check",

      // Where ekyc-pad lives. It only answers browsers whose page address is registered with it,
      // port included, and the page must be HTTPS (or http://localhost). Set this to a path on
      // your own origin to route the two signalling calls through your server instead.
      "pad_base_url": "https://livenessuat.ecipher.co:8443",

      // The data-channel label. The server replies on whatever channel the browser opened, so
      // this only matters if ekyc-pad is ever changed to require a particular name.
      "data_channel": "session",

      // Force TURN. Leave false; turn it on only for a network that blocks direct connections.
      "relay_only": false,

      // How long one attempt may run. ekyc-pad closes its own side at 180 seconds by default,
      // so this is the browser's backstop rather than the real limit.
      "session_timeout_seconds": 250,

      // Spoken prompts, read by the browser's own speech synthesis — no audio files, no network
      // call. A customer turning their head cannot read the screen at the same time, which is
      // exactly when the instruction matters most. What is spoken is whatever ekyc-pad sent, and
      // only when the words change, so the same sentence is never repeated on a loop.
      //
      // The customer can silence them from the header; that choice is remembered. Speech needs a
      // user gesture to unlock, which the Start button provides — a device with no installed
      // voice stays silent, and the screen still carries every word.
      "voice_enabled": true,
      "voice_lang": "en-US",
      "voice_rate": 1                 // 0.5 slow … 2 fast
    },

    // ── PIN (only when features.enableSetPin) ───────────────────────────────────────────────
    "set_pin": {
      "screen_id": "set_pin",
      "title": "Create Security PIN",
      "subtitle": "Set a PIN to finish your verification securely.",
      "submit_text": "Set PIN",
      "digit_only": true,
      "max_length": 5,
      "require_confirmation": true,
      "api_enabled": true,
      "rules": [
        { "rule": "^\\d{5}$", "description": "PIN must be 5 digits", "viewAsInstruction": true }
      ]
    },

    // ── result ──────────────────────────────────────────────────────────────────────────────
    "result": {
      "screen_id": "result",
      "title": "Verification Complete",
      "subtitle": "Your identity has been verified successfully.",
      "btn_text": "Done"
    }
  },

  // ── colours ───────────────────────────────────────────────────────────────────────────────
  // Same blocks as the mobile theme. Each becomes a CSS custom property on the SDK's root element;
  // shades the JSON does not carry (hover tints, muted text, disabled fills) are derived, so
  // changing brand.primaryColor alone rebrands the whole flow.
  "theme": {
    "mode": "system",                 // "light" | "dark" | "system"
    "light": {
      "brand":    { "primaryColor": "#1E40AF", "onPrimaryColor": "#FFFFFF" },
      "button":   { "backgroundColor": "#1E40AF", "textColor": "#FFFFFF" },
      "input": {
        "backgroundColor": "#FFFFFF", "textColor": "#0F172A", "hintColor": "#8A97A8",
        "strokeColor": "#1E40AF", "inactiveStrokeColor": "#CBD5E1", "disabledStrokeColor": "#E2E8F0"
      },
      "content":  { "textColor": "#0F172A", "hintColor": "#66758B" },
      "feedback": { "successColor": "#16A34A", "errorColor": "#DC2626", "warningColor": "#B45309" },
      "surfaces": {
        "backgroundColor": "#F6F8FC",
        "surfaceColor": "#FFFFFF",
        "surfaceVariantColor": "#F1F5FB",
        "cardBackgroundColor": "#FFFFFF",
        "dividerColor": "#DCE5F0",
        "cameraBackgroundColor": "#0B1220",        // matte behind a camera preview or photo
        "dropzoneBackgroundColor": "#F7F9FF",      // the "choose a file" panel
        "dropzoneHoverBackgroundColor": "#EDF2FE",
        "dropzoneBorderColor": "#C7D7F5",
        "overlayBackgroundColor": "#173B73",
        "toolbarBackgroundColor": "#163B7A"
      },

      // Escape hatch: set any CSS custom property verbatim, for anything the blocks above miss.
      "vars": { "--ekyc-primary-glow": "rgba(124,58,237,0.18)" }
    },
    "dark": { "…": "the same blocks again" }
  }
}
```

---

## Recipes

| Goal | Change |
|---|---|
| Rebrand | `theme.light.brand.primaryColor` (+ `button.backgroundColor` if the button differs) |
| Always dark | `theme.mode: "dark"` |
| Skip the scanner, type the NID | `features.enableOcr: false` |
| Forbid typing the details | `flows.ocr.allow_manual_entry: false` + `flows.nid_info.editable_after_scan: false` |
| Trim the photograph before reading | `flows.ocr.crop` (`enable`, `auto`, `prompt_on_capture`) |
| Straight to liveness | `enableOcr: false, enableNid: false, enableWelcome: false` — pass `nid` and `dob` to `startVerification()`, because the NID call still has to run first to issue the transaction ekyc-pad needs |
| Scanner only, no server call | `enableFaceMatch: false, submitNidToServer: false` |
| Add the PIN step | `features.enableSetPin: true` |
| Lock what the scan read | `flows.nid_info.editable_after_scan: false` |
| Hide the father/mother fields | `flows.nid_info.father_name.enable: false` (same for mother) |
| Front of the card only | `flows.ocr.require_back: false` |
| Camera only, no uploads | `flows.ocr.modes: ["camera"]` |
| Change the liveness actions, order or strictness | not from here — ekyc-pad decides; ask the ekyc-pad team |
| Point liveness at another ekyc-pad | `flows.liveness.pad_base_url` |
| Route liveness signalling through your own server | `flows.liveness.pad_base_url: "/ekyc-pad"` + a proxy for `/config` and `/offer` |
| Liveness on a network that blocks peer-to-peer | `flows.liveness.relay_only: true` |
| Silence the spoken instructions | `flows.liveness.voice_enabled: false` (the customer can also mute from the header) |
| Spoken instructions in another language | `flows.liveness.voice_lang` — but ekyc-pad sends the wording, so it only changes the voice, not the words |
| Point at staging | `baseUrl`, or `init({ baseUrl })` |
| See why a field parsed wrong | open the page with `?ocrDebug=1` and read the console report |
| …on every session, on a staging deployment | `flows.ocr.debug: true` |

## Notes

- **Unknown keys are preserved**, so you can carry extra configuration for your own app in the same
  document; the SDK ignores what it does not recognise.
- **A missing key falls back** to the bundled default — a partial config is always valid.
- `file_upload`, `dynamic_form`, `personal_info` and `address_lookup` are carried for parity with
  the mobile SDK; the web SDK has no screens for those flows yet.
- Editing the live config without a rebuild: change the `sdk-config.json` hosted beside the SDK and
  reload. The sandbox page (`sandbox.html`) edits the same document in the browser and can download
  the result.
