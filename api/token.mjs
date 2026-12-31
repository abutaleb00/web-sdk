/**
 * Issues the SDK's auth token, so that no page ever holds a credential.
 *
 * The partner client-id and client-secret live in this deployment's environment — Settings →
 * Environment Variables — and are read only here, on the server side. The browser calls
 * GET /api/token, receives the short-lived token and nothing else, and hands it to
 * EkycSdk.init({ apiKey }). That is the same shape a real integrator uses: their backend fetches
 * the token, their page passes it in. A secret inside a page is a secret anyone can read.
 *
 *   EKYC_CLIENT_ID      partner client-id        (required)
 *   EKYC_CLIENT_SECRET  partner client-secret    (required)
 *   EKYC_API_TARGET     backend origin           (optional, shared with the proxy function)
 *   EKYC_TOKEN_PATH     token endpoint path      (optional)
 */
const UPSTREAM = process.env.EKYC_API_TARGET || 'https://testidentity.digitalsignature.com.bd:7000';
const TOKEN_PATH = process.env.EKYC_TOKEN_PATH || '/identityverify/api/v9/bpl/partner-tokens/ekyc';

export default async function handler(request, response) {
  response.setHeader('Cache-Control', 'no-store');

  const clientId = process.env.EKYC_CLIENT_ID;
  const clientSecret = process.env.EKYC_CLIENT_SECRET;
  if (!clientId || !clientSecret) {
    response.status(503).json({
      error: 'No credentials configured',
      detail:
        'Set EKYC_CLIENT_ID and EKYC_CLIENT_SECRET in this Vercel project (Settings → ' +
        'Environment Variables) and redeploy.'
    });
    return;
  }

  const target = UPSTREAM.replace(/\/$/, '') + TOKEN_PATH;

  try {
    const upstream = await fetch(target, {
      method: 'GET',
      headers: { 'client-id': clientId, 'client-secret': clientSecret, accept: 'application/json' }
    });

    const payload = await upstream.json().catch(() => ({}));
    const data = payload.data || payload;
    const token = data.token || data.apiKey || data.accessToken || data.access_token;

    if (!upstream.ok || !token) {
      // Log the backend's own words server-side; the browser gets the gist, not the detail.
      console.error('token request failed', upstream.status, payload);
      response.status(upstream.ok ? 502 : upstream.status).json({
        error: 'The backend issued no token',
        detail: payload.message || payload.error || 'upstream returned ' + upstream.status
      });
      return;
    }

    // Only the token and its expiry travel back. The credentials stay on this side.
    response.status(200).json({ apiKey: token, expiry: data.expiry ?? data.expiresIn ?? null });
  } catch (error) {
    console.error('token request failed:', target, error.message);
    response.status(502).json({ error: 'Token request failed', detail: error.message });
  }
}
