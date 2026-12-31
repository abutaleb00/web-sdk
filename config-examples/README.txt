EXAMPLE CONFIGURATIONS
======================

Three starting points for sdk-config.json. Copy one over the sdk-config.json
beside ekyc-sdk.js, or pass the same keys to EkycSdk.init({ config }).

Every key is documented in docs/configuration-reference.html. The layers merge,
so a file only has to carry what it changes.


sdk-config.minimal.json
-----------------------
The smallest useful configuration: the backend to talk to, which screens run,
and a brand colour. Everything else falls back to the built-in defaults.

Use this to get something on screen quickly.


sdk-config.full.json
--------------------
Every key with its default value, including the parts most integrations never
touch: field-by-field validation rules, per-screen copy, and the complete light
and dark theme.

Use this as a lookup — copy out the parts you want to change.


sdk-config.liveness-only.json
-----------------------------
Runs ONLY the liveness step: no welcome screen, no card scanner, no NID form.

Note what "liveness-only" means here. It describes the FLOW, not how liveness
works - the check always runs on the liveness server, in every configuration.
This file is for an application that already collects the NID number and date of
birth in its own interface and wants the SDK for the liveness and face match
alone.

Two consequences worth knowing:

  1. You must pass nid and dob to startVerification(). The NID call still has to
     run first, because it is what issues the transaction the liveness server
     requires. With no NID supplied there is no transaction and the liveness
     step cannot start.

  2. You can delete nid-ocr/ and ort/ - about 15.6 MB of this package. They
     exist solely for on-device card reading, and nothing else in the SDK
     touches them. The liveness check downloads no model at all.

     What remains is ekyc-sdk.js and sdk-config.json: under half a megabyte.
