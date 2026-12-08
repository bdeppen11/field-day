// Daily ping so the free Supabase project never pauses for inactivity (Vercel cron, see vercel.json).
import { siteConfig } from "./_shared.js";

export const config = { runtime: "edge" };

export default async function handler(req) {
  const { origin } = new URL(req.url);
  try {
    const { url, key } = await siteConfig(origin);
    const r = await fetch(url + "/rest/v1/rpc/league_by_code", {
      method: "POST",
      headers: { apikey: key, Authorization: "Bearer " + key, "Content-Type": "application/json" },
      body: JSON.stringify({ p_code: "keepalive" })
    });
    return new Response(JSON.stringify({ ok: r.ok, status: r.status, at: new Date().toISOString() }), {
      headers: { "Content-Type": "application/json", "Cache-Control": "no-store" }
    });
  } catch (e) {
    return new Response(JSON.stringify({ ok: false, error: String(e) }), { status: 500, headers: { "Content-Type": "application/json" } });
  }
}
