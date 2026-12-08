// /api/sil?u=<PhyloPic image URL>: serves a PhyloPic silhouette from our own domain,
// so the browser can read its pixels (images.phylopic.org sends no CORS headers).
export const config = { runtime: "edge" };

const OK = /^https:\/\/images\.phylopic\.org\/images\/[0-9a-f-]{36}\/(vector\.svg|raster\/\d+x\d+\.png|thumbnail\/\d+x\d+\.png)$/;

export default async function handler(req) {
  const u = new URL(req.url).searchParams.get("u") || "";
  if (!OK.test(u)) return new Response("Only PhyloPic image URLs are allowed", { status: 400 });
  const r = await fetch(u);
  if (!r.ok) return new Response("Not found", { status: 404 });
  return new Response(r.body, {
    headers: {
      "Content-Type": r.headers.get("content-type") || "image/svg+xml",
      "Cache-Control": "public, max-age=604800, s-maxage=2592000, immutable",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; sandbox"
    }
  });
}
