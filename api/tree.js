// /t/:login → the normal app page (it opens that player's tree), with link-preview tags whose picture is the player's tree.
// The picture (trees/<login>.jpg in Supabase Storage) is drawn and saved by the player's own browser when they view their tree.
import { siteConfig } from "./_shared.js";

export const config = { runtime: "edge" };

const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

export default async function handler(req) {
  const { searchParams, origin } = new URL(req.url);
  const login = (searchParams.get("login") || "").trim();
  const ok = /^[A-Za-z0-9_-]{1,40}$/.test(login);
  const htmlP = fetch(origin + "/index.html").then(r => r.text());
  let tags = "", title = null;
  if (ok) {
    const { url, key } = await siteConfig(origin).catch(() => ({}));
    const H = key ? { apikey: key, Authorization: "Bearer " + key } : {};
    const pic = url ? `${url}/storage/v1/object/public/trees/${login.toLowerCase()}.jpg` : null;
    const [prof, stamp, count] = await Promise.all([
      url ? fetch(`${url}/rest/v1/profiles?select=display_name&inat_login=ilike.${encodeURIComponent(login)}&limit=1`, { headers: H }).then(r => r.ok ? r.json() : []).catch(() => []) : [],
      pic ? fetch(pic, { method: "HEAD" }).then(r => r.ok ? (r.headers.get("last-modified") || r.headers.get("etag") || "1") : null).catch(() => null) : null,
      fetch(`https://api.inaturalist.org/v1/observations/species_counts?user_login=${encodeURIComponent(login)}&verifiable=true&per_page=1`, { headers: { Accept: "application/json" } })
        .then(r => r.ok ? r.json() : null).then(d => d ? d.total_results : null).catch(() => null)
    ]);
    const name = (prof && prof[0] && prof[0].display_name) || "@" + login;
    title = `${name}'s tree of life · kwero`;
    const desc = count != null ? `${Number(count).toLocaleString("en-US")} species found on iNaturalist, grown into a tree of life. Tap to explore it.`
      : "Every species they've found on iNaturalist, grown into a tree of life. Tap to explore it.";
    // the picture's URL changes whenever the picture does, so apps that cache previews pick up the new tree
    const img = stamp ? `${pic}?v=${encodeURIComponent(String(Date.parse(stamp) || stamp).slice(0, 40))}` : `${origin}/apple-touch-icon.png`;
    tags = `<meta property="og:type" content="website">
<meta property="og:url" content="${origin}/t/${esc(login)}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:image" content="${esc(img)}">
${stamp ? `<meta property="og:image:width" content="1200">\n<meta property="og:image:height" content="630">\n<meta name="twitter:card" content="summary_large_image">` : `<meta name="twitter:card" content="summary">`}
<meta name="twitter:title" content="${esc(title)}">
<meta name="twitter:image" content="${esc(img)}">`;
  }
  const html = await htmlP;
  const out = html
    .replace(/<meta property="og:(title|description)"[^>]*>\n?/g, ok ? "" : "$&")
    .replace("</head>", tags + "\n</head>")
    .replace(/<title>[^<]*<\/title>/, title ? `<title>${esc(title)}</title>` : "$&");
  return new Response(out, {
    headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "public, max-age=0, s-maxage=120" }
  });
}
