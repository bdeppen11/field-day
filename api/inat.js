// /api/inat: helps "Connect with iNaturalist" (switched off until INAT_APP_ID is set in Vercel → Settings → Environment Variables).
// GET  → {app_id} so the app knows whether to show the button (the Application ID is public, not a secret).
// POST {code, verifier, redirect_uri} → swaps iNaturalist's one-time code for a token (PKCE, so no secret is needed).
//      The token goes back to the person's own browser only; the database then asks iNaturalist whose it is (verify_inat).
export const config = { runtime: "edge" };

const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });

export default async function handler(req) {
  const appId = (process.env.INAT_APP_ID || "").trim();
  if (req.method === "GET") return json({ app_id: appId || null });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  if (!appId) return json({ error: "Connecting with iNaturalist isn't switched on yet" }, 503);
  let b = {};
  try { b = await req.json(); } catch (e) { return json({ error: "Bad request" }, 400); }
  const origin = new URL(req.url).origin;
  if (!b.code || !b.verifier || b.redirect_uri !== origin + "/auth/inaturalist") return json({ error: "Bad request" }, 400);
  const form = new URLSearchParams({ client_id: appId, grant_type: "authorization_code", code: String(b.code), redirect_uri: b.redirect_uri, code_verifier: String(b.verifier) });
  if (process.env.INAT_CLIENT_SECRET) form.set("client_secret", process.env.INAT_CLIENT_SECRET);   // only if iNaturalist ever requires it
  try {
    const r = await fetch("https://www.inaturalist.org/oauth/token", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" }, body: form });
    const d = await r.json().catch(() => ({}));
    if (!r.ok || !d.access_token) return json({ error: "iNaturalist didn't accept the sign-in" + (d.error ? " (" + d.error + ")" : "") }, 400);
    return json({ access_token: d.access_token });
  } catch (e) { return json({ error: "Couldn't reach iNaturalist" }, 502); }
}
