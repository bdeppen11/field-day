(() => {
"use strict";
// kwero, the whole app in one file. Map, in order (search for the "// ----" headings):
//   Auth & profile · iNaturalist (inat() requests, cached 10 min) · Connect with iNaturalist · Views: home, sign-in, Your Profile (viewMe)
//   · journal cover (coverHTML) and the book (mountBook: cover → pages → Glossary) · Leagues tab · Welcome · Log a Sighting
//   · Daily Challenge · Admin · Tracking (follows) · the bell · Feed / Peer Review (+ its map) · your sightings map
//   · the journal pages (mountJournal: posts, swipe, chirps, comments, descriptions, page turner) · a league page (viewLeague)
//   · the tree (TREE REGION: from "Your tree" to "Share picture", incl. species art, treeViz, the leaf page, viewTree; backed up
//     Dec 29 in field-day/backup/; change with care) · Messages · Router.
// Styles: search styles.css for a part's class names (e.g. jb-cover, e-photo); later rules there refine earlier ones.
const INAT = "https://api.inaturalist.org/v1";
const CFG = window.FIELD_DAY_CONFIG || {};
const configured = CFG.supabaseUrl && !CFG.supabaseUrl.startsWith("PASTE");
const sb = configured ? window.supabase.createClient(CFG.supabaseUrl, CFG.supabaseKey) : null;

const FORMATS = {
  race:   {label:"Season Race",    unit:"species",  blurb:"Most species in the date range."},
  bigday: {label:"Big Day",        unit:"species",  blurb:"Most species on a single date."},
  rarity: {label:"Rarity Points",  unit:"points",   blurb:"Rarer species are worth more points."},
  unique: {label:"Only-You Finds", unit:"only-you", blurb:"Species nobody else in the league found."}
};
const PRESETS = [
  {id:3,name:"Birds"},{id:47126,name:"Plants"},{id:47170,name:"Fungi"},{id:47158,name:"Insects"},
  {id:40151,name:"Mammals"},{id:47178,name:"Ray-finned fishes"},{id:26036,name:"Reptiles"},{id:20978,name:"Amphibians"},
  {id:47224,name:"Butterflies & moths"},{id:1,name:"All animals"}
];

const $ = (s, el=document) => el.querySelector(s);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const today = () => new Date().toISOString().slice(0,10);
const fmtDate = d => new Date(d+"T12:00:00").toLocaleDateString(undefined,{month:"short",day:"numeric",year:"numeric"});
const view = $("#view");
let session = null, profile = null, blocked = new Set();   // blocked: ids of people you blocked

function toast(msg){ const t=$("#toast"); t.textContent=msg; t.hidden=false; clearTimeout(toast.h); toast.h=setTimeout(()=>t.hidden=true,2400); }
function errMsg(e){ return (e && (e.message || e.error_description)) || String(e); }
async function copy(text, label, shareText){
  if (navigator.share && /Mobi|iPhone|Android/i.test(navigator.userAgent)) { try { await navigator.share({title:"kwero", text:shareText || "Join my kwero league", url:text}); return; } catch(e){ if (e.name==="AbortError") return; } }
  try { await navigator.clipboard.writeText(text); toast(label || "Copied"); } catch(e){ window.prompt("Copy this link:", text); }
}

// ---------- Auth & profile ----------
async function loadProfile(){
  profile = null;
  if (!session) return;
  const { data } = await sb.from("profiles").select("*").eq("id", session.user.id).maybeSingle();
  profile = data;
  blocked = new Set(); try { const { data: B } = await sb.from("blocks").select("blocked").eq("blocker", session.user.id); (B || []).forEach(b => blocked.add(b.blocked)); } catch(e) {}
}
// The main tabs, in a fixed order along the bottom bar: Leagues, Tree, (Log), Peer Review, (Profile). kwero opens on Leagues.
// (Choosing your own order, "Your Tabs", was removed Dec 29; an order saved earlier is ignored.)
const TABS = {
  leagues: {label: "Leagues", href: () => session ? "#/leagues" : "#/explore", on: ["#/leagues", "#/explore", "#/join", "#/l", "#/new"]},
  tree:    {label: "Tree", href: () => "#/tree", on: ["#/tree"]},
  review:  {label: "Peer Review", href: () => "#/review", on: ["#/review", "#/feed", "#/stream", "#/friends"]}
};
function tabOrder(){ return ["leagues", "tree", "review"]; }
const TAB_ICONS = {
  leagues: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 4h8v5a4 4 0 0 1-8 0Z"/><path d="M8 6H5a3 3 0 0 0 3 4.2M16 6h3a3 3 0 0 1-3 4.2M12 13v4M8.5 20.5h7M10 17h4v3.5h-4Z"/></svg>`,
  // a branching tree (like the kwero k): trunk, forking limbs, a round leaf at every tip
  tree: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21.5V11.6M12 16.2 7.6 11.8M12 14l4.6-4.6M7.6 11.8V8.4M7.6 11.8 4.9 10.2M16.6 9.4V6.2M16.6 9.4l2.8-1.6"/><circle cx="12" cy="9.9" r="1.7"/><circle cx="7.6" cy="6.7" r="1.7"/><circle cx="3.6" cy="9.4" r="1.6"/><circle cx="16.6" cy="4.5" r="1.7"/><circle cx="20.6" cy="7" r="1.6"/></svg>`,
  review: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3.5h11.5a1.5 1.5 0 0 1 1.5 1.5v14a1.5 1.5 0 0 1-1.5 1.5H6Z"/><path d="M6 3.5v17M4.5 7.5h3M4.5 12h3M4.5 16.5h3M10 8h6M10 11.5h6"/></svg>`};
function renderNav(){
  const r = location.hash || "#/";
  const at = (...pre) => pre.some(x => r === x || r.startsWith(x + "/") || r.startsWith(x + "?"));
  const tab = (h, t, on) => `<a href="${h}" class="${on ? "on" : ""}"${on ? ` aria-current="page"` : ""}>${t}</a>`;
  // phones: the three tabs move to a bar along the bottom of the screen (icons + labels, like Instagram); the top keeps logo, bell, account
  let bar = document.getElementById("tabbar"); if (!bar) { bar = document.createElement("nav"); bar.id = "tabbar"; bar.className = "tabbar"; bar.setAttribute("aria-label", "Main"); document.body.appendChild(bar); }
  const tabsHTML = tabOrder().map(k => { const on = at(...TABS[k].on);
    return `<a href="${TABS[k].href()}" class="${on ? "on" : ""}"${on ? ` aria-current="page"` : ""}>${TAB_ICONS[k] || ""}<span>${TABS[k].label}</span></a>`; });
  // the Log button sits between the second and third tab (Instagram's "+")
  tabsHTML.splice(2, 0, `<a href="#/log" class="tb-log${at("#/log") ? " on" : ""}"${at("#/log") ? ` aria-current="page"` : ""}><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="3.5" width="17" height="17" rx="5"/><path d="M12 8v8M8 12h8"/></svg><span>Log</span></a>`);
  // the fifth tab: your profile (your photo, or your initial), or Sign In when signed out
  tabsHTML.push(session ? `<a href="#/me" class="tb-me${at("#/me") ? " on" : ""}"${at("#/me") ? ` aria-current="page"` : ""}><span class="tb-av">${avatarHTML(profile?.avatar_url, profile?.display_name, "tb-av-in")}</span><span>Profile</span></a>`
    : `<a href="#/login" class="tb-me${at("#/login") ? " on" : ""}"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8.5" r="3.8"/><path d="M4.8 20.2a7.2 7.2 0 0 1 14.4 0"/></svg><span>Sign In</span></a>`);
  bar.innerHTML = tabsHTML.join("");
  $("#nav").innerHTML = tabOrder().map(k => tab(TABS[k].href(), TABS[k].label, at(...TABS[k].on)).replace("<a ", `<a data-tab="${k}" `)).join("")
    + (session ? `<button type="button" class="bell${at("#/dm") ? " on" : ""}" id="bell" aria-label="Notifications and messages" aria-haspopup="true"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.6 1.8H4.4Z"/><path d="M10 20.3a2.1 2.1 0 0 0 4 0"/></svg><span class="bell-n" hidden></span></button>` : "")
    ;   // (your profile and Sign In live in the bottom bar now)
  paintBell(); paintDM();
}
function requireAuth(next){
  if (session) return true;
  location.hash = "#/login?next=" + encodeURIComponent(next || "me");
  return false;
}

// ---------- iNaturalist ----------
const cache = new Map();
async function inat(path, params){
  const url = `${INAT}${path}?${new URLSearchParams(params)}`;
  const hit = cache.get(url);
  if (hit && Date.now()-hit.t < 600000) return hit.v;
  const r = await fetch(url, {headers:{Accept:"application/json"}});
  if (!r.ok) throw new Error("iNaturalist returned " + r.status);
  const v = await r.json();
  cache.set(url, {t:Date.now(), v});
  return v;
}
// run fn over items, at most n at a time, keeping their order
async function pool(items, n, fn){
  const out = new Array(items.length); let i = 0;
  await Promise.all(Array.from({length: Math.min(n, items.length)}, async () => { while (i < items.length) { const k = i++; out[k] = await fn(items[k]); } }));
  return out;
}
async function findInatUser(login){
  const u = await inat("/users/autocomplete", {q:login, per_page:10});
  return (u.results||[]).find(x => (x.login||"").toLowerCase() === login.toLowerCase()) || null;
}
function obsParams(L){
  const q = {d1:L.d1, d2:L.d2};
  if (L.taxa?.length) q.taxon_id = L.taxa.map(t=>t.id).join(",");
  if (L.exclude_taxa?.length) q.without_taxon_id = L.exclude_taxa.map(t=>t.id).join(",");
  if (L.place?.id) q.place_id = L.place.id;
  if (L.patch?.lat != null) { q.lat = L.patch.lat; q.lng = L.patch.lng; q.radius = L.patch.radius_km; }
  if (L.research_grade) q.quality_grade = "research"; else q.verifiable = "true";
  q.photos = "true";   // a sighting only counts in a league if it has a photo (Brendan, Dec 27)
  return q;
}
async function loadPlayer(L, member){
  const pl = {key:member.user_id, login:member.inat_login, name:member.display_name || member.inat_login || "Player", icon:null, species:[], error:null};
  if (!pl.login) { pl.error = "Hasn't linked iNaturalist yet"; return pl; }
  try {
    const u = await findInatUser(pl.login);
    if (!u) { pl.error = "iNaturalist user @" + pl.login + " not found"; return pl; }
    pl.icon = u.icon_url || null;
    let page = 1, total = Infinity;
    while ((page-1)*500 < total && page <= 10) {
      const d = await inat("/observations/species_counts", {...obsParams(L), user_id:u.id, per_page:500, page});
      total = d.total_results || 0;
      (d.results||[]).forEach(r => { const t = r.taxon || {};
        pl.species.push({id:t.id, sci:t.name, common:t.preferred_common_name || t.name, obs:t.observations_count,
          photo:t.default_photo && t.default_photo.square_url, n:r.count, anc:t.ancestor_ids || []}); });
      page++;
    }
  } catch(e){ pl.error = "Couldn't reach iNaturalist (" + errMsg(e) + ")"; }
  return pl;
}
const rarityPoints = c => c == null ? 1 : c < 1000 ? 5 : c < 10000 ? 3 : c < 100000 ? 2 : 1;
// dim = the league's variety rule (league_variety.sql): a player's further species from a genus they already have count half
function score(fmt, players, dim){
  const owners = new Map();
  players.forEach(p => p.species.forEach(s => owners.set(s.id, (owners.get(s.id)||0)+1)));
  players.forEach(p => {
    p.species.forEach(s => { s.only = players.length > 1 && owners.get(s.id) === 1; s.pts = rarityPoints(s.obs); s.half = false; });
    if (dim && fmt !== "unique") { const seenG = new Set();   // the rarest species of each genus counts in full, the rest half
      p.species.slice().sort((a, b) => b.pts - a.pts || a.id - b.id).forEach(s => { const g = String(s.sci || "").split(" ")[0]; if (seenG.has(g)) { s.half = true; s.pts = s.pts / 2; } else seenG.add(g); }); }
    p.onlyCount = p.species.filter(s=>s.only).length;
    p.points = p.species.reduce((a,s)=>a+s.pts,0);
    p.score = fmt==="rarity" ? p.points : fmt==="unique" ? p.onlyCount : dim ? p.species.reduce((a,s)=>a+(s.half?.5:1),0) : p.species.length;
  });
  return players.slice().sort((a,b)=>(!!a.error-!!b.error)||(b.score-a.score)||(b.species.length-a.species.length)||a.name.localeCompare(b.name));
}

// ---------- Connect with iNaturalist (verified link) ----------
// Switched off until Brendan sets INAT_APP_ID in Vercel (api/inat.js reports it) and runs inat_verify.sql.
// Flow: iNaturalist sign-in page (PKCE, no secret in the browser) → /auth/inaturalist → api/inat.js swaps the code for a token →
// the database itself asks iNaturalist whose token it is (verify_inat) and marks the profile verified.
const verifiedMark = `<span class="verified" title="Confirmed by signing in to iNaturalist">✓ Verified</span>`;
let inatAppP = null;
const inatApp = () => inatAppP || (inatAppP = fetch("/api/inat").then(r => r.ok ? r.json() : {}).then(d => d.app_id || null).catch(() => null));
const b64url = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
async function startInat(next){
  const id = await inatApp(); if (!id) return toast("Connecting with iNaturalist isn't switched on yet");
  const verifier = b64url(crypto.getRandomValues(new Uint8Array(48))), state = b64url(crypto.getRandomValues(new Uint8Array(16)));
  const challenge = b64url(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)));
  sessionStorage.setItem("kw:inat", JSON.stringify({verifier, state, next}));
  location.href = "https://www.inaturalist.org/oauth/authorize?" + new URLSearchParams({client_id: id, redirect_uri: location.origin + "/auth/inaturalist",
    response_type: "code", scope: "login", code_challenge: challenge, code_challenge_method: "S256", state});
}
async function finishInat(q){
  let saved = null; try { saved = JSON.parse(sessionStorage.getItem("kw:inat") || "null"); } catch(e) {}
  sessionStorage.removeItem("kw:inat");
  const go = h => { location.hash = "#/" + (h || "me"); };
  if (q.get("error")) { toast("iNaturalist sign-in was cancelled"); return go(saved?.next); }
  if (!saved || q.get("state") !== saved.state || !q.get("code")) { toast("That iNaturalist sign-in didn't match. Try again from Your Profile."); return go("me"); }
  if (!session) { toast("Sign in to kwero first, then connect iNaturalist"); return go("login?next=me"); }
  toast("Checking with iNaturalist…");
  try {
    const r = await fetch("/api/inat", {method: "POST", headers: {"Content-Type": "application/json"},
      body: JSON.stringify({code: q.get("code"), verifier: saved.verifier, redirect_uri: location.origin + "/auth/inaturalist"})});
    const d = await r.json().catch(() => ({}));
    if (!r.ok || !d.access_token) throw new Error(d.error || "iNaturalist didn't accept the sign-in");
    const { data, error } = await sb.rpc("verify_inat", {p_token: d.access_token});
    if (error) throw new Error(/verify_inat/.test(error.message) ? "Verification isn't switched on yet (run inat_verify.sql in Supabase)." : error.message);
    await loadProfile(); renderNav(); toast("Connected: @" + (data?.login || profile?.inat_login) + " on iNaturalist ✓");
  } catch(e) { toast(errMsg(e)); }
  go(saved.next);
}

// ---------- Views ----------
// "← Label" link at the top of a page. hist: go back to the page you came from (if you came from inside kwero), else to href
const backLink = (href, label, hist) => `<a class="eyebrow back" href="${href}"${hist ? " data-back" : ""}>← ${label}</a>`;
function viewSetup(){
  view.innerHTML = `<div class="card"><h2>Almost There</h2><p>kwero isn't connected to its database yet. Add the Supabase project URL and publishable key to <code>config.js</code>.</p></div>`;
}

function viewHome(){
  view.innerHTML = `
  <section class="hero">
    <div class="eyebrow">Friendly competition, outdoors</div>
    <h1>Make Nature a Game With Your Friends.</h1>
    <p>kwero (from Latin <i>quaero</i>, “I seek”) is a game for anyone who likes noticing nature. Start a league with friends, watch the standings change as everyone finds new species, grow a tree of everything you've seen, and share your best finds.</p>
    <div class="row-wrap">${session ? `<a class="btn primary" href="#/new">Start a League</a>` : `<a class="btn primary" href="#/login?mode=signup&next=me">Create a Free Account</a>`}<a class="btn" href="#/explore">Public Leagues</a></div>
  </section>
  <section class="grid home-three">
    <div class="feature"><h3>Leagues</h3><p>Pick what counts (all birds, just warblers, mushrooms, anything), a place and a date range. Invite your group chat and race.</p></div>
    <div class="feature"><h3>Your Tree</h3><p>Every species you find becomes a leaf on one living tree of life, with your own photo on it.</p></div>
    <div class="feature"><h3>Peer Review</h3><p>A feed of finds from people you follow. Chirp at a good one, comment, or send a message.</p></div>
  </section>
  <section class="card home-tree"><div class="eyebrow">Your tree of life</div><h2>Every New Species Grows a Leaf</h2>
    <p class="muted" style="margin:0;max-width:62ch">kwero draws everything you've found as one living tree. Each species is a leaf with your own photo on it, set where it belongs on the tree of life. Find a new family and a new branch grows, and every first find is stamped <b>New Leaf</b> in your journal.</p>
    <div><a class="btn primary" href="${session ? "#/tree" : "#/login?next=tree"}">See Your Tree</a></div></section>
  <section class="card">
    <h2>How It Works</h2>
    <ol class="steps">
      <li><b>Make a free kwero account.</b> It's your home base: your profile, who you follow, your messages and your leagues.</li>
      <li><b>Link iNaturalist.</b> For now, kwero reads your sightings from <a href="https://www.inaturalist.org" target="_blank" rel="noopener">iNaturalist</a>, a free nature app where a community helps confirm what you found. Already on it? Your past sightings count right away. New to it? <a href="https://www.inaturalist.org/signup" target="_blank" rel="noopener">Joining</a> takes a minute, and then you snap a photo and upload it like normal.</li>
      <li><b>Create or join a league.</b> Public leagues are open to anyone; private ones join by invite link, with an optional password.</li>
      <li><b>Compete and share.</b> Standings update as new finds come in from iNaturalist, usually within minutes.</li>
    </ol>
  </section>
  <section class="grid">
    ${Object.values(FORMATS).map(f=>`<div class="feature"><h3>${f.label}</h3><p>${f.blurb}</p></div>`).join("")}
  </section>
  <section class="card">
    <h2>What Can Count</h2>
    <p class="muted" style="margin:0">Anything in iNaturalist's tree of life. Mix and match groups, leave some out, and limit to a place.</p>
    <div class="row-wrap">${["All birds","Warblers","Owls + hawks","Fish","Oaks","Mushrooms","Butterflies","Birds, minus gulls","Anything in Massachusetts"].map(x=>`<span class="chip">${x}</span>`).join("")}</div>
  </section>`;
}

function viewLogin(params){
  const next = params.get("next") || "me";
  if (session) { location.hash = "#/" + next; return; }
  let mode = params.get("mode") === "signup" ? "signup" : "signin";
  const draw = () => {
    view.innerHTML = `<div class="card" style="max-width:440px;width:100%;margin:24px auto 0">
      <h2>${mode==="signin" ? "Sign In" : "Create Your Account"}</h2>
      <form id="authForm">
        <label for="a-email">Email<input id="a-email" type="email" autocomplete="email" required></label>
        <label for="a-pass">Password<input id="a-pass" type="password" minlength="6" autocomplete="${mode==="signin"?"current-password":"new-password"}" required></label>
        ${mode==="signup" ? `<label class="check" for="a-age"><input id="a-age" type="checkbox" required> <span>I'm 13 or older and agree to the <a href="#/terms" target="_blank">Terms</a> and <a href="#/privacy" target="_blank">Privacy Policy</a></span></label>` : ""}
        <div class="err" id="a-err" hidden></div>
        <button class="btn primary" type="submit">${mode==="signin" ? "Sign In" : "Create Account"}</button>
      </form>
      <p class="muted" style="margin:0">${mode==="signin" ? "New here?" : "Already have an account?"} <a href="#" id="a-switch">${mode==="signin" ? "Create an account" : "Sign in"}</a></p>
    </div>`;
    $("#a-switch").onclick = e => { e.preventDefault(); mode = mode==="signin" ? "signup" : "signin"; draw(); };
    $("#authForm").onsubmit = async e => {
      e.preventDefault();
      const email = $("#a-email").value.trim(), password = $("#a-pass").value, err = $("#a-err");
      err.hidden = true; err.className = "err";
      const fn = mode==="signin" ? sb.auth.signInWithPassword({email,password}) : sb.auth.signUp({email,password,options:{emailRedirectTo: location.origin + location.pathname + "#/me"}});
      const { data, error } = await fn;
      if (error) { err.textContent = error.message; err.hidden = false; return; }
      if (mode==="signup" && !data.session) { err.className = "hint"; err.textContent = "Check your email to confirm your account, then sign in."; err.hidden = false; return; }
      session = data.session; await loadProfile();
      location.hash = (profile && profile.inat_login) ? "#/" + next : "#/welcome?next=" + encodeURIComponent(next);   // new here: the welcome steps
    };
  };
  draw();
}

// a person's photo: the one they added to kwero, else their iNaturalist photo, else their initial
// How the photo sits in its frame: zoom (1 = the whole photo just fills the frame) and the point it's centred on (x, y in %).
// Kept in the photo link's #fragment (e.g. …jpg?v=1#z=1.6&x=42&y=30), so adjusting needs no new upload and no new database column.
const photoFit = url => { const h = String(url || "").split("#")[1] || "", q = new URLSearchParams(h), n = (k, d, lo, hi) => { const v = parseFloat(q.get(k)); return isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d; };
  return h ? {z: n("z", 1, 1, 5), x: n("x", 50, 0, 100), y: n("y", 50, 0, 100)} : null; };
const withFit = (url, f) => String(url).split("#")[0] + `#z=${f.z.toFixed(2)}&x=${f.x.toFixed(1)}&y=${f.y.toFixed(1)}`;
const fitStyle = f => `object-position:${f.x.toFixed(1)}% ${f.y.toFixed(1)}%;transform:scale(${f.z.toFixed(3)});transform-origin:${f.x.toFixed(1)}% ${f.y.toFixed(1)}%`;
// a person's photo (theirs on kwero, else their iNaturalist one, else their initial), framed the way they set it
const avatarHTML = (url, name, cls = "avatar") => { const m = "", c = cls, fit = photoFit(url);
  const el = url && fit ? `<span class="${c} av-box"${m}><img class="av-img" alt="" src="${esc(String(url).split("#")[0])}" style="${fitStyle(fit)}"></span>`
    : url ? `<img class="${c}" alt="" src="${esc(url)}"${m}>` : `<span class="${c}"${m}>${esc(((name || "?").trim()[0] || "?").toUpperCase())}</span>`;
  return el; };
// shrink a chosen picture to at most 900px on its long side (the whole photo is kept, so you can zoom out to all of it later)
async function fitJpeg(file, S = 900){
  const url = URL.createObjectURL(file); try { const im = await loadImg(url, false), k = Math.min(1, S / Math.max(im.naturalWidth, im.naturalHeight)), c = document.createElement("canvas");
    c.width = Math.round(im.naturalWidth * k); c.height = Math.round(im.naturalHeight * k); c.getContext("2d").drawImage(im, 0, 0, c.width, c.height);
    return await new Promise(ok => c.toBlob(ok, "image/jpeg", .86)); } finally { URL.revokeObjectURL(url); }
}
const isActive = L => !L.d2 || L.d2 >= today();
async function myLeagues(){
  const { data: rows, error } = await sb.from("league_members").select("league:leagues(*)").eq("user_id", session.user.id);
  if (error) throw error;
  return (rows || []).map(r => r.league).filter(Boolean).sort((a, b) => b.created_at.localeCompare(a.created_at));
}

// ---- The profile is the journal's cover (Dec 30): the leather cover carries the person (photo, embroidered name, @username, bio,
// followers · following) with their buttons on the right, and below it their tree of life stitched into the leather in off-white
// thread: every limb as a running stitch, every species a little loop (or a dot on big trees). Tap the cover to open the journal.
// the name, embroidered into the leather (long names are squeezed to fit)
const embName = nm => `<svg class="jb-emb pc-name" viewBox="0 0 380 66" role="img" aria-label="${esc(nm)}"><defs><pattern id="emb-th" width="3.2" height="3.2" patternUnits="userSpaceOnUse" patternTransform="rotate(38)"><rect width="3.2" height="3.2" fill="#f1dcaa"/><rect width="1.1" height="3.2" fill="#c7a466"/></pattern></defs>${["emb-sh", "emb-fill", "emb-st"].map(c => `<text class="${c}" x="4" y="50" text-anchor="start"${nm.length > 13 ? ` textLength="370" lengthAdjust="spacingAndGlyphs"` : ""}>${esc(nm)}</text>`).join("")}</svg>`;
function coverHTML(o){
  o = o || {}; const nm = String(o.title || "");
  const art = o.stitch === undefined ? `<p class="pc-wait">Stitching the tree…</p>` : o.stitch || `<p class="pc-wait">No sightings yet. The tree is stitched as they come in.</p>`;
  const see = "";   // ("See the tree" is the leaf button right after the name: mountBook's drawSee)
  return `<div class="jb-cover pc${o.locked ? " locked" : ""}"${o.locked ? "" : ` role="button" tabindex="0" aria-label="Open the journal"`}>
    <span class="jb-band" aria-hidden="true"></span>
    <div class="pc-top">
      <div class="pc-id"><div class="pc-av">${avatarHTML(o.avatar || null, nm, "avatar")}</div>
        <div class="pc-txt"><div class="pc-nm">${embName(nm)}</div>${o.sub ? `<small class="pc-at">${esc(o.sub)}</small>` : ""}${o.bio ? `<p class="pc-bio">${esc(o.bio)}</p>` : ""}<span class="pc-counts">${o.counts || ""}</span></div></div>
      <div class="pc-acts">${o.acts ? o.acts() : ""}</div>
    </div>
    <div class="pc-tree"><div class="pc-art">${art}</div>${o.locked ? `<p class="jb-lock pc-lock">${esc(o.locked)}</p>` : see}</div>
  </div>`;
}
// someone's tree, sketched in thread: drawn once off-screen by the real tree code, then only its limbs and leaf spots are kept
// (remembered on this device for 6 hours; uses the tree data this browser already keeps)
async function stitchTree(login){
  const key = "fd.stitch.v4:" + String(login).toLowerCase(), hit = store.get(key);
  if (hit && hit.svg != null && Date.now() - hit.t < 6 * 36e5) return hit.svg;
  let species = null; const lk = "life:" + String(login).toLowerCase();
  try { if (await txDB()) { const c = (await txGet([lk]))[lk]; if (c && Array.isArray(c.species)) species = c.species; } } catch(e) {}
  if (!species) { const d = await lifeList(login, false); if (!d) return ""; species = d.species; }
  if (!species.length) { store.set(key, {t: Date.now(), svg: ""}); return ""; }
  const details = await taxonDetails(species.map(s => s.id)), tree = buildTree(species, details);
  const host = document.createElement("div"); host.style.cssText = "position:fixed;left:-12000px;top:0;width:600px;visibility:hidden;pointer-events:none";
  document.body.appendChild(host); let svg = "";
  try { treeViz(host, tree, {isNew: () => false, photoOf: () => null, colorOf: () => "#888", onLeaf: () => {}});
    const src = host.querySelector("svg.tv-svg"), g = src && src.querySelector(":scope > g"); if (!src || !g) return "";
    const f = v => (+v).toFixed(1), bb = [".tv-out", ".tv-leaves"].map(c => { try { return src.querySelector(c).getBBox(); } catch(e) { return null; } }).filter(b => b && b.width);
    if (!bb.length) return "";
    const x0 = Math.min(...bb.map(b => b.x)), y0 = Math.min(...bb.map(b => b.y)), x1 = Math.max(...bb.map(b => b.x + b.width)), y1 = Math.max(...bb.map(b => b.y + b.height)), pad = (x1 - x0) * .03;
    const vb = [x0 - pad, y0 - pad, x1 - x0 + 2 * pad, y1 - y0 + 2 * pad].map(f).join(" ");   // (just the tree, so it fills the cover)
    const limbs = [...src.querySelectorAll(".tv-out path")].map(p => `<path d="${p.getAttribute("d")}"/>`).join("");
    const ground = [...src.querySelectorAll(".tv-barkline > path:not([data-s]):not(.tv-trunkbark)")].map(p => `<path d="${p.getAttribute("d")}"/>`).join("");
    // leaves: the tree page's own leaf shapes, sizes and places, outlined in green thread (open inside: the leather shows through)
    const leafD = src.querySelector("#tv-leaf path")?.getAttribute("d") || "", leafEls = [...src.querySelectorAll(".tv-leaf")], step = Math.max(1, Math.ceil(leafEls.length / 1500));
    const leaves = leafD ? leafEls.filter((l, i) => !(i % step)).map(l => `<path d="${leafD}" transform="${l.getAttribute("transform")}"/>`).join("") : "";
    // one tree, not a pile of pieces: the limbs' outlines are stitched only where they face the leather (a mask made of the limbs
    // themselves hides every seam inside the tree), and the thread wobbles a little, like hand stitching
    const [vx, vy, vw, vh] = vb.split(" ").map(Number), id = "st" + Math.abs([...String(login)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) | 0, 7)).toString(36);
    svg = `<svg class="pc-stitch" viewBox="${vb}" preserveAspectRatio="xMidYMax meet" role="img" aria-label="Their tree of life, stitched"><defs>
      <mask id="${id}m" maskUnits="userSpaceOnUse" x="${f(vx - vw)}" y="${f(vy - vh)}" width="${f(vw * 3)}" height="${f(vh * 3)}"><rect x="${f(vx - vw)}" y="${f(vy - vh)}" width="${f(vw * 3)}" height="${f(vh * 3)}" fill="#fff"/><g fill="#000" stroke="none">${limbs}${leaves}</g></mask>
      <filter id="${id}w" x="-5%" y="-5%" width="110%" height="110%"><feTurbulence type="fractalNoise" baseFrequency="${(11 / vw).toFixed(4)}" numOctaves="3" seed="7"/><feDisplacementMap in="SourceGraphic" scale="${f(vw * .009)}" xChannelSelector="R" yChannelSelector="G"/></filter></defs>
      <g filter="url(#${id}w)"><g class="st-limb" mask="url(#${id}m)">${limbs}</g><g class="st-ground">${ground}</g><g class="st-leaf">${leaves}</g></g></svg>`;
  } catch(e) { svg = ""; } finally { host.remove(); }
  try { store.set(key, {t: Date.now(), svg}); } catch(e) {}
  return svg;
}
// a profile's journal: closed on its cover until tapped; then it opens on the newest entry, laid out exactly like Peer Review
// The journal's Index: every one of someone's sightings with a photo (newest 2,000), A–Z by species, with a search box
// (species, scientific name, place or date). Each row opens that sighting's journal entry. Remembered for 6 hours.
async function journalIndex(panel, login){
  if (panel.dataset.ready) { panel.querySelector(".ji-q")?.focus({preventScroll: true}); return; }
  panel.dataset.ready = 1;
  panel.innerHTML = `<div class="gl-head"><h3 class="gl-title">Glossary</h3></div>
    <label class="gl-search"><span aria-hidden="true">⌕</span><input class="ji-q" type="search" placeholder="Look up a species, scientific name, place or date…" aria-label="Search the glossary" autocomplete="off"></label><p class="hint ji-n">Loading the glossary…</p><div class="ji-list"></div>`;
  const key = "fd.jindex.v2:" + login.toLowerCase(), hit = store.get(key); let rows = hit && Date.now() - hit.t < 6 * 36e5 ? hit.r : null;
  if (!rows) { rows = [];
    try { for (let page = 1, total = Infinity; (page - 1) * 200 < total && page <= 10; page++) {
        // (the same list, in the same order, as the journal's pages: row i of this list is journal page total − i)
        const j = await inat("/observations", {user_id: login, photos: "true", verifiable: "true", order_by: "observed_on", order: "desc", per_page: 200, page});
        total = j.total_results || 0;
        (j.results || []).forEach(x => rows.push([x.id, cap(x.taxon?.preferred_common_name || x.taxon?.name || "Unknown"), x.taxon?.preferred_common_name ? x.taxon.name : "", x.observed_on || "", townState(where(x.place_guess || "")), rows.length]));
        const n = panel.querySelector(".ji-n"); if (n) n.textContent = `Loading the glossary… ${rows.length.toLocaleString()} of ${total.toLocaleString()}`;
        if (page * 200 < total) await sleep(1000); }
      store.set(key, {t: Date.now(), r: rows}); } catch(e) {} }
  if (!document.body.contains(panel)) return;
  const norm = s => String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  rows.sort((a, b) => a[1].localeCompare(b[1], undefined, {sensitivity: "base"}) || String(b[3]).localeCompare(String(a[3])));
  const day = d => d ? new Date(d + "T12:00:00").toLocaleDateString(undefined, {day: "numeric", month: "short", year: "numeric"}) : "";
  let html = "", last = null;
  rows.forEach(([id, nm, sci, d, pl, ix]) => { const L = /[a-z]/i.test(nm[0]) ? nm[0].toUpperCase() : "#"; if (L !== last) { html += `<h4 class="ji-l">${L}</h4>`; last = L; }
    html += `<a class="ji-row" href="#/post/${id}" data-i="${ix}" data-q="${esc(norm([nm, sci, pl, day(d), d].join(" ")))}"><b>${esc(nm)}</b>${sci ? `<i>${esc(sci)}</i>` : ""}<span>${esc([day(d), pl].filter(Boolean).join(" · "))}</span></a>`; });
  const list = panel.querySelector(".ji-list"), n = panel.querySelector(".ji-n"), qi = panel.querySelector(".ji-q");
  list.innerHTML = html || `<p class="muted">No sightings with photos yet.</p>`;
  const count = () => { const v = norm(qi.value.trim()); let k = 0;
    list.querySelectorAll(".ji-row").forEach(a => { const on = !v || a.dataset.q.includes(v); a.hidden = !on; if (on) k++; });
    list.querySelectorAll(".ji-l").forEach(h => { let x = h.nextElementSibling, any = false; while (x && !x.matches(".ji-l")) { if (!x.hidden) any = true; x = x.nextElementSibling; } h.hidden = !any; });
    n.textContent = v ? `${k.toLocaleString()} of ${rows.length.toLocaleString()} sightings` : `${rows.length.toLocaleString()} sightings with photos${rows.length >= 2000 ? " (the newest 2,000)" : ""}`; };
  qi.oninput = count; count(); qi.focus({preventScroll: true});
}
// The journal's Gallery: every photo from someone's sightings (newest first, up to 4 a sighting, newest 2,000 sightings),
// three across like Instagram. Tapping a photo shows it big (mountBook's lightbox); the list is kept for this visit.
const galCache = new Map();
async function journalGallery(panel, login){
  if (panel.dataset.ready) return; panel.dataset.ready = 1;
  panel.innerHTML = `<div class="gl-head"><h3 class="gl-title">Gallery</h3></div><p class="hint ji-n">Loading the gallery…</p><div class="gal-grid"></div>`;
  const grid = panel.querySelector(".gal-grid"), n = panel.querySelector(".ji-n"), items = panel._items = [];
  const add = list => { let h = ""; list.forEach(it => { h += `<button class="gal-t" type="button" data-k="${it.k}" aria-label="${esc(it.n)}"><img loading="lazy" alt="" src="${esc(it.s)}"></button>`; }); grid.insertAdjacentHTML("beforeend", h); };
  const key = login.toLowerCase(), hit = galCache.get(key);
  if (hit && Date.now() - hit.t < 6 * 36e5) { hit.items.forEach(it => items.push(it)); add(items); }
  else { let obs = 0, total = 0;
    try { for (let page = 1; page === 1 || ((page - 1) * 200 < total && page <= 10); page++) {
        // (the same sightings, in the same order, as the journal's pages: sighting i here is journal page total − i)
        const j = await inat("/observations", {user_id: login, photos: "true", verifiable: "true", order_by: "observed_on", order: "desc", per_page: 200, page});
        total = j.total_results || 0; const fresh = [];
        (j.results || []).forEach(x => { const ix = obs++, nm = cap(x.taxon?.preferred_common_name || x.taxon?.name || "Unknown");
          (x.photos || []).slice(0, 4).forEach(p => { if (!p.url) return; const u = String(p.url);
            const it = {k: items.length, id: x.id, ix, n: nm, d: x.observed_on || "", s: u.replace("/square.", "/small."), b: u.replace("/square.", "/large.")}; items.push(it); fresh.push(it); }); });
        if (!document.body.contains(panel)) return;
        add(fresh); n.textContent = `Loading the gallery… ${obs.toLocaleString()} of ${total.toLocaleString()} sightings`;
        if (page * 200 < total && page < 10) await sleep(1000); }
      galCache.set(key, {t: Date.now(), items: items.slice()}); } catch(e) {} }
  if (!document.body.contains(panel)) return;
  n.textContent = items.length ? `${items.length.toLocaleString()} photo${items.length === 1 ? "" : "s"}` : "";
  if (!items.length) grid.outerHTML = `<p class="muted">No photos yet.</p>`;
}
// where a sighting sits in someone's journal (0 = the newest page), counted the way the journal orders its pages
async function entryIndex(login, id){ try {
  const ob = (await inat("/observations/" + id, {})).results?.[0], day = ob && String(ob.observed_on || "").slice(0, 10); if (!day) return null;
  const base = {user_id: login, photos: "true", verifiable: "true"}, nx = new Date(day + "T12:00:00Z"); nx.setUTCDate(nx.getUTCDate() + 1);
  const [after, same] = await Promise.all([inat("/observations", {...base, d1: nx.toISOString().slice(0, 10), per_page: 0}), inat("/observations", {...base, observed_on: day, order_by: "observed_on", order: "desc", per_page: 200})]);
  const i = (same.results || []).findIndex(r => r.id === id); return i < 0 ? null : (after.total_results || 0) + i; } catch(e) { return null; } }
function mountBook(box, o){
  // the closed cover is exactly the size of a journal page: the page size is measured when the journal opens and remembered
  const JBK = "fd.jbpage.v2", sizeCover = () => { const cv = box.querySelector(".jb-cover:not(.edit)"); if (!cv) return;
    // (remembered per page width; before a journal has been opened at this width, estimated from the usual page: about 0.7 × width + 300px)
    const m = store.get(JBK) || {}, W = Math.round(cv.getBoundingClientRect().width); if (!W) return;
    cv.style.height = (m[W] || Math.round(0.703 * W + 302)) + "px"; };
  const paintArt = () => { const el = box.querySelector(".pc-tree"); if (!el || o.stitch === undefined) return; const t = document.createElement("div"); t.innerHTML = coverHTML(o); el.replaceWith(t.querySelector(".pc-tree")); };
  // the embroidered name's picture is cut to the name itself, so the tree's leaf button sits right after the last letter
  const fitName = () => { const s = box.querySelector(".jb-cover .pc-name"), t = s && s.querySelector(".emb-fill"); if (!t) return;
    const nmW = s.parentElement.getBoundingClientRect().width; let w = 0; try { w = t.getBBox().width; } catch(e) {}
    if (!nmW || !w) return; const vw = Math.min(380, w + 12), room = nmW - (s.parentElement.querySelector(".pc-leaf") ? 38 : 0);
    s.setAttribute("viewBox", `0 0 ${vw.toFixed(1)} 66`); s.style.width = Math.min(Math.min(nmW, 280) * vw / 380, room).toFixed(1) + "px"; };
  const drawSee = () => { const n = box.querySelector(".jb-cover .pc-nm"); if (!n) return; n.querySelector(".pc-leaf")?.remove();
    if (!o.locked && o.treeHref && o.stitch !== "") n.insertAdjacentHTML("beforeend", `<a class="pc-leaf" href="${o.treeHref}" title="See the tree" aria-label="See the tree">${leafIcon}</a>`); };
  if (o.login && o.stitch === undefined) stitchTree(o.login).then(svg => { o.stitch = svg || ""; if (document.body.contains(box) && !box.classList.contains("open")) { paintArt(); drawSee(); } }, () => { o.stitch = ""; paintArt(); drawSee(); });
  const shut = () => { box.className = "jbook pbook"; box.innerHTML = coverHTML(o); sizeCover(); drawSee(); fitName();
    stage = null; stageReady = false; wantOpen = false; clearTimeout(prepT); prepT = setTimeout(prepare, 250); };   // start building the newest page right away
  window.addEventListener("resize", () => { if (document.body.contains(box)) { sizeCover(); fitName(); } });
  // the Glossary is the back of the journal: it takes the pages' place (and the button turns back to the pages)
  // the Gallery is the journal's photo album, shown the same way (mode: null = the pages, "gloss" or "gal")
  const side = mode => { const gp = box.querySelector(".jb-index:not(.jb-gal-p)"), ga = box.querySelector(".jb-gal-p"), j = box.querySelector(".journal"), bi = box.querySelector(".jb-idx"), bg = box.querySelector(".jb-gal"); if (!gp || !bi) return;
    // (both are exactly the size of a journal page; what doesn't fit scrolls inside the page)
    const shEl = box.querySelector(".journal .sheet"), ph = shEl && j && !j.hidden ? shEl.getBoundingClientRect().height : 0; if (ph) box._pageH = ph;
    gp.hidden = mode !== "gloss"; if (ga) ga.hidden = mode !== "gal"; if (j) j.hidden = !!mode;
    bi.setAttribute("aria-expanded", mode === "gloss"); bi.textContent = mode === "gloss" ? "‹ Back to the Pages" : "Glossary"; bi.hidden = mode === "gal";
    if (bg) { bg.setAttribute("aria-expanded", mode === "gal"); bg.textContent = mode === "gal" ? "‹ Back to the Pages" : "Gallery"; bg.hidden = mode === "gloss"; }
    const bar = bi.closest(".jb-bar"), sh = box.querySelector(".journal .sheet"); if (!mode) { if (sh) { sh.prepend(bar); sh.classList.add("has-bar"); } else box.prepend(bar); return; }
    const p = mode === "gal" ? ga : gp; p.style.height = box._pageH ? Math.round(box._pageH) + "px" : ""; if (mode === "gal") journalGallery(ga, o.login); else journalIndex(gp, o.login);
    p.prepend(bar); if (box.getBoundingClientRect().top < 0) box.scrollIntoView({block: "start"}); };   // (after the panel has drawn itself)
  const glossary = on => side(on ? "gloss" : null);
  // a gallery photo, big: ‹ › (or the arrow keys) step through the photos, × / Esc / the dark background close it,
  // and "Journal page ›" closes it and turns the journal to that sighting's page
  let lb = null;
  const lbClose = () => { if (lb) { lb.remove(); lb = null; document.removeEventListener("keydown", lbKey); } };
  const lbKey = e => { if (e.key === "Escape") lbClose(); else if (e.key === "ArrowLeft") lbShow(lb._k - 1); else if (e.key === "ArrowRight") lbShow(lb._k + 1); };
  const lbShow = k => { const items = box.querySelector(".jb-gal-p")?._items || []; if (!items.length) return; k = (k + items.length) % items.length; const it = items[k];
    if (!lb) { lb = document.createElement("div"); lb.className = "gal-lb"; lb.setAttribute("role", "dialog"); lb.setAttribute("aria-label", "Photo");
      lb.innerHTML = `<button class="gal-x" type="button" aria-label="Close">×</button><button class="gal-nav gal-prev" type="button" aria-label="Previous photo">‹</button><figure class="gal-fig"><img alt=""><figcaption><span class="gal-cap"></span><a class="gal-go" href="#">Journal page ›</a></figcaption></figure><button class="gal-nav gal-next" type="button" aria-label="Next photo">›</button>`;
      lb.addEventListener("click", e => { const t = e.target;
        if (t.closest(".gal-prev")) return lbShow(lb._k - 1); if (t.closest(".gal-next")) return lbShow(lb._k + 1);
        const go = t.closest(".gal-go"); if (go) { const cur = items[lb._k] || (box.querySelector(".jb-gal-p")?._items || [])[lb._k];
          if (cur && J && J.pages()) { e.preventDefault(); lbClose(); side(null); J.go(Math.max(1, J.pages() - cur.ix)); if (box.getBoundingClientRect().top < 0) box.scrollIntoView({block: "start"}); } else lbClose(); return; }
        if (t.closest(".gal-x") || !t.closest(".gal-fig")) lbClose(); });
      document.body.appendChild(lb); document.addEventListener("keydown", lbKey); }
    lb._k = k; const img = lb.querySelector("img"); img.src = it.b; img.alt = it.n;
    lb.querySelector(".gal-cap").innerHTML = `<b>${esc(it.n)}</b>${it.d ? ` · ${esc(new Date(it.d + "T12:00:00").toLocaleDateString(undefined, {day: "numeric", month: "short", year: "numeric"}))}` : ""}`;
    lb.querySelector(".gal-go").href = "#/post/" + it.id; };
  window.addEventListener("hashchange", lbClose);
  let J = null;   // the open journal (turn to a page with J.go)
  // The newest page is built ahead of time, out of sight behind the cover, as soon as the cover shows. Tapping the cover then
  // opens the journal at once (or the moment the page is ready, if it's still loading). No blank page, no screen jump.
  let stage = null, stageReady = false, wantOpen = false, prepT = 0;
  const swap = () => { const st = stage; if (!st || !document.body.contains(st)) return; stage = null; stageReady = false; wantOpen = false;
    box.className = "jbook open"; box.replaceChildren(...st.childNodes);
    setTimeout(() => { const sh = box.querySelector(".journal .sheet"); if (!sh) return; const r = sh.getBoundingClientRect(); if (r.width && r.height) { const m = store.get(JBK) || {}; m[Math.round(r.width)] = Math.round(r.height); store.set(JBK, m); } }, 900); };
  const prepare = () => { clearTimeout(prepT); if (o.locked || stage || box.classList.contains("open") || !document.body.contains(box) || !box.querySelector(".jb-cover:not(.edit)")) return;
    const st = stage = document.createElement("div"); st.className = "jb-stage";
    st.innerHTML = `<div class="jb-bar"><button class="btn small jb-close" type="button">‹ Close Journal</button><button class="btn small jb-gal" type="button" aria-expanded="false">Gallery</button><button class="btn small jb-idx" type="button" aria-expanded="false">Glossary</button></div><div class="jb-index jb-gloss" hidden></div><div class="jb-index jb-gloss jb-gal-p" hidden></div><section class="feed-col journal"></section>`;
    box.appendChild(st);
    let waiting = false;
    const isReady = () => { if (stage !== st) return; stageReady = true; if (wantOpen) swap(); };
    const ready = async () => { if (waiting) return; waiting = true; mo.disconnect();
      const imgs = [...st.querySelectorAll(".e-photo img")].filter(i => !i.complete);
      await Promise.race([Promise.all(imgs.map(i => new Promise(r => { i.addEventListener("load", r, {once: true}); i.addEventListener("error", r, {once: true}); }))), sleep(2500)]);
      isReady(); };
    const mo = new MutationObserver(() => { const e = st.querySelector(".s-end"); if (st.querySelector(".journal .sheet") || (e && e.textContent && e.textContent !== "Loading…")) ready(); });
    mo.observe(st, {childList: true, subtree: true, characterData: true});
    setTimeout(() => { mo.disconnect(); isReady(); }, 15000);
    J = mountJournal(st.querySelector(".journal"), {head: st.querySelector(".jb-bar"), logins: [o.login], since: null, paged: 1, sheets: true, editable: !!o.editable, names: o.names,
      end: seen => seen ? "That's every sighting with a photo." : "No sightings with photos yet."}); };
  const open = () => { if (o.locked) return; wantOpen = true; if (!stage) prepare(); if (stageReady) swap(); };
  box.addEventListener("click", e => { const t = e.target;
    // a glossary row turns the journal to that sighting's page (instead of opening it on its own page)
    const row = t.closest(".jb-index .ji-row"); if (row && row.dataset.i != null && J && J.pages()) { e.preventDefault();
      glossary(false); J.go(Math.max(1, J.pages() - +row.dataset.i)); if (box.getBoundingClientRect().top < 0) box.scrollIntoView({block: "start"}); return; }
    if (t.closest(".jb-idx")) { side(box.querySelector(".jb-index:not(.jb-gal-p)").hidden ? "gloss" : null); return; }
    if (t.closest(".jb-gal")) { side(box.querySelector(".jb-gal-p").hidden ? "gal" : null); return; }
    const tile = t.closest(".gal-t"); if (tile) { lbShow(+tile.dataset.k); return; }
    if (t.closest(".jb-close")) { lbClose(); shut(); if (box.getBoundingClientRect().top < 0) box.scrollIntoView({block: "start"}); return; }
    if (t.closest(".pc-acts, .pc-see, .pc-counts a, a, button, input")) return;   // (the buttons and links on the cover do their own thing)
    if (t.closest(".jb-cover")) open(); });
  box.addEventListener("keydown", e => { if ((e.key === "Enter" || e.key === " ") && e.target.matches && e.target.matches(".jb-cover")) { e.preventDefault(); open(); } });
  // double-tap the far left of an open page to flip back, the far right to flip forward (the middle still double-taps to chirp)
  box.addEventListener("dblclick", e => { if (!J || !box.classList.contains("open")) return; const sh = e.target.closest(".journal .sheet"); if (!sh) return;
    const r = sh.getBoundingClientRect(), x = (e.clientX - r.left) / r.width, d = x < .2 ? -1 : x > .8 ? 1 : 0; if (!d) return;
    e.preventDefault(); e.stopPropagation(); window.getSelection()?.removeAllRanges(); J.turn(d); }, true);
  shut();
  // open the journal at one sighting's page (from a map pin's Journal Entry); false if it isn't in this journal or it's locked
  const openAt = async id => { if (o.locked) return false; const ix = await entryIndex(o.login, id); if (ix == null || o.locked || !document.body.contains(box)) return false;
    open(); for (let i = 0; i < 150 && !(box.classList.contains("open") && J && J.pages()); i++) await sleep(100);
    if (!J || !J.pages()) return false; const pg = Math.max(1, J.pages() - ix); if (pg !== J.pages()) J.go(pg);
    if (box.getBoundingClientRect().top < 0) box.scrollIntoView({block: "start"}); return true; };
  return {set: patch => { Object.assign(o, patch); if (!box.classList.contains("open") || o.locked) shut(); }, open, openAt};
}
async function viewMe(params){
  if (!requireAuth("me")) return;
  const next = params.get("next");
  let photo = profile?.avatar_url || null;
  // the page is your journal: its cover is your profile (Edit opens the form above it)
  view.innerHTML = `<div class="card me-edit" id="p-card" hidden>
      <div class="row-wrap" style="justify-content:space-between"><h2>Edit Profile</h2><button class="btn small" id="signout" type="button">Sign Out</button></div>
      <form id="pForm">
        <div class="me-top">
          <div class="me-photo"><div id="p-av">${avatarHTML(photo, profile?.display_name, "avatar me-av")}</div>
            <div class="me-links"><label class="me-up" for="p-file">${photo ? "Change Photo" : "Add Photo"}<input id="p-file" type="file" accept="image/*" hidden></label>
              <button type="button" id="p-adj"${photo ? "" : " hidden"}>Adjust Photo</button>
              <button type="button" id="p-rm"${photo ? "" : " hidden"}>Remove Photo</button></div></div>
          <div class="me-fields">
            <div class="two">
              <label for="p-name">Your name <span class="hint">Shows on your posts and profile instead of your username</span><input id="p-name" maxlength="40" required placeholder="e.g. Sam Rivera" value="${esc(profile?.display_name)}"></label>
              <label for="p-inat">iNaturalist username <span class="hint">From your iNaturalist profile link</span><input id="p-inat" autocomplete="off" value="${esc(profile?.inat_login || "")}" placeholder="e.g. birdnerd22"><button type="button" class="btn small inat-go" id="p-inat-go" hidden>Connect with iNaturalist</button></label>
            </div>
            <label for="p-bio">Bio <span class="hint">A line or two about you: where you look, what you're after</span><textarea id="p-bio" maxlength="300" rows="3" placeholder="e.g. Warbler chaser in Cambridge, MA. Slowly learning mushrooms.">${esc(profile?.bio || "")}</textarea></label>
          </div>
        </div>
        <div class="me-adj" id="p-adjbox" hidden>
          <div class="me-adj-h"><b>Adjust your photo</b></div>
          <div class="me-adj-row"><div class="me-adj-stage" id="p-stage"></div>
            <div class="me-adj-ctl"><label for="p-zoom" class="me-zoom"><span>Zoom</span><input id="p-zoom" type="range" min="1" max="5" step="0.01" value="1"></label>
              <div class="row-wrap"><button class="btn small primary" type="button" id="p-adj-save">Save</button><button class="btn small" type="button" id="p-adj-reset">Reset</button><button class="btn small" type="button" id="p-adj-cancel">Cancel</button></div></div></div>
        </div>
        <div class="priv-row" id="p-priv"${profile?.inat_login ? "" : " hidden"}><b class="priv-l">Profile</b><div class="seg" role="radiogroup" aria-label="Who can open your journal and explore your tree">
          <button type="button" role="radio" data-p="0" aria-checked="${!profile?.private}">Public</button><button type="button" role="radio" data-p="1" aria-checked="${!!profile?.private}">Private</button></div>
          <span class="hint" id="p-privhint">${profile?.private ? "Only people who follow you can open your journal and explore your tree." : "Anyone can open your journal and explore your tree."}</span></div>
        <div class="err" id="p-err" hidden></div>
        <div class="row-wrap"><button class="btn primary" type="submit">Save Profile</button><button class="btn" type="button" id="p-cancel">Done</button><span class="muted" id="p-status"></span></div>
        <div class="danger-zone"><button class="linkish danger" type="button" id="p-delete">Delete Account</button><span class="hint">Removes your kwero account for good. Your iNaturalist account isn't touched.</span></div>
      </form>
    </div>
    ${profile?.inat_login ? `<section class="jbook pbook" id="me-journal"></section>` : ""}`;   // (your leagues live on the Leagues tab)
  let myBook = null, isAdmin = false, counts = "";
  const coverInfo = () => ({title: profile?.display_name || profile?.inat_login || "", avatar: photo, bio: profile?.bio || "", counts,
    sub: profile?.inat_login ? "@" + profile.inat_login + (profile.inat_verified ? " ✓" : "") : ""});
  const drawView = () => { if (myBook) myBook.set(coverInfo()); paintDM(); loadDMCount(); };
  const editMode = on => { $("#p-card").hidden = !on;
    if (on) { $("#p-name").value = profile?.display_name || ""; $("#p-inat").value = profile?.inat_login || ""; $("#p-bio").value = profile?.bio || ""; $("#p-err").hidden = true; $("#p-status").textContent = "";
      $("#p-card").scrollIntoView({block: "start", behavior: "smooth"}); }
    else { $("#p-adjbox").hidden = true; drawView(); } };
  if (profile?.inat_login) {
    myBook = mountBook($("#me-journal"), {login: profile.inat_login, ...coverInfo(), own: true, editable: true, treeHref: "#/tree",
      acts: () => `<button class="btn small pc-btn pc-ico" type="button" data-act="edit" aria-label="Edit profile" title="Edit profile"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13.5 6.5l4 4"/></svg></button>${isAdmin ? `<a class="btn small pc-btn pc-ico" href="#/admin" aria-label="Admin" title="Admin"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="8" cy="12" r="4"/><path d="M12 12h9M18 12v3M21 12v2"/></svg></a>` : ""}`,
      names: new Map([[profile.inat_login.toLowerCase(), {login: profile.inat_login, name: profile.display_name || profile.inat_login, avatar: photo, me: true}]])});
    $("#me-journal").addEventListener("click", e => { if (e.target.closest('[data-act="edit"]')) editMode(true); });
    { const ent = +params.get("entry"); if (ent) myBook.openAt(ent).then(ok => { if (!ok && location.hash.includes("entry=" + ent)) location.replace("#/post/" + ent); }); }
    trackCounts(profile.inat_login, session.user.id).then(c => { counts = `<a href="#/me/following"><span class="pc-c"><b>${c.trackers.toLocaleString()}</b> follower${c.trackers === 1 ? "" : "s"}</span><span class="pc-c"><b>${(c.tracking || 0).toLocaleString()}</b> following</span></a>`; drawView(); }, () => {});
    sb.rpc("is_admin").then(({ data }) => { if (data) { isAdmin = true; drawView(); } }, () => {});
  }
  // public / private (in the edit form), saved as soon as you pick one
  $("#p-priv").querySelectorAll(".seg [data-p]").forEach(b => b.onclick = async () => { const priv = b.dataset.p === "1"; if (!!profile?.private === priv) return;
    const { error } = await sb.from("profiles").update({private: priv}).eq("id", session.user.id);
    if (error) return toast("Couldn't save: " + error.message);
    await loadProfile(); $("#p-priv").querySelectorAll("[data-p]").forEach(x => x.setAttribute("aria-checked", (x.dataset.p === "1") === priv));
    $("#p-privhint").textContent = priv ? "Only people who follow you can open your journal and explore your tree." : "Anyone can open your journal and explore your tree.";
    toast(priv ? "Your profile is private" : "Your profile is public"); });
  drawView(); if (!profile?.inat_login || next) editMode(true);   // new accounts (or a "link your username first" redirect) start in the form
  $("#p-cancel").onclick = () => { if (!$("#p-adjbox").hidden) $("#p-adj-cancel").click(); editMode(false); };

  if (!profile?.inat_login) $("#p-status").textContent = "Link your iNaturalist username so your sightings count.";
  inatApp().then(id => { const b = $("#p-inat-go"); if (!b || !id) return; b.hidden = false; b.onclick = () => startInat(next || "me"); });
  $("#signout").onclick = async () => { await sb.auth.signOut(); session = null; profile = null; location.hash = "#/"; };
  // delete your account: type DELETE to confirm; removes your photo, then everything of yours in kwero (database function delete_my_account)
  $("#p-delete").onclick = () => { document.querySelector(".cv-modal")?.remove(); const m = document.createElement("div"); m.className = "cv-modal"; m.setAttribute("role", "dialog"); m.setAttribute("aria-label", "Delete your account");
    m.innerHTML = `<div class="cv-card mod-card"><h2 style="font-size:22px">Delete Your Account?</h2>
      <p style="margin:0">This permanently deletes your kwero profile, photo, follows, chirps, comments, descriptions, messages and league memberships. <b>Leagues you started are deleted for everyone in them.</b> Your iNaturalist account and sightings are not touched. This can't be undone.</p>
      <label for="del-c">Type DELETE to confirm<input id="del-c" autocomplete="off" autocapitalize="characters"></label><div class="err" hidden></div>
      <div class="row-wrap"><button class="btn danger" type="button" data-go disabled>Delete My Account</button><button class="btn" type="button" data-x>Cancel</button></div></div>`;
    document.body.appendChild(m); const go = m.querySelector("[data-go]"), c = m.querySelector("#del-c"); c.oninput = () => go.disabled = c.value.trim() !== "DELETE"; c.focus();
    m.querySelector("[data-x]").onclick = () => m.remove(); m.addEventListener("click", e => { if (e.target === m) m.remove(); });
    go.onclick = async () => { go.disabled = true; go.textContent = "Deleting…";
      try { await sb.storage.from("avatars").remove([session.user.id + ".jpg", session.user.id + "-cover.jpg"]); } catch(e) {}
      const { error } = await sb.rpc("delete_my_account");
      if (error) { const er = m.querySelector(".err"); er.textContent = /function|schema cache/i.test(error.message) ? "Account deletion isn't switched on yet (run safety.sql in Supabase)." : error.message; er.hidden = false; go.textContent = "Delete My Account"; go.disabled = false; return; }
      await sb.auth.signOut().catch(() => {}); session = null; profile = null; m.remove(); location.hash = "#/"; renderNav(); toast("Your account was deleted"); }; };
  // your photo: saved straight away (avatars/<your id>.jpg), so it shows on your tree page and next to your posts
  const setPhoto = async url => { const { error } = await sb.from("profiles").update({avatar_url: url}).eq("id", session.user.id); if (error) throw error;
    photo = url; await loadProfile(); renderNav(); myBook?.set({avatar: url}); $("#p-av").innerHTML = avatarHTML(photo, profile?.display_name, "avatar me-av");
    $(".me-up").firstChild.textContent = photo ? "Change Photo" : "Add Photo"; $("#p-rm").hidden = !photo; $("#p-adj").hidden = !photo; };
  // adjust the photo inside its frame: drag to move, slider / wheel / pinch to zoom; saved as the #fragment of the photo link
  let fit = null;
  const stageDraw = force => { const st = $("#p-stage"), im = st.querySelector(".av-img");   // while dragging, only the picture's position changes (no re-render)
    if (im && !force) im.style.cssText = fitStyle(fit); else st.innerHTML = avatarHTML(withFit(photo, fit), profile?.display_name, "avatar me-big"); $("#p-zoom").value = fit.z;
    // show it live in the profile picture and the top-right button too (put back on Cancel)
    const live = (holder, cls) => { if (!holder) return; const i = holder.querySelector(".av-img"); if (i && !force) i.style.cssText = fitStyle(fit); else holder.innerHTML = avatarHTML(withFit(photo, fit), profile?.display_name, cls); };
    live($("#p-av"), "avatar me-av"); live(document.querySelector(".tabbar .tb-av"), "tb-av-in"); };
  const openAdjust = () => { if (!photo) return; fit = photoFit(photo) || {z: 1, x: 50, y: 50}; $("#p-adjbox").hidden = false; stageDraw(true); $("#p-adjbox").scrollIntoView({block: "nearest", behavior: "smooth"}); };
  const closeAdjust = () => { $("#p-adjbox").hidden = true; fit = null; renderNav(); $("#p-av").innerHTML = avatarHTML(photo, profile?.display_name, "avatar me-av"); };
  $("#p-adj").onclick = () => $("#p-adjbox").hidden ? openAdjust() : closeAdjust();
  $("#p-zoom").oninput = e => { fit.z = +e.target.value; stageDraw(); };
  $("#p-adj-reset").onclick = () => { fit = {z: 1, x: 50, y: 50}; stageDraw(); };
  $("#p-adj-cancel").onclick = closeAdjust;
  $("#p-adj-save").onclick = async () => { try { await setPhoto(withFit(photo, fit)); closeAdjust(); $("#p-status").textContent = "Photo adjusted."; }
    catch(x) { const err = $("#p-err"); err.textContent = errMsg(x); err.hidden = false; } };
  { const st = $("#p-stage"), pts = new Map(); let pinch = null;
    // how far the picture can slide: what overflows the frame at this zoom (image already covers the frame at zoom 1)
    const room = () => { const box = st.querySelector(".av-box"), im = st.querySelector(".av-img"); if (!box || !im || !im.naturalWidth) return [1, 1];
      const W = box.clientWidth, H = box.clientHeight, k = Math.max(W / im.naturalWidth, H / im.naturalHeight), ox = im.naturalWidth * k - W, oy = im.naturalHeight * k - H;
      return [ox * fit.z + (fit.z - 1) * W, oy * fit.z + (fit.z - 1) * H]; };
    st.addEventListener("pointerdown", e => { if (!fit) return; st.setPointerCapture(e.pointerId); pts.set(e.pointerId, [e.clientX, e.clientY]);
      if (pts.size === 2) { const [a, b] = [...pts.values()]; pinch = {d: Math.hypot(a[0] - b[0], a[1] - b[1]), z: fit.z}; } });
    st.addEventListener("pointermove", e => { const p = pts.get(e.pointerId); if (!p || !fit) return; const dx = e.clientX - p[0], dy = e.clientY - p[1]; pts.set(e.pointerId, [e.clientX, e.clientY]);
      if (pts.size === 2 && pinch) { const [a, b] = [...pts.values()]; fit.z = Math.min(5, Math.max(1, pinch.z * Math.hypot(a[0] - b[0], a[1] - b[1]) / pinch.d)); }
      else { const [rx, ry] = room(); if (rx > .5) fit.x = Math.min(100, Math.max(0, fit.x - dx * 100 / rx)); if (ry > .5) fit.y = Math.min(100, Math.max(0, fit.y - dy * 100 / ry)); }
      stageDraw(); });
    const up = e => { pts.delete(e.pointerId); if (pts.size < 2) pinch = null; };
    st.addEventListener("pointerup", up); st.addEventListener("pointercancel", up);
    st.addEventListener("wheel", e => { if (!fit) return; e.preventDefault(); fit.z = Math.min(5, Math.max(1, fit.z * (e.deltaY < 0 ? 1.08 : 1 / 1.08))); stageDraw(); }, {passive: false}); }
  $("#p-file").onchange = async e => { const f = e.target.files[0]; e.target.value = ""; if (!f) return; $("#p-status").textContent = "Saving photo…";
    try { const blob = await fitJpeg(f), path = session.user.id + ".jpg";
      const { error } = await sb.storage.from("avatars").upload(path, blob, {upsert: true, contentType: "image/jpeg", cacheControl: "300"}); if (error) throw error;
      await setPhoto(withFit(sb.storage.from("avatars").getPublicUrl(path).data.publicUrl + "?v=" + Date.now(), {z: 1, x: 50, y: 50})); $("#p-status").textContent = "Photo saved.";
      openAdjust(); }
    catch(x) { $("#p-status").textContent = ""; const err = $("#p-err"); err.textContent = "Couldn't save your photo: " + errMsg(x); err.hidden = false; } };
  $("#p-rm").onclick = async () => { try { await sb.storage.from("avatars").remove([session.user.id + ".jpg"]); await setPhoto(null); $("#p-status").textContent = "Photo removed."; }
    catch(x) { const err = $("#p-err"); err.textContent = errMsg(x); err.hidden = false; } };
  $("#pForm").onsubmit = async e => {
    e.preventDefault();
    const err = $("#p-err"); err.hidden = true;
    const name = $("#p-name").value.trim(), login = $("#p-inat").value.trim().replace(/^@/,""), bio = $("#p-bio").value.trim();
    let canonical = null;
    if (login) {
      $("#p-status").textContent = "Checking iNaturalist…";
      try { const u = await findInatUser(login); if (!u) { err.textContent = `No iNaturalist user named "${login}".`; err.hidden = false; $("#p-status").textContent=""; return; } canonical = u.login; }
      catch(x){ err.textContent = "Couldn't reach iNaturalist. Try again in a moment."; err.hidden = false; $("#p-status").textContent = ""; return; }
    }
    // one iNaturalist username per kwero account (the database enforces it too once unique_inat.sql is run)
    const taken = async () => `@${canonical} is already linked to another kwero account. If it's yours, sign in to that account instead.` + (await inatApp() ? " Or use Connect with iNaturalist to prove it's yours." : "");
    if (canonical && canonical.toLowerCase() !== String(profile?.inat_login || "").toLowerCase()) {
      const { data: dup } = await sb.from("profiles").select("id").ilike("inat_login", likeEsc(canonical)).neq("id", session.user.id).limit(1);
      if (dup && dup.length) { err.textContent = await taken(); err.hidden = false; $("#p-status").textContent = ""; return; }
    }
    let { error } = await sb.from("profiles").update({display_name:name, inat_login:canonical, bio: bio || null}).eq("id", session.user.id);
    if (error && /bio/.test(error.message)) ({ error } = await sb.from("profiles").update({display_name:name, inat_login:canonical}).eq("id", session.user.id));   // (before profile_extras.sql has been run)
    if (error) { err.textContent = /inat_login_unique|duplicate key/i.test(error.message) ? await taken() : error.message; err.hidden = false; $("#p-status").textContent = ""; return; }
    await loadProfile(); renderNav(); $("#p-status").textContent = "Saved."; if (!next) editMode(false);
    if (next) location.hash = "#/" + next;
  };
}

// Someone else's profile (#/tree/LOGIN): the whole page is their journal; the cover is their profile, with Follow / Message /
// Share / Report or Block on its right, and their tree stitched below. "See the tree" opens their full tree (if their
// profile is public or you follow them); a private journal stays shut for people who don't follow them.
async function viewProfile(login, params){
  view.innerHTML = `${backLink("#/review", "Back", true)}<section class="jbook pbook" id="t-journal"><div class="empty">Loading…</div></section>`;
  const box = $("#t-journal");
  let u = null; try { u = await findInatUser(login); } catch(e) {}
  const p = sb ? await profileByLogin(login).catch(() => null) : null;
  if (!document.body.contains(box)) return;
  if (!u && !p) { box.innerHTML = `<div class="card"><h2>No iNaturalist User Named @${esc(login)}</h2><p class="muted" style="margin:0">Check the username on their iNaturalist profile.</p></div>`; return; }
  const L = (u && u.login) || (p && p.inat_login) || login, me = session ? session.user.id : null, isMe = p && me && p.id === me;
  if (isMe) { location.replace("#/me"); return; }
  let following = false, counts = "";
  const st = {login: L, title: (p && p.display_name) || (u && u.name) || "@" + L, avatar: (p && p.avatar_url) || (u && u.icon_url) || null, bio: (p && p.bio) || "",
    sub: "@" + L + (p && p.inat_verified ? " ✓" : ""), treeHref: "#/tree/" + encodeURIComponent(L) + "?open=1",
    names: new Map([[L.toLowerCase(), {login: L, name: (p && p.display_name) || L, avatar: (p && p.avatar_url) || (u && u.icon_url)}]]),
    acts: () => `${session ? `<button class="btn small pc-btn pc-ico${following ? "" : " primary"}" type="button" data-act="follow" aria-label="${following ? "Following (tap to unfollow)" : "Follow"}" title="${following ? "Following (tap to unfollow)" : "Follow"}">${following ? '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="9" cy="8" r="4"/><path d="M2 21c0-4 3-7 7-7s7 3 7 7"/><path d="M16 11l2 2 4-4"/></svg>' : '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="9" cy="8" r="4"/><path d="M2 21c0-4 3-7 7-7s7 3 7 7"/><path d="M19 8v6M16 11h6"/></svg>'}</button>`
        : `<a class="btn small pc-btn pc-ico primary" href="#/login?next=${encodeURIComponent("tree/" + L)}" aria-label="Follow" title="Follow"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="9" cy="8" r="4"/><path d="M2 21c0-4 3-7 7-7s7 3 7 7"/><path d="M19 8v6M16 11h6"/></svg></a>`}
      ${p && session ? `<a class="btn small pc-btn pc-ico" href="#/dm/${encodeURIComponent(L)}" aria-label="Message" title="Message"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 3L10 14"/><path d="M21 3l-7 18-4-7-7-4z"/></svg></a>` : ""}
      <button class="btn small pc-btn pc-ico" type="button" data-act="share" aria-label="Share profile" title="Share profile"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12"/><path d="M7 8l5-5 5 5"/><path d="M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6"/></svg></button>
      ${p && session ? `<button class="pc-mod" type="button" data-act="mod">Report or Block</button>` : ""}`};
  const lockText = () => p && p.private && !following ? `Private journal. ${session ? "Follow" : "Sign in and follow"} @${L} to open it.` : "";
  const loadCounts = async () => { try { const c = await trackCounts(L, p && p.id);
    counts = `<span class="pc-c"><b>${c.trackers.toLocaleString()}</b> follower${c.trackers === 1 ? "" : "s"}</span>` + (c.tracking != null ? `<span class="pc-c"><b>${c.tracking.toLocaleString()}</b> following</span>` : ""); book.set({counts}); } catch(e) {} };
  if (session) try { following = await isTracking(L); } catch(e) {}
  if (!document.body.contains(box)) return;
  box.innerHTML = "";
  const book = mountBook(box, {...st, locked: lockText(), counts});
  loadCounts();
  { const ent = +(params && params.get("entry")); if (ent) book.openAt(ent).then(ok => { if (!ok && location.hash.includes("entry=" + ent)) location.replace("#/post/" + ent); }); }
  box.addEventListener("click", async e => { const a = e.target.closest("[data-act]")?.dataset.act; if (!a) return;
    if (a === "share") copy(location.origin + "/t/" + encodeURIComponent(L), "Profile link copied", `@${L} on kwero`);
    else if (a === "mod" && p) moderate({id: p.id, name: p.display_name || L, kind: "profile", ref: L, after: () => viewProfile(login)});
    else if (a === "follow") { const b = e.target.closest("button"); b.disabled = true; const { error } = following ? await untrack(L) : await track(L);
      if (error) { toast(error.message); b.disabled = false; return; }
      if (!following) toast("Following @" + L + ". Their sightings will show up in Peer Review.");
      following = !following; book.set({locked: lockText()}); loadCounts(); } });
}
// leaving someone's full tree (opened from their profile with "See the tree", or from a leaf button) goes back to their profile
function backFromTree(){ const m = location.hash.match(/^#\/tree\/([^?]+)\?(.*)$/); if (!m || !/(^|&)(open=1|leaf=)/.test(m[2])) return;
  if (navDepth > 0) history.back(); else location.hash = "#/tree/" + m[1]; }
document.addEventListener("click", e => { const pt = document.querySelector("#pt.open"); if (!pt) return;
  if (e.target.closest(".pt-close") || e.target === pt) setTimeout(backFromTree, 0); }, true);   // (capture: before the tree closes itself)
document.addEventListener("keydown", e => { if (e.key === "Escape" && document.querySelector("#pt.open") && !document.querySelector(".leafbox")) setTimeout(backFromTree, 0); });

function whatCounts(L){
  const inc = (L.taxa||[]).map(t=>t.name).join(" + ") || "All life";
  const ex = (L.exclude_taxa||[]).length ? " (minus " + L.exclude_taxa.map(t=>t.name).join(", ") + ")" : "";
  return inc + ex;
}
// where a league counts: its patch circle, its iNaturalist place, or anywhere
function whereText(L){ return L.patch?.radius_km != null ? `Within ${L.patch.radius_km} km patch` : L.place?.name || "Anywhere"; }
function dateText(L){ return L.format==="bigday" ? fmtDate(L.d1) : `${fmtDate(L.d1)} – ${fmtDate(L.d2)}`; }
// ---------- Leagues tab: your leagues, start one, browse public ones ----------
// Join a League: public leagues to browse, or a private league by its name + password
const joinHead = on => `<section class="lhead">${session ? `<a class="eyebrow back" href="#/leagues">← Your Leagues</a>` : ""}<h1>Join a League</h1>
    <div class="tabs" role="tablist"><a class="tab" href="#/join" role="tab" aria-pressed="${on === "public"}">Public Leagues</a><a class="tab" href="#/join/private" role="tab" aria-pressed="${on === "private"}">Private League</a></div></section>`;
// ---------- Welcome: what kwero is, then four short steps (name, iNaturalist, a league, people to follow) ----------
// Works without iNaturalist sign-in: the username is typed (and checked). When "Connect with iNaturalist" is switched on, its button shows here too.
async function viewWelcome(params){
  if (!requireAuth("welcome")) return;
  const next = params.get("next") || "review";
  view.innerHTML = `<section class="card welcome">
    <div class="eyebrow">Welcome to kwero</div><h1>Nature, as a friendly game.</h1>
    <p class="muted" style="margin:0">kwero is for anyone who likes noticing nature. Race friends in leagues, watch every species you find grow a leaf on your own tree of life, and share your best finds in a field journal.</p>
    <ol class="w-steps">
      <li class="w-step" id="w-1"><h3><span>1</span>Your name</h3><p class="muted">Shows on your posts and profile instead of a username.</p>
        <form class="w-row" id="w-nameF"><input id="w-name" maxlength="40" required placeholder="e.g. Sam Rivera" value="${esc(profile?.display_name || "")}" aria-label="Your name"><button class="btn primary small" type="submit">Save</button></form></li>
      <li class="w-step" id="w-2"><h3><span>2</span>Link iNaturalist</h3>
        <p class="muted">kwero works hand in hand with <a href="https://www.inaturalist.org" target="_blank" rel="noopener">iNaturalist</a>, the free nature app where a worldwide community helps identify what you find. Your sightings live there, and kwero turns them into leagues, your tree and your journal.</p>
        <div class="w-choice w-two" role="radiogroup" aria-label="Do you have an iNaturalist account?">
          <button type="button" class="w-opt" data-c="have" aria-pressed="false"><b>I have an iNaturalist account</b><small>Link it and all your sightings come into kwero.</small></button>
          <button type="button" class="w-opt" data-c="new" aria-pressed="false"><b>I don't have one yet</b><small>Make one free in a minute; it gets linked to your kwero account.</small></button></div>
        <div class="w-new" hidden><ol class="steps"><li><a href="https://www.inaturalist.org/signup" target="_blank" rel="noopener">Create your free iNaturalist account ↗</a> (you can use the same email).</li><li>Come back here and type the username you picked.</li></ol></div>
        <p class="hint">Either way, you can log sightings in the iNaturalist app or, soon, right here in kwero (the Log button at the bottom); they all go to your iNaturalist account.</p>
        <form class="w-row" id="w-inatF" hidden><input id="w-inat" autocomplete="off" placeholder="Your iNaturalist username" value="${esc(profile?.inat_login || "")}" aria-label="iNaturalist username"><button class="btn primary small" type="submit">Link</button><button type="button" class="btn small inat-go" id="w-go" hidden>Connect with iNaturalist</button></form>
        <p class="hint" id="w-soon">One-tap "Connect with iNaturalist" is on its way; until then, typing your username works.</p>
        <p class="err" id="w-err" hidden></p></li>
      <li class="w-step" id="w-3"><h3><span>3</span>Join a league</h3><p class="muted">Public leagues are open to anyone. Or start your own and invite your group chat.</p>
        <div class="list" id="w-leagues"><div class="empty">Loading…</div></div>
        <div class="row-wrap"><a class="btn small" href="#/new">Start a League</a><a class="btn small" href="#/join/private">Join a Private League</a></div></li>
      <li class="w-step" id="w-4"><h3><span>4</span>Follow people</h3><p class="muted">Their finds show up in Peer Review, where you can chirp and comment.</p>
        <div class="row-wrap"><a class="btn small" href="#/me/following">Find People to Follow</a></div></li>
    </ol>
    <div class="row-wrap"><a class="btn primary" href="#/${esc(next)}" id="w-done">Done, Let's Go</a><span class="hint">You can change all of this later in Your Profile.</span></div></section>`;
  const done = id => $(id)?.classList.add("done");
  if (profile?.display_name) done("#w-1"); if (profile?.inat_login) done("#w-2");
  $("#w-nameF").onsubmit = async e => { e.preventDefault(); const name = $("#w-name").value.trim(); if (!name) return;
    const { error } = await sb.from("profiles").update({display_name: name}).eq("id", session.user.id); if (error) return toast(error.message);
    await loadProfile(); renderNav(); done("#w-1"); toast("Saved"); };
  $(".w-choice").onclick = e => { const b = e.target.closest("[data-c]"); if (!b) return;
    $(".w-choice").querySelectorAll("[data-c]").forEach(x => x.setAttribute("aria-pressed", x === b)); $(".w-new").hidden = b.dataset.c !== "new"; $("#w-inatF").hidden = false; $("#w-inat").focus(); };
  if (profile?.inat_login) { $("#w-inatF").hidden = false; $('.w-opt[data-c="have"]')?.setAttribute("aria-pressed", "true"); }
  inatApp().then(id => { if (!id) return; const g = $("#w-go"); if (g) { g.hidden = false; g.onclick = () => startInat("welcome?next=" + encodeURIComponent(next)); } const s = $("#w-soon"); if (s) s.hidden = true; });
  $("#w-inatF").onsubmit = async e => { e.preventDefault(); const err = $("#w-err"); err.hidden = true;
    const login = $("#w-inat").value.trim().replace(/^@/, ""); if (!login) return;
    let u; try { u = await findInatUser(login); } catch(x) { err.textContent = "Couldn't reach iNaturalist. Try again in a moment."; err.hidden = false; return; }
    if (!u) { err.textContent = `No iNaturalist user named "${login}". Check the username on your iNaturalist profile.`; err.hidden = false; return; }
    if (u.login.toLowerCase() !== String(profile?.inat_login || "").toLowerCase()) {
      const { data: dup } = await sb.from("profiles").select("id").ilike("inat_login", likeEsc(u.login)).neq("id", session.user.id).limit(1);
      if (dup && dup.length) { err.textContent = `@${u.login} is already linked to another kwero account. If it's yours, sign in to that account instead.`; err.hidden = false; return; } }
    const { error } = await sb.from("profiles").update({inat_login: u.login}).eq("id", session.user.id);
    if (error) { err.textContent = /inat_login_unique|duplicate key/i.test(error.message) ? `@${u.login} is already linked to another kwero account.` : error.message; err.hidden = false; return; }
    await loadProfile(); renderNav(); done("#w-2"); toast("Linked @" + u.login); };
  // a few public leagues running now, with Join buttons
  const [{ data: Ls }, { data: mine }] = await Promise.all([sb.from("leagues").select("*").eq("visibility", "public").gte("d2", today()).order("created_at", {ascending: false}).limit(4),
    sb.from("league_members").select("league_id").eq("user_id", session.user.id)]);
  const myIds = new Set((mine || []).map(m => m.league_id)); if (myIds.size) done("#w-3");
  const box = $("#w-leagues"); if (!box) return;
  box.innerHTML = (Ls || []).length ? Ls.map(L => `<div class="item w-league"><a href="#/l/${esc(L.code)}"><h3>${esc(L.name)}</h3><div class="meta">${esc(FORMATS[L.format]?.label)} · ${esc(whatCounts(L))} · ${esc(whereText(L))}</div></a>${myIds.has(L.id) ? `<a class="btn small" href="#/l/${esc(L.code)}">Joined ✓</a>` : `<button class="btn small primary" type="button" data-join="${esc(L.code)}">Join</button>`}</div>`).join("")
    : `<div class="empty">No public leagues running right now. Start the first one!</div>`;
  box.onclick = async e => { const b = e.target.closest("[data-join]"); if (!b) return; b.disabled = true;
    const { error } = await sb.rpc("join_league", {p_code: b.dataset.join}); if (error) { b.disabled = false; return toast(error.message); }
    b.textContent = "Joined ✓"; done("#w-3"); toast("Joined"); };
}
// ---------- Log a Sighting ----------
// The form for a new sighting: photo, what it is (optional; iNaturalist's community can help), when, where, notes.
// Posting it to the person's iNaturalist account needs kwero to be an approved iNaturalist app with the "write" permission,
// so for now it saves drafts on this device (IndexedDB) and points to iNaturalist's own uploader. Nothing leaves the device.
const draftsAll = async () => { const db = await txDB(); if (!db) return [];
  return new Promise(ok => { const out = []; try { const st = db.transaction("taxa").objectStore("taxa"), rq = st.openCursor(IDBKeyRange.bound("draft:", "draft:\uffff"));
    rq.onsuccess = () => { const c = rq.result; if (c) { out.push({key: c.key, ...c.value}); c.continue(); } else ok(out.sort((a, b) => b.t - a.t)); }; rq.onerror = () => ok(out); } catch(e) { ok(out); } }); };
const draftDel = async key => { const db = await txDB(); if (!db) return; await new Promise(ok => { try { const tx = db.transaction("taxa", "readwrite"); tx.objectStore("taxa").delete(key); tx.oncomplete = ok; tx.onerror = ok; } catch(e) { ok(); } }); };
async function viewLog(){
  if (!requireAuth("log")) return;
  const pad = n => String(n).padStart(2, "0"), d = new Date(), nowLocal = `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  view.innerHTML = `<section class="lhead"><h1>Log a Sighting</h1>
      <p class="muted" style="margin:0">Sightings you log in kwero go to your iNaturalist account, where the community helps identify them; then they grow your tree, fill your journal and count in your leagues.</p></section>
    <div class="card lg-soon"><b>Posting from kwero is coming soon.</b><span>It switches on once kwero is approved as an iNaturalist app. Until then, fill this in and save it as a draft on this phone or computer, then post it with the iNaturalist app or website.</span></div>
    <form class="card lg-form" id="lg-f">
      <label class="lg-photo" for="lg-file"><input id="lg-file" type="file" accept="image/*" hidden><span class="lg-ph" id="lg-ph"><b>+</b> Add a photo</span></label>
      <label for="lg-sp">What is it? <span class="hint">Optional: the iNaturalist community can help identify it</span>
        <div class="search"><input id="lg-sp" placeholder="Search species: robin, oak, fox…" autocomplete="off"><div class="results" id="lg-sp-r" hidden></div></div></label>
      <div class="row-wrap" id="lg-chip"></div>
      <label for="lg-when">When<input id="lg-when" type="datetime-local" value="${nowLocal}"></label>
      <div class="lg-where"><span>Where</span><button class="btn small" type="button" id="lg-loc">Use My Location</button><span class="hint" id="lg-wh">Not set</span></div>
      <label for="lg-notes">Notes <span class="hint">Optional</span><textarea id="lg-notes" rows="3" maxlength="2000" placeholder="Where exactly, what it was doing…"></textarea></label>
      <div class="row-wrap"><button class="btn" type="button" disabled title="Switches on once kwero is approved as an iNaturalist app">Post to iNaturalist</button><button class="btn primary" type="submit">Save Draft</button>
        <a class="btn" href="https://www.inaturalist.org/observations/upload" target="_blank" rel="noopener">Open iNaturalist Uploader ↗</a></div>
    </form>
    <section class="card"><h2 style="font-size:20px">Drafts on This Device</h2><div id="lg-drafts" class="lg-drafts"><div class="empty">Loading…</div></div></section>`;
  let photo = null, taxon = null, loc = null;
  $("#lg-file").onchange = async e => { const f = e.target.files[0]; if (!f) return;
    try { photo = await fitJpeg(f, 1600); const u = URL.createObjectURL(photo); $("#lg-ph").innerHTML = `<img src="${u}" alt="Your photo">`; } catch(x) { toast("Couldn't read that photo"); } };
  const chip = () => { $("#lg-chip").innerHTML = taxon ? `<span class="chip">${esc(taxon.name)}<button type="button" id="lg-x" aria-label="Remove">×</button></span>` : ""; const x = $("#lg-x"); if (x) x.onclick = () => { taxon = null; chip(); }; };
  searchBox($("#lg-sp"), $("#lg-sp-r"), "taxa", t => { taxon = t; chip(); });
  $("#lg-loc").onclick = () => { if (!navigator.geolocation) return toast("Location isn't available in this browser"); $("#lg-wh").textContent = "Finding you…";
    navigator.geolocation.getCurrentPosition(p => { loc = {lat: +p.coords.latitude.toFixed(5), lng: +p.coords.longitude.toFixed(5), acc: Math.round(p.coords.accuracy)};
      $("#lg-wh").textContent = `${loc.lat}, ${loc.lng} (±${loc.acc} m)`; }, () => { $("#lg-wh").textContent = "Couldn't get your location"; }); };
  let editKey = null, drafts = [];
  const canFiles = (() => { try { return !!(navigator.canShare && navigator.canShare({files: [new File([""], "x.jpg", {type: "image/jpeg"})]})); } catch(e) { return false; } })();
  const paint = async () => { const box = $("#lg-drafts"); if (!box) return; const all = await draftsAll(); drafts = all;
    box.innerHTML = all.length ? all.map(x => `<div class="lg-d" data-k="${esc(x.key)}">${x.photo ? `<img alt="" data-ph>` : `<span class="lg-noph"></span>`}<div><b>${esc(x.taxon?.name || "Unidentified")}</b><small>${esc(new Date(x.when || x.t).toLocaleString(undefined, {day: "numeric", month: "short", hour: "numeric", minute: "2-digit"}))}${x.loc ? " · location saved" : ""}</small>${x.notes ? `<small>${esc(x.notes.slice(0, 80))}</small>` : ""}</div><div class="lg-dact"><button class="btn small" type="button" data-open>Open</button>${x.photo && canFiles ? `<button class="btn small" type="button" data-share>Share Photo</button>` : ""}<button class="btn small" type="button" data-del>Delete</button></div></div>`).join("")
      : `<div class="empty">No drafts yet.</div>`;
    box.querySelectorAll(".lg-d").forEach(el => { const x = all.find(y => y.key === el.dataset.k), im = el.querySelector("[data-ph]"); if (im && x.photo) im.src = URL.createObjectURL(x.photo); }); };
  $("#lg-drafts").onclick = async e => { const b = e.target.closest("button"); if (!b) return; const k = b.closest(".lg-d").dataset.k, x = drafts.find(y => y.key === k); if (!x) return;
    if (b.hasAttribute("data-del")) { await draftDel(k); if (editKey === k) editKey = null; paint(); return toast("Draft deleted"); }
    if (b.hasAttribute("data-share")) { const txt = [x.taxon?.name, x.notes].filter(Boolean).join(": ");
      try { await navigator.share({files: [new File([x.photo], "kwero-sighting.jpg", {type: x.photo.type || "image/jpeg"})], text: txt}); } catch(er) { if (er.name !== "AbortError") toast("Couldn't share that photo"); } return; }
    if (b.hasAttribute("data-open")) { editKey = k; photo = x.photo || null; taxon = x.taxon || null; loc = x.loc || null; chip();
      $("#lg-ph").innerHTML = photo ? `<img src="${URL.createObjectURL(photo)}" alt="Your photo">` : `<b>+</b> Add a photo`;
      if (x.when) $("#lg-when").value = x.when; $("#lg-notes").value = x.notes || ""; $("#lg-wh").textContent = loc ? `${loc.lat}, ${loc.lng}${loc.acc ? ` (±${loc.acc} m)` : ""}` : "Not set";
      $("#lg-f [type=submit]").textContent = "Save Changes"; $("#lg-f").scrollIntoView({block: "start", behavior: "smooth"}); toast("Draft opened"); } };
  $("#lg-f").onsubmit = async e => { e.preventDefault();
    if (!photo && !taxon) return toast("Add a photo or say what it is first");
    if (!(await txDB())) return toast("This browser can't save drafts");
    await txPut({[editKey || "draft:" + Date.now()]: {t: Date.now(), photo, taxon, when: $("#lg-when").value, loc, notes: $("#lg-notes").value.trim()}});
    toast(editKey ? "Draft updated" : "Draft saved on this device"); viewLog(); };
  paint();
}
function viewJoinPrivate(){
  if (!requireAuth("join/private")) return;
  view.innerHTML = joinHead("private") + `<section class="card" style="max-width:480px">
      <form id="jp-form"><label for="jp-name">League name<input id="jp-name" required autocomplete="off" placeholder="e.g. Weekend Warblers"></label>
        <label for="jp-pass">Password<input id="jp-pass" type="password" required autocomplete="off"></label>
        <div class="err" id="jp-err" hidden></div><button class="btn primary" type="submit">Join League</button></form>
      <p class="hint" style="margin:0">Ask the league's creator for its name and password. Got an invite link instead? Just open it, or paste it in the name box.</p></section>`;
  $("#jp-form").onsubmit = async e => { e.preventDefault(); const err = $("#jp-err"); err.hidden = true;
    const name = $("#jp-name").value.trim(), pass = $("#jp-pass").value, m = name.match(/\/l\/([a-z0-9]+)/i) || name.match(/^([a-f0-9]{8})$/i);
    if (m) { location.hash = "#/l/" + m[1].toLowerCase(); return; }   // an invite link or code
    const { data, error } = await sb.rpc("join_league_by_name", {p_name: name, p_password: pass});
    if (error) { err.textContent = /function|schema cache/i.test(error.message) ? "Joining by name isn't switched on yet. Use the league's invite link for now." : error.message; err.hidden = false; return; }
    toast("Joined"); location.hash = profile?.inat_login ? "#/l/" + data : "#/me?next=" + encodeURIComponent("l/" + data); };
}
// ---- Daily Challenge (formerly "Daily Pick"): one target group a day for everyone on kwero (not a league: nobody joins; everyone with a linked
// iNaturalist account plays automatically). Any iNaturalist sighting with a photo, observed today, of today's group counts.
// The day, target and scoring are the same for everyone (local date). dailyToday() is the small summary a home-screen widget would show.
const DP_TARGETS = [[3, "Birds", "class"], [47851, "Oaks", "genus"], [311249, "Mosses", "phylum"], [7823, "Crows & Jays", "family"], [47170, "Fungi", "kingdom"],
  [47562, "Pine Family", "family"], [40151, "Mammals", "class"], [6912, "Ducks, Geese & Swans", "family"], [54743, "Lichens", "class"], [17599, "Woodpeckers", "family"],
  [47727, "Maples", "genus"], [121943, "Ferns", "class"], [559248, "Sparrows", "family"], [47158, "Insects", "class"], [47148, "Rose Family", "family"],
  [5067, "Hawks & Eagles", "family"], [47434, "Grasses", "family"], [4342, "Gulls & Terns", "family"], [47604, "Daisy Family", "family"], [47118, "Spiders", "order"], [47114, "Snails & Slugs", "class"]];
const DP_MODES = [
  ["rarity", "Rarity", "Your 3 rarest finds score: the fewer sightings a species has on iNaturalist, the more points (1 to 5 each)."],
  ["early", "Early Bird", "First to find one today: 5 points, second 3, third 2; everyone else who finds one gets 1."],
  ["variety", "Variety", "A point for every different species you find in today's group (up to 5)."],
  ["photo", "Best Photo", "1 point for finding one, plus a point for every chirp your best photo of the day gets from others."]];
const dpDay = (d = new Date()) => { const p = n => String(n).padStart(2, "0"); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`; };
const dpIndex = day => Math.round((Date.parse(day + "T12:00:00Z") - Date.parse("2026-01-01T12:00:00Z")) / 864e5);
// planned days from the admin's Daily Challenge queue (daily_queue; before admin.sql is run there are none)
let dpQ = new Map(), dpQt = 0;
async function dpLoadQueue(force){ if (!force && Date.now() - dpQt < 300000) return; dpQt = Date.now();
  try { const from = new Date(); from.setDate(from.getDate() - 70); const { data, error } = await sb.from("daily_queue").select("day, taxon_id, name, rank, mode").gte("day", dpDay(from)).order("day").limit(400);
    if (!error) dpQ = new Map((data || []).map(r => [r.day, r])); } catch(e) {} }
const dpFor = day => { const q = dpQ.get(day), qm = q && DP_MODES.find(m => m[0] === q.mode);
  if (q && qm) return {day, id: q.taxon_id, name: q.name, rank: q.rank || "group", mode: qm[0], modeName: qm[1], rule: qm[2], queued: true};
  const i = dpIndex(day), t = DP_TARGETS[((i % DP_TARGETS.length) + DP_TARGETS.length) % DP_TARGETS.length], m = DP_MODES[((i % DP_MODES.length) + DP_MODES.length) % DP_MODES.length];
  return {day, id: t[0], name: t[1], rank: t[2], mode: m[0], modeName: m[1], rule: m[2]}; };
// everyone playing: kwero accounts with a linked iNaturalist username (public profiles, plus you)
async function dpPlayers(){
  const { data } = await sb.from("profiles").select("id, inat_login, display_name, avatar_url, private").not("inat_login", "is", null).limit(5000);
  const me = session?.user.id; return (data || []).filter(p => p.inat_login && (!p.private || p.id === me));
}
async function dpSightings(players, P){
  const logins = players.map(p => p.inat_login), out = [];
  for (let i = 0; i < logins.length; i += 150) {
    const d = await inat("/observations", {user_id: logins.slice(i, i + 150).join(","), taxon_id: P.id, observed_on: P.day, photos: "true", verifiable: "true", per_page: 200, order_by: "observed_on", order: "asc"});
    out.push(...(d.results || [])); }
  return out;
}
async function dpScore(P, players, obs){
  const byLogin = new Map(players.map(p => [p.inat_login.toLowerCase(), p])), rows = new Map();
  obs.forEach(o => { const p = byLogin.get(String(o.user?.login || "").toLowerCase()); if (!p) return;
    if (!rows.has(p.id)) rows.set(p.id, {p, finds: [], score: 0, first: Infinity}); const r = rows.get(p.id); r.finds.push(o);
    r.first = Math.min(r.first, Date.parse(o.time_observed_at || o.created_at || 0) || Infinity); });
  const list = [...rows.values()], species = r => { const m = new Map(); r.finds.forEach(o => { if (o.taxon && !m.has(o.taxon.id)) m.set(o.taxon.id, o.taxon); }); return [...m.values()]; };
  if (P.mode === "rarity") list.forEach(r => { r.score = species(r).map(t => rarityPoints(t.observations_count)).sort((a, b) => b - a).slice(0, 3).reduce((a, b) => a + b, 0); });
  if (P.mode === "variety") list.forEach(r => { r.score = Math.min(5, species(r).length); });
  if (P.mode === "early") list.slice().sort((a, b) => a.first - b.first).forEach((r, i) => { r.score = [5, 3, 2][i] || 1; });
  if (P.mode === "photo") { const ids = obs.map(o => o.id); const { data: E } = ids.length ? await sb.from("good_eyes").select("obs_id, owner").in("obs_id", ids) : {data: []};
    list.forEach(r => { const mine = new Set(r.finds.map(o => o.id)), best = Math.max(0, ...r.finds.map(o => (E || []).filter(e => +e.obs_id === o.id && e.owner !== r.p.id).length));
      r.score = 1 + best; r.chirps = best; void mine; }); }
  return list.sort((a, b) => b.score - a.score || a.first - b.first);
}
// your streak: days in a row (ending today, or yesterday if you haven't found today's yet) with at least one find of that day's group
async function dpStreak(login, today){
  const key = "fd.dpStreak.v1:" + login.toLowerCase(), memo = store.get(key) || {};
  const found = async day => { if (day !== today && memo[day] != null) return memo[day]; const P = dpFor(day);
    const d = await inat("/observations", {user_id: login, taxon_id: P.id, observed_on: day, photos: "true", verifiable: "true", per_page: 1});
    const v = (d.total_results || 0) > 0; if (day !== today) memo[day] = v; return v; };
  let n = 0, t = new Date(); const todayFound = await found(today).catch(() => false); if (todayFound) n = 1;
  for (let k = 1; k <= 60; k++) { const d = new Date(t); d.setDate(d.getDate() - k); let ok; try { ok = await found(dpDay(d)); } catch(e) { break; } if (!ok) break; n++; }
  const keep = {}; Object.keys(memo).sort().slice(-70).forEach(k => keep[k] = memo[k]); store.set(key, keep);
  return {n, todayFound};
}
async function dailyToday(){   // for a future home-screen widget: today's target and how you're doing
  await dpLoadQueue();
  const P = dpFor(dpDay()), players = await dpPlayers(), rows = await dpScore(P, players, await dpSightings(players, P));
  const i = rows.findIndex(r => r.p.id === session?.user.id);
  return {day: P.day, target: P.name, mode: P.modeName, found: i >= 0 ? rows[i].finds.length : 0, rank: i >= 0 ? i + 1 : null, players: rows.length};
}
// ---- Admin (Brendan only): #/admin. Every read/change is checked inside the database (is_admin(), admin_* functions,
// daily_queue write rule), so this page is only a view: anyone else gets "Page not found" and the database refuses them anyway.
const ADMIN_HINT = "2b10de7b-985f-4464-b09f-19afc341f6ff";   // only used to show Brendan a "run admin.sql" note before it exists
async function viewAdmin(params){
  const notFound = () => { view.innerHTML = `<div class="card"><h2>Page Not Found</h2><p class="muted" style="margin:0">That page doesn't exist.</p><div><a class="btn" href="#/">Home</a></div></div>`; };
  if (!session) return notFound();
  view.innerHTML = `<div class="empty">Loading…</div>`;
  const { data: ok, error } = await sb.rpc("is_admin");
  if (error) { if (session.user.id === ADMIN_HINT) view.innerHTML = `<div class="card"><h2>Admin Isn't Switched On Yet</h2><p class="muted" style="margin:0">Run <code>admin.sql</code> in the Supabase SQL editor, then reload this page.</p></div>`; else notFound(); return; }
  if (!ok) return notFound();
  const tab = ["overview", "daily", "reports", "errors"].includes(params.get("tab")) ? params.get("tab") : "overview";
  view.innerHTML = `<section class="lhead"><div class="eyebrow">Private · only you can see this</div><h1>kwero Admin</h1>
      <div class="tabs ad-tabs">${[["overview", "Overview"], ["daily", "Daily Challenge"], ["reports", "Reports"], ["errors", "Errors"]].map(([k, l]) => `<a class="tab" href="#/admin?tab=${k}" aria-pressed="${k === tab}">${l}</a>`).join("")}</div></section>
    <section id="ad-body"><div class="empty">Loading…</div></section>`;
  const body = $("#ad-body"), fail = e => { body.innerHTML = `<div class="card err">${esc(errMsg(e))}</div>`; };
  const num = (n, l, sub) => `<div class="ad-num"><b>${(n ?? 0).toLocaleString()}</b><span>${l}</span>${sub ? `<small>${sub}</small>` : ""}</div>`;
  if (tab === "overview") {
    const { data: S, error: e1 } = await sb.rpc("admin_stats"); if (e1) return fail(e1);
    const days = [], byDay = new Map((S.signups_by_day || []).map(x => [x.d, x.n])); for (let i = 29; i >= 0; i--) { const d = new Date(); d.setDate(d.getDate() - i); days.push([dpDay(d), byDay.get(dpDay(d)) || 0]); }
    const max = Math.max(1, ...days.map(x => x[1])), pct = (a, b) => b ? Math.round(a / b * 100) + "%" : "–";
    body.innerHTML = `<section class="card"><h2 style="font-size:20px">People</h2><div class="ad-grid">
        ${num(S.users, "accounts")}${num(S.signups_7, "new this week")}${num(S.signups_30, "new in 30 days")}${num(S.active_7, "signed in this week")}
        ${num(S.linked, "linked iNaturalist", pct(S.linked, S.users) + " of accounts")}${num(S.private, "private profiles")}</div>
        <h3 class="ad-h">Sign-ups, last 30 days</h3><div class="ad-bars" aria-label="Sign-ups per day">${days.map(([d, n]) => `<i style="height:${Math.round(n / max * 100)}%" title="${d}: ${n}"></i>`).join("")}</div>
        <h3 class="ad-h">Came back (signed in again later)</h3><div class="ad-grid">${num(S.back_1, "after 1+ day", pct(S.back_1, S.users))}${num(S.back_7, "after 7+ days", pct(S.back_7, S.users))}${num(S.back_30, "after 30+ days", pct(S.back_30, S.users))}</div>
        <p class="hint" style="margin:0">Based on each account's latest sign-in; people who stay signed in may not count as "coming back".</p></section>
      <section class="card"><h2 style="font-size:20px">Leagues and Activity</h2><div class="ad-grid">
        ${num(S.leagues, "leagues")}${num(S.leagues_active, "running")}${num(S.leagues_public, "public")}${num(S.memberships, "memberships")}
        ${num(S.follows, "follows")}${num(S.chirps_7, "chirps this week")}${num(S.comments_7, "comments this week")}${num(S.messages_7, "messages this week")}${num(S.league_chat_7, "league chat this week")}</div></section>
      <section class="card"><h2 style="font-size:20px">Safety</h2><div class="ad-grid">${num(S.reports_open, "open reports")}${num(S.blocks, "blocks")}${num(S.errors_7, "app errors this week")}</div></section>
      <section class="card"><h2 style="font-size:20px">Daily Challenge, Last 7 Days</h2><div class="ad-list" id="ad-dc"><div class="empty">Counting from iNaturalist…</div></div></section>`;
    try { await dpLoadQueue(); const players = await dpPlayers(), rows = [];
      for (let i = 0; i < 7; i++) { const d = new Date(); d.setDate(d.getDate() - i); const P = dpFor(dpDay(d)), obs = await dpSightings(players, P), sc = await dpScore(P, players, obs);
        rows.push(`<div class="ad-row"><b>${esc(new Date(P.day + "T12:00:00").toLocaleDateString(undefined, {weekday: "short", month: "short", day: "numeric"}))}</b><span>${esc(P.name)} · ${esc(P.modeName)}</span><span>${sc.length} player${sc.length === 1 ? "" : "s"} · ${obs.length} find${obs.length === 1 ? "" : "s"}${sc[0] ? " · top: " + esc(sc[0].p.display_name || sc[0].p.inat_login) : ""}</span></div>`);
        const box = $("#ad-dc"); if (!box) return; box.innerHTML = rows.join(""); } }
    catch(e) { const box = $("#ad-dc"); if (box) box.innerHTML = `<div class="err">Couldn't reach iNaturalist.</div>`; }
  }
  if (tab === "daily") {
    const paint = async () => { await dpLoadQueue(true); const rows = [];
      for (let i = -1; i < 28; i++) { const d = new Date(); d.setDate(d.getDate() + i); const day = dpDay(d), P = dpFor(day);
        rows.push(`<div class="ad-q${i === 0 ? " today" : ""}" data-day="${day}"><label class="ad-pick"><input type="checkbox" data-sel="${day}"${i < 0 ? " disabled" : ""} aria-label="Select ${day} to swap"></label>
          <b>${esc(new Date(day + "T12:00:00").toLocaleDateString(undefined, {weekday: "short", month: "short", day: "numeric"}))}${i === 0 ? " · today" : ""}</b>
          <span>${esc(P.name)} <small>${esc(P.rank)}</small></span><span class="chip${P.queued ? " gold" : ""}">${esc(P.modeName)}${P.queued ? " · planned" : ""}</span>
          ${i < 0 ? "" : `<button class="btn small" type="button" data-edit="${day}">Edit</button>`}</div>`); }
      body.innerHTML = `<section class="card"><h2 style="font-size:20px">Daily Challenge Queue</h2>
          <p class="muted" style="margin:0">Days without a plan use the built-in rotation. "Planned" days are saved in the queue. Tick two days and Swap to trade them.</p>
          <div class="row-wrap"><button class="btn small primary" type="button" id="ad-swap" disabled>Swap Selected</button><span class="hint" id="ad-msg"></span></div>
          <div class="ad-qlist">${rows.join("")}</div></section>`; };
    const save = async (day, P) => { const { error } = await sb.from("daily_queue").upsert({day, taxon_id: P.id, name: P.name, rank: P.rank || "group", mode: P.mode, updated_at: new Date().toISOString()}); if (error) throw error; };
    body.addEventListener("change", e => { if (!e.target.matches("[data-sel]")) return; const sel = [...body.querySelectorAll("[data-sel]:checked")];
      if (sel.length > 2) e.target.checked = false; $("#ad-swap").disabled = body.querySelectorAll("[data-sel]:checked").length !== 2; });
    body.addEventListener("click", async e => {
      if (e.target.closest("#ad-swap")) { const [a, b] = [...body.querySelectorAll("[data-sel]:checked")].map(x => x.dataset.sel), A = dpFor(a), Bp = dpFor(b);
        try { await save(a, Bp); await save(b, A); toast("Swapped"); paint(); } catch(x) { toast(errMsg(x)); } return; }
      const ed = e.target.closest("[data-edit]"); if (ed) { const day = ed.dataset.edit, P = dpFor(day), row = ed.closest(".ad-q"); body.querySelector(".ad-form")?.remove();
        row.insertAdjacentHTML("afterend", `<form class="ad-form card"><b>${esc(day)}</b>
          <label>Group<select name="g">${DP_TARGETS.map(t => `<option value="${t[0]}"${t[0] === P.id ? " selected" : ""}>${esc(t[1])} (${t[2]})</option>`).join("")}${DP_TARGETS.some(t => t[0] === P.id) ? "" : `<option value="${P.id}" selected>${esc(P.name)}</option>`}</select></label>
          <label>Or any group on iNaturalist<div class="search"><input class="ad-tx" placeholder="Search: oaks, warblers, ferns…" autocomplete="off"><div class="results ad-txr" hidden></div></div></label>
          <label>Scoring<select name="m">${DP_MODES.map(m => `<option value="${m[0]}"${m[0] === P.mode ? " selected" : ""}>${esc(m[1])}</option>`).join("")}</select></label>
          <div class="row-wrap"><button class="btn small primary" type="submit">Save</button><button class="btn small" type="button" data-reset>Back to Rotation</button><button class="btn small" type="button" data-x>Cancel</button></div></form>`);
        const f = body.querySelector(".ad-form"); let custom = null;
        searchBox(f.querySelector(".ad-tx"), f.querySelector(".ad-txr"), "taxa", t => { custom = {id: t.id, name: t.name, rank: "group"}; const s = f.querySelector("[name=g]");
          s.insertAdjacentHTML("beforeend", `<option value="${t.id}" selected>${esc(t.name)}</option>`); });
        f.querySelector("[data-x]").onclick = () => f.remove();
        f.querySelector("[data-reset]").onclick = async () => { const { error } = await sb.from("daily_queue").delete().eq("day", day); if (error) return toast(errMsg(error)); toast("Back to the rotation"); paint(); };
        f.onsubmit = async ev => { ev.preventDefault(); const id = +f.querySelector("[name=g]").value, t = DP_TARGETS.find(x => x[0] === id);
          const P2 = {id, name: t ? t[1] : (custom && custom.id === id ? custom.name : P.name), rank: t ? t[2] : (custom ? custom.rank : P.rank), mode: f.querySelector("[name=m]").value};
          try { await save(day, P2); toast("Saved"); paint(); } catch(x) { toast(/daily_queue|schema cache|relation/i.test(errMsg(x)) ? "The queue isn't switched on yet (admin.sql)" : errMsg(x)); } }; }
    });
    paint();
  }
  if (tab === "reports") {
    const paint = async () => { const { data: R, error: e2 } = await sb.rpc("admin_reports"); if (e2) return fail(e2);
      const link = r => { const m = String(r.ref || "").match(/^league:([a-z0-9]+):/i); return m ? `<a href="#/l/${esc(m[1])}?go=chat">league chat</a>` : /^\d+$/.test(String(r.ref || "")) ? `<a href="#/post/${esc(r.ref)}">sighting</a>` : esc(r.ref || ""); };
      body.innerHTML = `<section class="card"><h2 style="font-size:20px">Reports</h2>${(R || []).length ? `<div class="ad-list">${R.map(r => `<div class="ad-rep ${esc(r.status)}">
          <div class="row-wrap" style="justify-content:space-between"><b>${esc(r.kind)} · ${r.target_login ? `<a href="#/tree/${encodeURIComponent(r.target_login)}">${esc(r.target || r.target_login)}</a>` : "someone"}</b><span class="chip${r.status === "open" ? " gold" : ""}">${esc(r.status)}</span></div>
          <p style="margin:0">${esc(r.reason || "(no reason given)")}</p>
          <small class="muted">From ${esc(r.reporter || "a deleted account")} · ${esc(new Date(r.created_at).toLocaleString())} · ${link(r)} · blocked by ${r.target_blocked_by} ${r.target_blocked_by === 1 ? "person" : "people"}</small>
          <div class="row-wrap">${r.status === "open" ? `<button class="btn small primary" data-st="resolved" data-id="${r.id}" type="button">Resolved</button><button class="btn small" data-st="dismissed" data-id="${r.id}" type="button">Dismiss</button>` : `<button class="btn small" data-st="open" data-id="${r.id}" type="button">Reopen</button>`}</div></div>`).join("")}</div>`
          : `<div class="empty">No reports. All quiet.</div>`}<p class="hint" style="margin:0">To act on an account (delete posts, ban), use the Supabase Table Editor for now.</p></section>`; };
    body.addEventListener("click", async e => { const b = e.target.closest("[data-st]"); if (!b) return; const { error: e3 } = await sb.rpc("admin_set_report", {p_id: b.dataset.id, p_status: b.dataset.st}); if (e3) return toast(errMsg(e3)); paint(); });
    paint();
  }
  if (tab === "errors") { const { data: E, error: e4 } = await sb.rpc("admin_errors"); if (e4) return fail(e4);
    body.innerHTML = `<section class="card"><h2 style="font-size:20px">App Errors (last 30 days)</h2>${(E || []).length ? `<div class="ad-list">${E.map(x => `<div class="ad-err"><small>${esc(new Date(x.at).toLocaleString())} · ${esc(x.page || "")}</small><code>${esc(x.msg)}</code></div>`).join("")}</div>` : `<div class="empty">No errors recorded.</div>`}
      <p class="hint" style="margin:0">Only the page and the error message are kept (no names or locations), for 30 days.</p></section>`; }
}
async function viewDaily(){
  await dpLoadQueue();
  const today = dpDay(), P = dpFor(today), y = new Date(); y.setDate(y.getDate() - 1); const Y = dpFor(dpDay(y));
  const nice = new Date(today + "T12:00:00").toLocaleDateString(undefined, {weekday: "long", month: "short", day: "numeric"});
  view.innerHTML = `<section class="dp-hero card">
      <div class="eyebrow">Daily Challenge · ${esc(nice)}</div>
      <h1 class="dp-target">${esc(P.name)}</h1>
      <div class="row-wrap"><span class="chip">${esc(cap(P.rank))}</span><span class="chip gold">${esc(P.modeName)}</span><span class="hint" id="dp-left"></span></div>
      <p class="muted" style="margin:0">${esc(P.rule)}</p>
      <div class="dp-me" id="dp-me">${session ? "Checking your sightings…" : `<a href="#/login?next=daily">Sign in</a> to play. Everyone on kwero with a linked iNaturalist account plays automatically.`}</div>
      <div class="row-wrap"><a class="btn primary" href="#/log">Log a Sighting</a><a class="btn" href="https://www.inaturalist.org/observations/upload" target="_blank" rel="noopener">iNaturalist Uploader ↗</a>
        <a class="btn" href="https://www.inaturalist.org/taxa/${P.id}" target="_blank" rel="noopener">What Counts ↗</a></div>
      <p class="hint" style="margin:0">Any iNaturalist sighting of today's group, observed today, with a photo, counts on its own; no need to join anything. A new challenge every midnight.</p>
    </section>
    <section class="card"><h2 style="font-size:20px">Today's Board</h2><div class="dp-board" id="dp-board"><div class="empty">Loading…</div></div></section>
    <section class="card"><h2 style="font-size:18px">Yesterday: ${esc(Y.name)} · ${esc(Y.modeName)}</h2><div class="dp-board" id="dp-y"><div class="empty">Loading…</div></div></section>`;
  const left = () => { const e = $("#dp-left"); if (!e) return false; const m = new Date(); m.setHours(24, 0, 0, 0); const s = Math.max(0, m - Date.now()), h = Math.floor(s / 36e5), mi = Math.floor(s % 36e5 / 6e4);
    e.textContent = `${h}h ${mi}m left`; return true; };
  left(); const tick = setInterval(() => { if (!left()) clearInterval(tick); if (dpDay() !== today && document.body.contains($("#dp-board"))) { clearInterval(tick); viewDaily(); } }, 30000);
  const board = (rows, P, me, top) => rows.length ? rows.slice(0, top || 50).map((r, i) => `<div class="dp-row${r.p.id === me ? " me" : ""}">
      <b class="dp-rank">${i + 1}</b>${avatarHTML(r.p.avatar_url, r.p.display_name || r.p.inat_login)}
      <div class="dp-who"><a href="#/tree/${encodeURIComponent(r.p.inat_login)}">${esc(r.p.display_name || r.p.inat_login)}</a>
        <small>${r.finds.length} find${r.finds.length === 1 ? "" : "s"}${P.mode === "early" && isFinite(r.first) ? " · first at " + new Date(r.first).toLocaleTimeString(undefined, {hour: "numeric", minute: "2-digit"}) : ""}${P.mode === "photo" ? ` · ${r.chirps} chirp${r.chirps === 1 ? "" : "s"}` : ""}</small></div>
      <div class="dp-thumbs">${r.finds.slice(0, 3).map(o => `<a href="#/post/${o.id}" title="${esc(cap(o.taxon?.preferred_common_name || o.taxon?.name || ""))}"><img alt="" loading="lazy" src="${esc(o.photos?.[0]?.url || "")}"></a>`).join("")}</div>
      <b class="dp-score">${r.score}</b></div>`).join("")
    : `<div class="empty">No finds yet. Be the first!</div>`;
  let players;
  try { players = await dpPlayers(); } catch(e) { $("#dp-board").innerHTML = `<div class="err">Couldn't load the players.</div>`; return; }
  const me = session?.user.id;
  try { const rows = await dpScore(P, players, await dpSightings(players, P)); const b = $("#dp-board"); if (!b) return; b.innerHTML = board(rows, P, me);
    const m = $("#dp-me"); if (m && session) { const i = rows.findIndex(r => r.p.id === me);
      m.innerHTML = !profile?.inat_login ? `<a href="#/me">Link your iNaturalist username</a> to play.` : i >= 0 ? `<b>You're #${i + 1}</b> with ${rows[i].score} point${rows[i].score === 1 ? "" : "s"} (${rows[i].finds.length} find${rows[i].finds.length === 1 ? "" : "s"}).` : `You haven't found any ${esc(P.name.toLowerCase())} today yet.`;
      if (profile?.inat_login) dpStreak(profile.inat_login, today).then(s => { const mm = $("#dp-me"); if (mm) mm.insertAdjacentHTML("beforeend", ` <span class="dp-streak">Streak: ${s.n} day${s.n === 1 ? "" : "s"}${!s.todayFound && s.n ? " (find one today to keep it)" : ""}</span>`); }).catch(() => {}); } }
  catch(e) { const b = $("#dp-board"); if (b) b.innerHTML = `<div class="err">Couldn't reach iNaturalist. Try again in a moment.</div>`; }
  try { const rows = await dpScore(Y, players, await dpSightings(players, Y)); const b = $("#dp-y"); if (b) b.innerHTML = rows.length ? board(rows, Y, me, 3) : `<div class="empty">Nobody found one yesterday.</div>`; }
  catch(e) { const b = $("#dp-y"); if (b) b.innerHTML = ""; }
}
async function viewLeagues(past){
  await dpLoadQueue();
  const dpP = dpFor(dpDay());
  view.innerHTML = `<a class="dp-card" href="#/daily"><small>Daily Challenge · today</small><b>${esc(dpP.name)}</b><span>${esc(dpP.modeName)} · everyone plays</span></a>
    <section class="lg-acts">
      <a class="lg-act" href="#/join"><b>Join a League</b><small>Browse public leagues, or enter a private one</small></a>
      <a class="lg-act primary" href="#/new"><b>Start a League</b><small>Choose what counts and invite your friends</small></a></section>
    <section class="lhead"><div class="row-wrap" style="justify-content:space-between"><h1>${past ? "Past Leagues" : "Active Leagues"}</h1>
      ${past ? `<a class="btn small" href="#/leagues">Active Leagues</a>` : `<a class="btn small" href="#/leagues/past">Past Leagues</a>`}</div></section>
    <section class="list" id="mine"><div class="empty">Loading…</div></section>`;
  let leagues; try { leagues = await myLeagues(); } catch(e) { const b = $("#mine"); if (b) b.innerHTML = `<div class="err">${esc(errMsg(e))}</div>`; return; }
  const box = $("#mine"); if (!box) return;
  const list = leagues.filter(l => past ? !isActive(l) : isActive(l));
  if (past) list.sort((a, b) => String(b.d2).localeCompare(String(a.d2)));   // most recently ended first
  box.innerHTML = list.length ? list.map(l => leagueItem(l)).join("")
    : past ? `<div class="empty">No past leagues yet. Leagues show up here once their end date has passed.</div>`
    : `<div class="empty">${leagues.length ? "None of your leagues are running right now." : "You're not in any leagues yet."} <a href="#/new">Start one</a> or <a href="#/join">join one</a>.</div>`;
}

// ---------- Tracking ----------
// One-way, like following: you can TRACK anyone by their iNaturalist username (on kwero or not) and they don't have to track
// you back. Their sightings show up in your feed; the people tracking you are your TRACKERS. Table `friends` (owner,
// inat_login); who tracks whom is public, so anyone can see how many trackers someone has.
const likeEsc = t => String(t).replace(/[\\%_]/g, c => "\\" + c);
async function profileByLogin(login){
  if (!login) return null;
  const { data } = await sb.from("profiles").select("*").ilike("inat_login", likeEsc(login)).limit(1);
  return (data || [])[0] || null;
}
async function isTracking(login){
  const { data } = await sb.from("friends").select("inat_login").eq("owner", session.user.id).ilike("inat_login", likeEsc(login)).limit(1);
  return !!(data || []).length;
}
const track = login => sb.from("friends").upsert({inat_login: login}, {onConflict: "owner,inat_login"});
const untrack = login => sb.from("friends").delete().eq("owner", session.user.id).ilike("inat_login", likeEsc(login));
async function trackCounts(login, pid){
  const [a, b] = await Promise.all([sb.from("friends").select("owner", {count: "exact", head: true}).ilike("inat_login", likeEsc(login)),
    pid ? sb.from("friends").select("inat_login", {count: "exact", head: true}).eq("owner", pid) : Promise.resolve(null)]);
  return {trackers: a.count || 0, tracking: b ? b.count || 0 : null};
}

// ---------- Notifications: the bell ----------
// Built from what's already in the database: chirps and comments on your sightings, comments on sightings you commented
// on too, and new followers (past 45 days). Grouped like Strava: 10 chirps on one sighting = one notification. The red
// number = groups with something new since you last opened the bell (profiles.notif_seen_at, and this browser).
const obsInfo = new Map(), notePeople = new Map();
let notes = {items: [], t: 0, busy: null};
const seenKey = () => "fd.noteSeen.v1:" + (session ? session.user.id : "");
const seenAt = () => Math.max(Date.parse(profile?.notif_seen_at || 0) || 0, store.get(seenKey()) || 0);
const ago = t => { const m = Math.round((Date.now() - Date.parse(t)) / 6e4); return m < 1 ? "just now" : m < 60 ? m + "m" : m < 1440 ? Math.round(m / 60) + "h" : m < 10080 ? Math.round(m / 1440) + "d" : new Date(t).toLocaleDateString(undefined, {month: "short", day: "numeric"}); };
async function loadNotes(force){
  if (!session || !profile?.inat_login) return [];
  if (notes.busy) return notes.busy;
  if (!force && Date.now() - notes.t < 60000) return notes.items;
  notes.busy = (async () => { try {
    const me = session.user.id, login = profile.inat_login.toLowerCase(), since = new Date(Date.now() - 45 * 864e5).toISOString();
    const [E, C, M, F] = await Promise.all([
      sb.from("good_eyes").select("obs_id, owner, created_at").neq("owner", me).gte("created_at", since).order("created_at", {ascending: false}).limit(1000),
      sb.from("comments").select("*").neq("owner", me).gte("created_at", since).order("created_at", {ascending: false}).limit(1000),
      sb.from("comments").select("id, obs_id").eq("owner", me).limit(1000),
      sb.from("friends").select("owner, created_at").ilike("inat_login", likeEsc(login)).neq("owner", me).gte("created_at", since).order("created_at", {ascending: false}).limit(500)]);
    const iCommented = new Set((M.data || []).map(r => +r.obs_id)), myComments = new Set((M.data || []).map(r => r.id));
    // whose sighting each one is (and what it was), from iNaturalist, 200 at a time
    const need = [...new Set([...(E.data || []), ...(C.data || [])].map(r => +r.obs_id))].filter(id => !obsInfo.has(id));
    for (let i = 0; i < need.length; i += 200) { const ids = need.slice(i, i + 200);
      try { const d = await inat("/observations", {id: ids.join(","), per_page: 200}); ids.forEach(id => obsInfo.set(id, {login: ""}));
        (d.results || []).forEach(o => obsInfo.set(o.id, {login: String(o.user?.login || "").toLowerCase(), by: o.user?.login || "", sp: cap(o.taxon?.preferred_common_name || o.taxon?.name || "sighting"),
          ph: o.photos?.[0]?.url ? String(o.photos[0].url).replace("/square.", "/small.") : null})); } catch(e) {} }
    const groups = new Map(), add = (key, kind, r, extra) => { let g = groups.get(key);
      if (!g) groups.set(key, g = {key, kind, obs: +r.obs_id || null, who: [], t: r.created_at, ...extra});
      if (!g.who.includes(r.owner)) g.who.push(r.owner); if (Date.parse(r.created_at) > Date.parse(g.t)) g.t = r.created_at; };
    (E.data || []).forEach(r => { if (obsInfo.get(+r.obs_id)?.login === login) add("c:" + r.obs_id, "chirp", r); });
    (C.data || []).forEach(r => { const o = obsInfo.get(+r.obs_id); if (!o) return;
      if (r.parent_id && myComments.has(r.parent_id)) add("p:" + r.parent_id, "answer", r, {body: r.body});
      else if (o.login === login) add("m:" + r.obs_id, "comment", r, {body: r.body});
      else if (iCommented.has(+r.obs_id)) add("r:" + r.obs_id, "reply", r, {body: r.body}); });
    (F.data || []).forEach(r => add("f:" + String(r.created_at).slice(0, 10), "follow", r));
    const who = [...new Set([...groups.values()].flatMap(g => g.who))].filter(id => !notePeople.has(id));
    if (who.length) { const { data: P } = await sb.from("profiles").select("*").in("id", who); (P || []).forEach(p => notePeople.set(p.id, p)); }
    notes.items = [...groups.values()].sort((a, b) => Date.parse(b.t) - Date.parse(a.t)).slice(0, 60); notes.t = Date.now();
  } catch(e) {} notes.busy = null; paintBell(); return notes.items; })();
  return notes.busy;
}
function paintBell(){
  const n = $("#nav .bell-n"); if (!n) return;
  const k = notes.items.filter(g => Date.parse(g.t) > seenAt()).length + dmNew;   // new notifications + messages since you last opened the bell
  n.hidden = !k; n.textContent = k > 9 ? "9+" : k;
  $("#bell").setAttribute("aria-label", k ? `Notifications and messages, ${k} new` : "Notifications and messages");
}
const noteHTML = (g, fresh) => {
  const ppl = g.who.map(id => notePeople.get(id)).filter(Boolean), nm = p => esc(p?.display_name || p?.inat_login || "Someone"), o = obsInfo.get(g.obs) || {};
  const names = ppl.length <= 1 ? `<b>${nm(ppl[0])}</b>` : ppl.length === 2 ? `<b>${nm(ppl[0])}</b> and <b>${nm(ppl[1])}</b>` : `<b>${nm(ppl[0])}</b> and ${ppl.length - 1} others`;
  const sp = esc(o.sp || "sighting"), quote = g.body ? ` <q>${esc(g.body.length > 70 ? g.body.slice(0, 68) + "…" : g.body)}</q>` : "";
  const text = g.kind === "chirp" ? `${names} chirped your ${sp}` : g.kind === "comment" ? `${names} commented on your ${sp}:${quote}`
    : g.kind === "reply" ? `${names} also commented on @${esc(o.by)}'s ${sp}:${quote}`
    : g.kind === "answer" ? `${names} replied to your comment on ${o.login === (profile?.inat_login || "").toLowerCase() ? "your" : "@" + esc(o.by) + "'s"} ${sp}:${quote}` : `${names} started following you`;
  const href = g.kind === "follow" ? (ppl.length === 1 && ppl[0].inat_login ? "#/tree/" + encodeURIComponent(ppl[0].inat_login) : "#/me/following") : "#/post/" + g.obs;
  const icon = g.kind === "chirp" ? eyeIcon : g.kind === "follow" ? "+" : "“";
  return `<a class="note${fresh ? " new" : ""}" href="${href}"><span class="note-av">${ppl.slice(0, 2).map(p => avatarHTML(p.avatar_url, p.display_name || p.inat_login, "mini-av")).join("")}<i class="note-k ${g.kind}">${icon}</i></span>
    <span class="note-t">${text}<small>${ago(g.t)}</small></span>${o.ph && g.kind !== "follow" ? `<img class="note-ph" alt="" src="${esc(o.ph)}">` : ""}</a>`; };
// the bell: two tabs, Notifications (chirps, comments, follows) and Messages (your latest conversations); it opens on Messages when only messages are new
async function openNotes(tab){
  let pop = $("#notes-pop"); if (pop) { pop.remove(); return; }
  const was = seenAt(), top = document.querySelector(".top");
  pop = document.createElement("div"); pop.id = "notes-pop"; pop.className = "notes-pop"; pop.setAttribute("role", "dialog"); pop.setAttribute("aria-label", "Notifications and messages");
  pop.innerHTML = `<div class="np-h"><div class="np-tabs" role="tablist"><button type="button" role="tab" data-t="n">Notifications<i class="np-c" hidden></i></button><button type="button" role="tab" data-t="m">Messages<i class="np-c" hidden></i></button></div></div><div class="np-list"><div class="empty">Loading…</div></div>`;
  top.appendChild(pop);
  // opening the bell counts as seeing everything in it: the red number goes away at once (items stay highlighted inside)
  { const now = Date.now(); store.set(seenKey(), now); store.set(dmSeenKey(), now); dmNew = 0; if (profile) profile.notif_seen_at = new Date(now).toISOString(); paintBell();
    sb.from("profiles").update({notif_seen_at: new Date(now).toISOString()}).eq("id", session.user.id).then(() => {}, () => {}); }
  const list = pop.querySelector(".np-list"), newN = () => notes.items.filter(g => Date.parse(g.t) > was).length;
  const counts = () => { const [a, b] = pop.querySelectorAll(".np-c"), n = newN();
    a.hidden = !n; a.textContent = n > 9 ? "9+" : n; b.hidden = !dmUnread; b.textContent = dmUnread > 9 ? "9+" : dmUnread; };
  let seq = 0;
  const show = async t => { const my = ++seq; pop.querySelectorAll(".np-tabs button").forEach(b => b.setAttribute("aria-selected", b.dataset.t === t)); list.innerHTML = `<div class="empty">Loading…</div>`;
    if (t === "m") { await dmList(list, true); if (my !== seq || !document.body.contains(pop)) return;
      list.insertAdjacentHTML("beforeend", `<a class="np-all" href="#/dm">See all messages ›</a>`); return; }
    const items = await loadNotes(true); if (my !== seq || !document.body.contains(pop)) return; counts();
    list.innerHTML = items.length ? items.map(g => noteHTML(g, Date.parse(g.t) > was)).join("") : `<div class="empty">Nothing yet. Chirps, comments and new followers will show up here.</div>`;
    paintBell(); };
  pop.querySelector(".np-tabs").addEventListener("click", e => { const b = e.target.closest("button"); if (b) show(b.dataset.t); });
  counts(); show(tab || (dmUnread && !newN() ? "m" : "n"));
}
document.addEventListener("click", e => { if (e.target.closest("#bell")) { openNotes(); return; }
  const pop = $("#notes-pop"); if (pop && (!pop.contains(e.target) || e.target.closest("a"))) setTimeout(() => pop.remove(), 0); });
document.addEventListener("keydown", e => { if (e.key === "Escape") $("#notes-pop")?.remove(); });
setInterval(() => { if (session && !document.hidden) { loadNotes(); loadDMCount(); } }, 120000);

// one sighting on its own page (where a notification leads): the same journal entry, with its chirps and comments
async function viewPost(id){
  handFont();
  view.innerHTML = `<section class="lhead s-head hand-head">${backLink("#/review", "Back", true)}<h1 class="hand-title">Sighting</h1></section><section class="feed-col journal" id="one"><div class="empty">Loading…</div></section>`;
  let o = null; try { o = (await inat("/observations", {id, per_page: 1})).results?.[0]; } catch(e) {}
  const box = $("#one"); if (!box) return;
  if (!o) { box.innerHTML = `<div class="err">Couldn't find that sighting on iNaturalist.</div>`; return; }
  const login = o.user.login, p = sb ? await profileByLogin(login) : null, mine = (profile?.inat_login || "").toLowerCase() === login.toLowerCase();
  mountJournal(box, {logins: [login], ids: [id], since: null, sheets: true,
    names: new Map([[login.toLowerCase(), {login, name: p?.display_name || o.user.name || login, avatar: p?.avatar_url || null, me: mine}]]),
    end: () => `<a href="${esc(o.uri || "https://www.inaturalist.org/observations/" + o.id)}" target="_blank" rel="noopener">Open on iNaturalist ↗</a> · <a href="#/review">← Peer Review</a>`});
}

// ---------- Feed tab ----------
// Only the sightings of people you track (plus your own) from the past month, newest sighting first. Nothing is recommended
// or ranked: it's just what they've seen, in date order. Each post can get a "Good eye" (kwero's like) from anyone signed in.
const eyeIcon = `<svg viewBox="0 0 24 24" aria-hidden="true"><path class="e-lid e-bird" d="M10.7 9.6C10.1 7.6 8.6 6.3 6.6 6.3 4.3 6.3 2.7 8.1 2.6 10.5c-.1 1.7.5 3 .9 4.4.4 1.3.3 2.6-.1 4.1h4.4c.1-1.6.7-2.8 2-3.5.5-.3.9-.6 1.1-.9"/><path class="e-beak" d="M10.3 9.5 23 7.2 11.2 12.1Z"/><path class="e-beak" d="M11.1 13.1 21.4 17.6 10.6 14.8Z"/><circle class="e-dot" cx="6.9" cy="9.7" r="1.1"/></svg>`;   // Chirp: a songbird's head and neck in profile, its long beak wide open
const commentIcon = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4.5 5h15a1 1 0 0 1 1 1v9.5a1 1 0 0 1-1 1H10l-4.5 3.5v-3.5h-1a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1Z"/></svg>`;
const dmIcon = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 3 10.2 13.8"/><path d="M21 3 14.6 21l-4.4-7.2L3 9.4Z"/></svg>`;
const leafIcon = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5.5 18.5C4.8 10.4 10 5 19.5 4.5c.4 9.4-5.3 14.6-14 14Z"/><path d="M5.5 18.5 14 10"/></svg>`;   // a leaf: the tree, everywhere
// Report or block someone (from a comment, a conversation or their profile). Reports go to table reports for Brendan to review in Supabase;
// blocking stops their messages to you and hides their comments and conversations from you (table blocks). Needs safety.sql.
function moderate(t){
  if (!session) { location.hash = "#/login"; return; }
  document.querySelector(".cv-modal")?.remove();
  const isB = blocked.has(t.id), m = document.createElement("div"); m.className = "cv-modal"; m.setAttribute("role", "dialog"); m.setAttribute("aria-label", "Report or block");
  const WHY = [["spam", "Spam"], ["harassment", "Harassment or hate"], ["inappropriate", "Inappropriate content"], ["impersonation", "Pretending to be someone else"], ["other", "Something else"]];
  m.innerHTML = `<div class="cv-card mod-card"><button class="btn small cv-close" type="button" aria-label="Close">×</button>
    <h2 style="font-size:22px">Report or Block ${esc(t.name)}</h2>
    <form class="mod-form"><fieldset class="mod-reasons"><legend>What's wrong? <span class="hint">Skip this if you're only blocking</span></legend>${WHY.map(([v, l]) => `<label class="check"><input type="radio" name="why" value="${v}"> ${l}</label>`).join("")}</fieldset>
      <label for="mod-note">Anything else? <span class="hint">Optional</span><textarea id="mod-note" maxlength="500" rows="2"></textarea></label>
      <label class="check"><input type="checkbox" id="mod-block"${isB ? " checked" : ""}> <span>Block ${esc(t.name)}: they can't message you, and you won't see their comments or messages.</span></label>
      <div class="err" hidden></div><div class="row-wrap"><button class="btn primary" type="submit">Done</button><button class="btn" type="button" data-x>Cancel</button></div></form></div>`;
  document.body.appendChild(m);
  const close = () => m.remove(); m.querySelector(".cv-close").onclick = close; m.querySelector("[data-x]").onclick = close; m.addEventListener("click", e => { if (e.target === m) close(); });
  m.querySelector("form").onsubmit = async e => { e.preventDefault();
    const why = (m.querySelector("input[name=why]:checked") || {}).value, note = m.querySelector("#mod-note").value.trim(), blk = m.querySelector("#mod-block").checked, err = m.querySelector(".err");
    const fail = x => { err.textContent = /blocks|reports|schema cache|relation/i.test(x.message || "") ? "Reporting isn't switched on yet (run safety.sql in Supabase)." : x.message; err.hidden = false; };
    if (why || note) { const { error } = await sb.from("reports").insert({kind: t.kind, target_user: t.id, ref: t.ref ? String(t.ref).slice(0, 100) : null, reason: [why, note].filter(Boolean).join(": ").slice(0, 600)}); if (error) return fail(error); }
    if (blk !== isB) { const { error } = blk ? await sb.from("blocks").insert({blocked: t.id}) : await sb.from("blocks").delete().eq("blocker", session.user.id).eq("blocked", t.id); if (error) return fail(error);
      if (blk) blocked.add(t.id); else blocked.delete(t.id); }
    if (!why && !note && blk === isB) return close();
    close(); toast(why || note ? `Thanks. Your report was sent.${blk && !isB ? ` ${t.name} is blocked.` : ""}` : blk ? `${t.name} is blocked` : `${t.name} is unblocked`); if (t.after) t.after(); };
}
// Privacy Policy and Terms of Use: plain-language DRAFTS. Brendan must review and approve the wording before public launch.
function viewLegal(kind){
  const P = kind === "privacy";
  const draft = `<div class="legal-draft" role="note"><b>Draft.</b> This plain-language draft hasn't been reviewed by a lawyer. Brendan must review and approve this wording before kwero launches publicly.</div>`;
  const privacy = `<h1>Privacy Policy</h1><p class="muted">Draft of December 25, 2026</p>
    <p>kwero is a small, free app run by one person, Brendan. This page explains what kwero keeps about you and why.</p>
    <h2>What kwero keeps</h2><ul>
      <li><b>Your account:</b> your email address and a password (stored securely by our database provider, Supabase; we never see your password).</li>
      <li><b>Your profile:</b> display name, iNaturalist username, bio, profile photo, cover photos you pick, whether your profile is public or private, and your settings (like tab order).</li>
      <li><b>What you do in kwero:</b> leagues you start or join, who you follow, chirps, comments and replies, descriptions you write, direct messages, reports and blocks.</li></ul>
    <h2>What comes from iNaturalist</h2><p>Your sightings, photos and species lists come from iNaturalist's public data, using your iNaturalist username. kwero shows them but doesn't store copies of your sightings or sighting photos. iNaturalist's own <a href="https://www.inaturalist.org/pages/privacy" target="_blank" rel="noopener">privacy policy</a> covers what you post there.</p>
    <h2>Who can see what</h2><ul>
      <li>Your profile, follows, chirps, comments and league standings can be seen by other people using kwero. A private profile hides your tree and journal from people who don't follow you.</li>
      <li>Direct messages can only be read in kwero by you and the other person. Like any app's database, they can be accessed by the person running kwero if needed, for example to look into a report.</li>
      <li>Reports are seen only by the person running kwero.</li></ul>
    <h2>Services kwero uses</h2><p>Supabase (database and sign-in), Vercel (hosting), iNaturalist (sightings), OpenStreetMap (league maps), PhyloPic (silhouettes), and Google Fonts, cdnjs and jsDelivr (fonts and code libraries). They receive the technical information any website request sends, such as your IP address.</p>
    <h2>What kwero doesn't do</h2><p>No ads, no selling or sharing your data with advertisers, and no tracking across other sites. Your browser keeps a few things on your device (your sign-in, tab order, and saved data that makes trees load faster).</p>
    <h2>Deleting your data</h2><p>Delete your account any time: Your Profile → Edit → Delete Account. That removes your profile, photo, follows, chirps, comments, descriptions, messages and league memberships. Leagues you started are deleted too.</p>
    <h2>Children</h2><p>kwero is for people 13 and older, the same as iNaturalist. If you're under 13, please don't sign up.</p>
    <h2>Questions</h2><p>Contact: <i>[contact email for Brendan to add]</i>. If this policy changes, the new version will be posted here with a new date.</p>`;
  const terms = `<h1>Terms of Use</h1><p class="muted">Draft of December 25, 2026</p>
    <p>kwero is a free app for friendly species-spotting with friends. By using it you agree to these terms.</p>
    <h2>Your account</h2><ul><li>You must be 13 or older.</li><li>Link only your own iNaturalist account. Don't pretend to be someone else.</li><li>Keep your password to yourself; you're responsible for what happens on your account.</li></ul>
    <h2>Be kind and play fair</h2><ul><li>No harassment, hate, threats, spam or sexual content, in comments, messages, profiles or league names.</li><li>Leagues are for fun. Don't game them with fake or copied sightings; iNaturalist's own rules apply to what you post there.</li><li>Respect wildlife and places: follow local rules and don't disturb animals or plants for a sighting.</li></ul>
    <h2>Your content</h2><p>You keep ownership of what you write and upload (like your bio, comments and profile photo). You let kwero store and show it to other people as part of how the app works. Sightings and photos from iNaturalist stay under iNaturalist's terms and the licenses their owners chose.</p>
    <h2>Reports and removal</h2><p>You can report or block anyone from their comments, messages or profile. kwero may remove content or accounts that break these terms.</p>
    <h2>The service</h2><p>kwero is provided as it is, without guarantees. It may change, have outages, or lose data. kwero isn't made by or connected to iNaturalist; it uses iNaturalist's public data and follows its API rules. kwero isn't responsible for decisions you make based on it, like where you go to look for wildlife.</p>
    <h2>Changes</h2><p>These terms may change; the new version will be posted here with a new date. Contact: <i>[contact email for Brendan to add]</i>.</p>`;
  view.innerHTML = `<article class="card legal">${draft}${P ? privacy : terms}<p class="muted" style="margin:6px 0 0"><a href="#/${P ? "terms" : "privacy"}">${P ? "Terms of Use" : "Privacy Policy"}</a></p></article>`;
}
// Signed out: what the Tree and Peer Review are, with a live example (a public tree and journal) and a sign-in button
function viewExplain(kind){
  handFont();
  const tree = kind === "tree", ex = "bdeppen11";
  const pts = tree ? ["New finds grow in as fresh leaves the next time you look.", "Tap a leaf to see your sighting; tap a branch to zoom in on that group.", "Share your tree with a link that shows a picture of it."]
    : ["Chirp a good find, comment and reply.", "A New Leaf stamp marks someone's first-ever sighting of a species.", "Nothing is recommended or ranked: just your friends' finds from the past year, newest first."];
  view.innerHTML = `<section class="card explain"><div class="eyebrow">${tree ? "Your tree of life" : "Peer Review"}</div>
      <h1>${tree ? "Every Species You Find Grows a Leaf" : "A Field Journal You Share With Friends"}</h1>
      <p>${tree ? "Link your iNaturalist account and kwero draws everything you've found as one living tree. Each species is a leaf with your own photo on it, set where it belongs on the tree of life. Find a new family or order and a new branch grows."
        : "Peer Review shows the past year's sightings from you and the people you follow, laid out as pages of a field journal. It's for cheering each other on. Identifications still happen on iNaturalist."}</p>
      <ul class="explain-pts">${pts.map(p => `<li>${p}</li>`).join("")}</ul>
      <div class="row-wrap"><a class="btn primary" href="#/login?next=${tree ? "tree" : "review"}">Sign In or Create an Account</a>${tree ? `<a class="btn" href="#/tree/${ex}">See an Example Tree</a>` : ""}</div></section>
    ${tree ? "" : `<section class="lhead"><h2>A Sample Page</h2><p class="muted" style="margin:0">Recent sightings from @${ex}, as they look in Peer Review.</p></section><section class="feed-col journal" id="ex-j"></section>`}`;
  if (!tree) mountJournal($("#ex-j"), {logins: [ex], since: null, paged: 1, sheets: true, names: new Map([[ex, {login: ex, name: ex}]]), end: seen => seen ? "" : "No sightings yet."});
}
// ---- Peer Review › Map: sightings from the past year on a map, colored by group, with filters ----
// "Following" = you + the people you follow (asked live from iNaturalist). "Everyone" = every public kwero profile; for now also
// live (split into batches of usernames); before launch this switches to a copy the database refreshes once a day.
const MAP_GROUPS = [["birds", "Birds", "#2F6FD0"], ["mammals", "Mammals", "#8A5A35"], ["reptiles", "Reptiles", "#C99A12"], ["amphibians", "Amphibians", "#1F9E89"],
  ["fish", "Fish", "#4FB3D9"], ["insects", "Insects", "#E07A1F"], ["spiders", "Spiders & Kin", "#7A3E9D"], ["molluscs", "Molluscs", "#D9578F"],
  ["animals", "Other Animals", "#5C6B7A"], ["plants", "Plants", "#3E8E3E"], ["fungi", "Fungi", "#B23A48"], ["other", "Other", "#9A938A"]];
const ICONIC_GROUP = {Aves: "birds", Mammalia: "mammals", Reptilia: "reptiles", Amphibia: "amphibians", Actinopterygii: "fish", Insecta: "insects",
  Arachnida: "spiders", Mollusca: "molluscs", Animalia: "animals", Plantae: "plants", Fungi: "fungi"};
// map markers: a push-pin in the group's color (faded when iNaturalist only gives an approximate spot); the needle tip marks the place
const pinIcons = new Map();
const pinIcon = (c, approx) => { const k = c + (approx ? ":a" : ""); if (!pinIcons.has(k)) pinIcons.set(k, LF.divIcon({className: "pm-pin" + (approx ? " approx" : ""), iconSize: [24, 36], iconAnchor: [12, 35], popupAnchor: [0, -30],
  html: `<svg viewBox="0 0 24 36" width="24" height="36" aria-hidden="true"><path d="M12 19.5 12.6 34.4 11.4 34.4Z" fill="#7a7f86"/>`   // flat: just the group's color, no shading
    + `<path d="M8 13.5h8l-1.6 6.5H9.6Z" fill="${c}"/><rect x="5.5" y="12" width="13" height="3" rx="1.5" fill="${c}"/><circle cx="12" cy="8" r="7.2" fill="${c}"/></svg>`})); return pinIcons.get(k); };
// The one map (Peer Review › Map): pins for you and the people you follow, never everyone on kwero.
// Whose pins: "You & everyone you follow" (the past year), "You", or one person (all their sightings). A post's Where link
// opens it on that person alone, zoomed to the sighting (#/review/map?who=LOGIN&obs=ID).
const mapCache = new Map();   // key → {t, obs}
let mapPeople = null;          // {t, names: Map(login → {login, name}), kwero: Set of logins on kwero}
// one small button beside the Peer Review title: Map from the journal, Journal from the map
const reviewTabs = on => on === "map" ? `<a class="tab pr-switch" href="#/review">Feed</a>` : `<a class="tab pr-switch" href="#/review/map">Map</a>`;
async function mapFollowing(){
  if (mapPeople && Date.now() - mapPeople.t < 600000) return mapPeople;
  const meId = session.user.id, me = (profile?.inat_login || "").toLowerCase(), names = new Map(), kwero = new Set();
  const { data: F } = await sb.from("friends").select("inat_login").eq("owner", meId);
  (F || []).forEach(r => names.set(r.inat_login.toLowerCase(), {login: r.inat_login, name: r.inat_login}));
  if (profile?.inat_login) names.set(me, {login: profile.inat_login, name: profile.display_name || profile.inat_login});
  if (names.size) { const { data: P } = await sb.from("profiles").select("inat_login, display_name").in("inat_login", [...names.values()].map(p => p.login));
    (P || []).forEach(p => { const l = String(p.inat_login).toLowerCase(); kwero.add(l); const n = names.get(l); if (n && p.display_name) n.name = p.display_name; }); }
  return mapPeople = {t: Date.now(), names, kwero};
}
// sightings with a location, all time: one person (newest 2,000) or everyone you follow and you (newest 1,000 per 150 people, 3,000 in all)
const MAP_FIELDS = "id,observed_on,time_observed_at,obscured,geojson,quality_grade,user.login,taxon.id,taxon.rank_level,taxon.min_species_taxon_id,taxon.name,taxon.preferred_common_name,taxon.iconic_taxon_name,photos.url";
async function mapSightings(logins){
  const one = logins.length === 1, key = logins.map(l => l.toLowerCase()).sort().join(","), hit = mapCache.get(key); if (hit && Date.now() - hit.t < 600000) return hit;
  const chunks = [];
  for (let i = 0; i < logins.length; i += 150) chunks.push(logins.slice(i, i + 150));
  const fields = MAP_FIELDS;
  const parts = await pool(chunks, 3, async ch => { const out = []; let tot = 0;
    for (let page = 1; page <= (one ? 10 : 5); page++) {   // up to 1,000 sightings per batch of people (2,000 for one person)
      const q = new URLSearchParams({user_id: ch.join(","), verifiable: "true", per_page: "200", page: String(page), order_by: "observed_on", order: "desc", fields});
      const r = await fetch("https://api.inaturalist.org/v2/observations?" + q, {headers: {Accept: "application/json"}}); if (!r.ok) throw new Error("iNaturalist returned " + r.status);
      const d = await r.json(); tot = d.total_results || 0; out.push(...(d.results || [])); if (page * 200 >= tot || tot > (one ? 2000 : 1000)) break; }   // (too many: stop at the first page; iNaturalist draws them all)
    return {out, more: tot > out.length}; });
  const obs = parts.flatMap(p => p.out).filter(o => o.geojson && Array.isArray(o.geojson.coordinates)).slice(0, 3000);   // hidden locations come without coordinates
  // more: they have more sightings than the pins hold (the map then lets iNaturalist draw them all)
  const v = {t: Date.now(), obs, more: parts.some(p => p.more) || parts.reduce((s, p) => s + p.out.length, 0) > 3000}; mapCache.set(key, v); return v;
}
// a post's Where opens the map on that person's sightings, zoomed to this one (#/review/map?who=LOGIN&obs=ID)
const mapLink = o => session && o?.user?.login && Array.isArray(o.geojson?.coordinates) ? `#/review/map?who=${encodeURIComponent(String(o.user.login).toLowerCase())}&obs=${+o.id}` : "";
async function viewReviewMap(){
  if (!session) return viewExplain("review");
  handFont();
  const hp = new URLSearchParams(location.hash.split("?")[1] || "");
  view.innerHTML = `<section class="lhead s-head hand-head"><h1 class="hand-title">Peer Review</h1>${reviewTabs("map")}</section>
    <section class="pm">
      <div class="pm-map" id="pm-map" aria-label="Map of sightings"></div>
      <p class="hint" style="margin:0">Faded pins are approximate: iNaturalist blurs some locations to protect people and rare species.</p>
    </section>`;
  mountSightingsMap($("#pm-map"), {who: hp.get("who"), obs: +hp.get("obs") || 0, url: true});
}
// The one map (Peer Review › Map, and Map on your Tree tab): push-pins colored by group. Whose: you & everyone you follow
// (past year), you, or one person (all their sightings). Filters: time, research grade, group chips. Tap a pin: its journal
// entry, its leaf, and Message. opt: {who, obs (zoom to it), rg, url (keep the address in step), onLeaf(taxonId, login)}
function mountSightingsMap(el, opt){
  const me = (profile?.inat_login || "").toLowerCase(), q = s => el.querySelector(s);
  let focus = opt.obs || 0;
  const st = {groups: new Set(MAP_GROUPS.map(g => g[0])), days: 0, rg: !!opt.rg, who: String(opt.who || "").toLowerCase()};   // every sighting, all time (the When filter narrows it)
  // the controls float on the map (so the map can fill the page, and they come along in full screen)
  const panel = `<div class="pm-panel${store.get("fd.mapMin.v1") ? " min" : ""}"><button class="pm-min" type="button" data-f="min" aria-label="Hide the filters" title="Hide">−</button><button class="pm-open" type="button" data-f="open" aria-label="Show the filters"><span aria-hidden="true">☰</span><span data-f="sum">Filters</span></button>
      <label class="pm-row pm-wl"><span>Showing</span><select class="pm-who" data-f="who" aria-label="Whose sightings"><option value="">You &amp; everyone you follow</option></select></label>
      <div class="pm-row"><span class="hint" data-f="n" aria-live="polite">Loading…</span></div>
      <div class="pm-filters" data-f="fbody"><select data-f="days" aria-label="When"><option value="0">All time</option><option value="365">Past year</option><option value="90">Past 3 months</option><option value="30">Past month</option><option value="7">Past week</option><option value="1">Past day</option></select>
        <label class="check"><input type="checkbox" data-f="rg"${st.rg ? " checked" : ""}> Research grade only</label></div>
      <div class="pm-chips" data-f="chips" aria-label="Groups"></div></div>`;
  if (!LF) { el.outerHTML = `<div class="err">The map couldn't load.</div>`; return null; }
  const map = LF.map(el, {worldCopyJump: true, zoomControl: false}); baseLayer(map); LF.control.zoom({position: "bottomright"}).addTo(map);
  new (LF.Control.extend({onAdd(){ const d = LF.DomUtil.create("div", "pm-over"); d.innerHTML = panel; LF.DomEvent.disableClickPropagation(d); LF.DomEvent.disableScrollPropagation(d); return d; }}))({position: "topleft"}).addTo(map);
  // a small button under Layers: every sighting ever, on iNaturalist's own map, for the area you're looking at
  new (LF.Control.extend({onAdd(){ const a = LF.DomUtil.create("a", "map-inat"); a.href = "https://www.inaturalist.org/observations?subview=map"; a.target = "_blank"; a.rel = "noopener";
    a.title = "Every sighting here, on iNaturalist"; a.textContent = "iNaturalist ↗"; LF.DomEvent.disableClickPropagation(a);
    a.addEventListener("click", () => { const b = map.getBounds(); a.href = "https://www.inaturalist.org/observations?" + new URLSearchParams({subview: "map", swlat: b.getSouth().toFixed(4), swlng: b.getWest().toFixed(4), nelat: b.getNorth().toFixed(4), nelng: b.getEast().toFixed(4)}); });
    return a; }}))({position: "topright"}).addTo(map);
  const f = k => q(`[data-f="${k}"]`);
  // − folds the panel down to one small button (remembered on this device); tapping it opens the panel again
  const setMin = on => { q(".pm-panel").classList.toggle("min", on); store.set("fd.mapMin.v1", on ? 1 : 0); };
  f("min").onclick = () => setMin(true); f("open").onclick = () => setMin(false);
  map.setView([39, -95], 3); const layer = LF.layerGroup().addTo(map);
  // the map fills the rest of the screen, down to the tab bar (⤢ makes it truly full screen)
  const fitH = () => { if (!document.body.contains(el)) return window.removeEventListener("resize", fitH); if (el.classList.contains("map-full") || !el.offsetParent) return;
    if (opt.height) { el.style.height = opt.height() + "px"; return map.invalidateSize(); }   // (inside someone's tree page: the page's height)
    const tb = document.querySelector(".tabbar"), bot = tb && tb.offsetHeight ? tb.offsetHeight : 0;
    el.style.height = Math.max(340, Math.round(innerHeight - (el.getBoundingClientRect().top + window.scrollY) - bot - 10)) + "px"; map.invalidateSize(); };
  window.addEventListener("resize", fitH); setTimeout(fitH, 30); setTimeout(fitH, 400);
  let people = null, obs = [], fitted = false, extra = null, big = false, tiles = null, logins = [];
  const grids = new Map(), whoTxt = () => f("who").selectedOptions[0]?.text || "Filters";
  const groupOf = o => ICONIC_GROUP[o.taxon?.iconic_taxon_name] || "other", color = g => (MAP_GROUPS.find(x => x[0] === g) || MAP_GROUPS[MAP_GROUPS.length - 1])[2];
  const nameOf = l => l === me ? (profile?.display_name || l) : people?.names.get(l)?.name || extra?.name || l;
  const popHTML = o => { const login = o.user?.login || "", l = login.toLowerCase();
    const sp = cap(o.taxon?.preferred_common_name || o.taxon?.name || "Unknown"), photo = o.photos?.[0]?.url ? String(o.photos[0].url).replace("/square.", "/small.") : "";
    const canDm = login && l !== me && (people?.kwero.has(l) || extra?.kwero), leafId = o.taxon?.min_species_taxon_id || ((o.taxon?.rank_level || 99) <= 10 ? o.taxon?.id : 0);
    const leaf = leafId && login ? `<a class="btn small lm-leaf" href="${l === me ? "#/tree" : "#/tree/" + encodeURIComponent(login)}?leaf=${leafId}" data-leaf="${leafId}" data-login="${esc(l)}" title="See this leaf on the tree" aria-label="See this leaf on the tree">${leafIcon}</a>` : "";
    return `<div class="pm-pop">${photo ? `<img src="${esc(photo)}" alt="">` : ""}<b>${esc(sp)}</b><small>${esc(nameOf(l))} · ${esc(fmtDate(String(o.observed_on || "").slice(0, 10)))}${o.obscured ? " · approximate" : ""}</small>
        <div class="row-wrap"><a class="btn small primary" href="${login ? (l === me ? "#/me" : "#/tree/" + encodeURIComponent(login)) + "?entry=" + o.id : "#/post/" + o.id}">Journal Entry</a>${leaf}${canDm ? `<a class="btn small" href="#/dm/${encodeURIComponent(login)}?obs=${o.id}">Message</a>` : ""}</div></div>`; };
  // Big lists (more sightings than pins can hold): iNaturalist draws every one of them as dots on map tiles, filtered the same way,
  // and tapping a dot opens the same popup (the dot is found in iNaturalist's matching UTFGrid tile).
  const inatQ = () => { const p = {user_id: logins.join(","), verifiable: "true"}; if (st.rg) p.quality_grade = "research";
    if (st.days) p.d1 = new Date(Date.now() - st.days * 864e5).toISOString().slice(0, 10);
    if (st.groups.size < MAP_GROUPS.length) p.iconic_taxa = [...Object.keys(ICONIC_GROUP).filter(k => st.groups.has(ICONIC_GROUP[k])), ...(st.groups.has("other") ? ["Chromista", "Protozoa", "unknown"] : [])].join(",");
    return new URLSearchParams(p).toString(); };
  const paintBig = () => { const qs = inatQ(); grids.clear();
    tiles = LF.tileLayer("https://api.inaturalist.org/v1/points/{z}/{x}/{y}.png?" + qs, {maxZoom: 19, zIndex: 20, attribution: "Sightings: iNaturalist"}).addTo(map);
    f("chips").innerHTML = MAP_GROUPS.map(([k, label, c]) => `<button type="button" class="pm-chip" data-g="${k}" aria-pressed="${st.groups.has(k)}" style="--c:${c}"><i></i>${label}</button>`).join("")
      + (st.groups.size < MAP_GROUPS.length ? `<button type="button" class="pm-chip pm-all" data-g="*">Show All</button>` : "");
    f("n").textContent = "Counting…";
    fetch("https://api.inaturalist.org/v1/observations?" + qs + "&per_page=0").then(r => r.json()).then(dd => { if (inatQ() !== qs) return; const n = dd.total_results || 0;
      f("n").textContent = `${n.toLocaleString()} sighting${n === 1 ? "" : "s"}`; f("sum").textContent = `${whoTxt()} · ${n.toLocaleString()}`; }).catch(() => { f("n").textContent = "Every sighting"; });
    const fo = focus && obs.find(o => o.id === focus);
    if (fo) { focus = 0; fitted = true; const [lng, lat] = fo.geojson.coordinates, m = LF.marker([lat, lng], {icon: pinIcon(color(groupOf(fo)), fo.obscured)}).bindPopup(popHTML(fo), {maxWidth: 220}).addTo(layer);
      setTimeout(() => { fitH(); map.setView([lat, lng], 15, {animate: false}); m.openPopup(); }, 60); }
    else if (!fitted && obs.length) { fitted = true; map.fitBounds(obs.map(o => [o.geojson.coordinates[1], o.geojson.coordinates[0]]), {paddingTopLeft: [24, 150], paddingBottomRight: [30, 30], maxZoom: 12}); } };
  map.on("click", async e => { if (!big || !tiles) return;
    const z = map.getZoom(), n2 = 2 ** z, p = map.project(e.latlng, z), tx = Math.floor(p.x / 256), ty = Math.floor(p.y / 256), qs = inatQ(), k = `${z}/${tx}/${ty}`;
    let g = grids.get(k); if (!g) { try { g = await (await fetch(`https://api.inaturalist.org/v1/points/${z}/${((tx % n2) + n2) % n2}/${ty}.grid.json?${qs}`)).json(); } catch(err) { return; } grids.set(k, g); }
    if (!g || !Array.isArray(g.grid) || !g.grid.length) return;
    const res = 256 / g.grid.length, cx = Math.floor((p.x - tx * 256) / res), cy = Math.floor((p.y - ty * 256) / res); let id = 0;
    for (let r = 0; r <= 5 && !id; r++) for (let dy = -r; dy <= r && !id; dy++) for (let dx = -r; dx <= r && !id; dx++) {   // the nearest dot within ~20px (iNaturalist's pins are drawn above their point)
      const row = g.grid[cy + dy]; if (!row) continue; let c = row.charCodeAt(cx + dx); if (!c) continue; if (c >= 93) c--; if (c >= 35) c--; c -= 32;
      const key = g.keys && g.keys[c]; if (key && g.data && g.data[key]) id = g.data[key].id; }
    if (!id) return;
    try { const r = await fetch("https://api.inaturalist.org/v2/observations?" + new URLSearchParams({id: String(id), fields: MAP_FIELDS})), o = r.ok ? (await r.json()).results?.[0] : null; if (!o) return;
      LF.popup({maxWidth: 220}).setLatLng(Array.isArray(o.geojson?.coordinates) ? [o.geojson.coordinates[1], o.geojson.coordinates[0]] : e.latlng).setContent(popHTML(o)).openOn(map); } catch(err) {} });
  const paint = () => { layer.clearLayers(); if (tiles) { map.removeLayer(tiles); tiles = null; } if (big) return paintBig();
    const cut = Date.now() - st.days * 864e5 - 864e5 / 2, counts = {}, marks = new Map();
    const keep = obs.filter(o => { const when = Date.parse(o.time_observed_at || o.observed_on || 0); if (st.days && when < cut && o.id !== focus) return false;
      if (st.rg && o.quality_grade !== "research") return false;
      const g = groupOf(o); counts[g] = (counts[g] || 0) + 1; return st.groups.has(g) || o.id === focus; });
    f("chips").innerHTML = MAP_GROUPS.filter(g => counts[g[0]]).map(([k, label, c]) => `<button type="button" class="pm-chip" data-g="${k}" aria-pressed="${st.groups.has(k)}" style="--c:${c}"><i></i>${label} <small>${counts[k] || 0}</small></button>`).join("")
      + (st.groups.size < MAP_GROUPS.length ? `<button type="button" class="pm-chip pm-all" data-g="*">Show All</button>` : "");
    const pts = [];
    keep.forEach(o => { const [lng, lat] = o.geojson.coordinates, c = color(groupOf(o));
      const m = LF.marker([lat, lng], {icon: pinIcon(c, o.obscured), riseOnHover: true}).bindPopup(popHTML(o), {maxWidth: 220});
      m.addTo(layer); pts.push([lat, lng]); marks.set(o.id, m); });
    f("n").textContent = `${keep.length.toLocaleString()} sighting${keep.length === 1 ? "" : "s"}${obs.length >= 3000 ? " (latest 3,000)" : ""}`;
    f("sum").textContent = `${whoTxt()} · ${keep.length.toLocaleString()}`;
    const fm = focus && marks.get(focus);
    if (fm) { focus = 0; fitted = true; setTimeout(() => { fitH(); map.setView(fm.getLatLng(), 15, {animate: false}); const pp = fm.getPopup(); if (pp) pp.options.autoPanPaddingTopLeft = LF.point(20, 150); fm.openPopup(); }, 60); }
    else if (!fitted && pts.length) { fitted = true; map.fitBounds(pts, {paddingTopLeft: [24, 150], paddingBottomRight: [30, 30], maxZoom: 12}); } };
  const options = () => { const sel = f("who"), others = [...people.names.keys()].filter(l => l !== me).sort((a, b) => nameOf(a).localeCompare(nameOf(b)));
    sel.innerHTML = `<option value="">You &amp; everyone you follow</option>` + (me ? `<option value="${esc(me)}">You</option>` : "")
      + others.map(l => `<option value="${esc(l)}">${esc(nameOf(l))}</option>`).join("") + (extra ? `<option value="${esc(extra.l)}">${esc(extra.name)}</option>` : "");
    sel.value = st.who; f("days").value = String(st.days); };
  const load = async () => { f("n").textContent = "Loading…"; layer.clearLayers(); if (tiles) { map.removeLayer(tiles); tiles = null; } obs = []; big = false; fitted = false;
    try {
      if (!people) people = await mapFollowing();
      // a link to someone you don't follow shows just their sightings (they're not added to the list of people you follow)
      if (st.who && !people.names.has(st.who) && !extra) { extra = {l: st.who, name: st.who, kwero: false};
        try { const { data: P } = await sb.from("profiles").select("inat_login, display_name").ilike("inat_login", st.who).limit(1);
          if (P && P[0]) { extra.name = P[0].display_name || P[0].inat_login; extra.kwero = true; } } catch(e) {} }
      options();
      logins = st.who ? [people.names.get(st.who)?.login || st.who] : [...people.names.values()].map(p => p.login);
      const got = logins.length ? await mapSightings(logins) : {obs: [], more: false}; obs = got.obs; big = got.more;
      // the sighting you came from, if it isn't among them: fetch it so it still gets its pin
      if (focus && !obs.some(o => o.id === focus)) { const qs = new URLSearchParams({id: String(focus), fields: MAP_FIELDS});
        const r = await fetch("https://api.inaturalist.org/v2/observations?" + qs, {headers: {Accept: "application/json"}}); const o = r.ok ? (await r.json()).results?.[0] : null;
        if (o && Array.isArray(o.geojson?.coordinates)) obs = [o, ...obs]; }
    } catch(e) { f("n").textContent = "Couldn't reach iNaturalist."; return; }
    if (!document.body.contains(el)) return;
    paint();
    if (!obs.length) f("n").textContent = st.who || people.names.size > 1 ? "No sightings with a location yet." : "No sightings yet. Follow people to see theirs."; };
  f("who").onchange = e => { st.who = e.target.value; focus = 0;
    if (opt.url) history.replaceState(null, "", "#/review/map" + (st.who ? "?who=" + encodeURIComponent(st.who) : "")); load(); };
  f("chips").onclick = e => { const b = e.target.closest("[data-g]"); if (!b) return; const g = b.dataset.g;
    if (g === "*") MAP_GROUPS.forEach(x => st.groups.add(x[0]));
    else if (st.groups.size === MAP_GROUPS.length) { st.groups.clear(); st.groups.add(g); }   // first tap: show only that group
    else if (st.groups.has(g)) { st.groups.delete(g); if (!st.groups.size) MAP_GROUPS.forEach(x => st.groups.add(x[0])); } else st.groups.add(g);
    paint(); };
  f("days").onchange = e => { st.days = +e.target.value; paint(); };
  f("rg").onchange = e => { st.rg = e.target.checked; paint(); };
  // the leaf button: on your own Tree tab it opens the leaf page right there; elsewhere it follows its link to the tree
  if (opt.onLeaf) el.addEventListener("click", e => { const b = e.target.closest(".lm-leaf"); if (!b) return; e.preventDefault(); map.closePopup(); opt.onLeaf(+b.dataset.leaf, b.dataset.login); });
  load();
  return {fit: fitH};
}
async function viewStream(){
  if (!session) return viewExplain("review");
  if (/^#\/(review|feed|stream)\/map/.test(location.hash)) return viewReviewMap();
  handFont();
  view.innerHTML = `<section class="lhead s-head hand-head"><h1 class="hand-title">Peer Review</h1>${reviewTabs("list")}<p class="hand-sub">posted in the past year by you &amp; the people you follow</p></section>
    <section class="feed-col journal" id="stream"><div class="empty">Loading…</div></section>`;
  const meId = session.user.id, me = (profile?.inat_login || "").toLowerCase(), names = new Map();
  const { data: F, error: fe } = await sb.from("friends").select("inat_login").eq("owner", meId);
  const box = $("#stream"); if (!box) return;
  if (fe) { box.innerHTML = `<div class="err">${esc(fe.message)}</div>`; return; }
  (F || []).forEach(r => names.set(r.inat_login.toLowerCase(), {login: r.inat_login, name: null}));
  names.delete(me);
  if (names.size) { const { data: P } = await sb.from("profiles").select("*").in("inat_login", [...names.values()].map(p => p.login));
    (P || []).forEach(p => { const n = names.get(String(p.inat_login).toLowerCase()); if (!n) return; if (p.display_name) n.name = p.display_name; n.avatar = p.avatar_url || null; }); }
  const friendsN = names.size;
  if (profile?.inat_login) names.set(me, {login: profile.inat_login, name: profile.display_name || profile.inat_login, avatar: profile.avatar_url || null, me: true});   // your own sightings show up too
  if (!names.size) { box.innerHTML = `<div class="card s-empty"><h2 style="font-size:20px">Nothing to Review Yet</h2>
      <p class="muted" style="margin:0">Follow people and their sightings from the past year will show up here, newest first.</p><div><a class="btn primary" href="#/me/following">Find People to Follow</a></div></div>`; return; }
  const since = new Date(Date.now() - 365 * 864e5).toISOString().slice(0, 10);   // nothing posted more than a year ago
  // "You're all caught up": a line under the posts that are new since you last opened Peer Review (remembered on this device)
  const SEEN = "fd.revSeen.v1:" + meId; let lastSeen = 0; try { lastSeen = +localStorage.getItem(SEEN) || 0; localStorage.setItem(SEEN, String(Date.now())); } catch(e) {}
  const MAX = 200;   // at most 200 posts, loaded 20 at a time as you scroll
  mountJournal(box, {logins: [...names.values()].map(p => p.login), names, since, sheets: true, byUpload: true, caughtUp: lastSeen, max: MAX,
    end: seen => seen ? (seen >= MAX ? `That's the latest ${MAX} posts.` : `That's everything from the past year.`) + (friendsN ? "" : ` <a href="#/me/following">Follow people</a> to see theirs too.`)
      : `No sightings in the past year${friendsN ? " from you or the people you follow" : ""}. ${friendsN ? "" : `<a href="#/me/following">Follow people</a> to see theirs.`}`});
}

// ---- The journal: sightings as notebook entries (used by the Feed and by your Journal on your profile page) ----
// opt: logins (iNat usernames), names (login → {login, name, me}), since (yyyy-mm-dd or null), end(seen) → text at the bottom,
// editable (only on your own profile: lets you write your own description on your posts).
const handFont = () => { if (!document.querySelector("link[data-hand]")) document.head.insertAdjacentHTML("beforeend",
  `<link rel="stylesheet" data-hand href="https://fonts.googleapis.com/css2?family=Caveat:wght@500;600&display=swap">`); };
const plainText = html => { try { return (new DOMParser().parseFromString(String(html || ""), "text/html").body.textContent || "").replace(/\s+\n/g, "\n").trim(); } catch(e) { return String(html || ""); } };
// where a sighting was, as just town, state/province, country: "Wellesley Rd, Swarthmore, PA 19081, US" → "Swarthmore, PA, US"
const STREET = /\b(rd|road|st|street|ave|avenue|dr|drive|ln|lane|blvd|boulevard|way|hwy|highway|ct|court|pl|place|pkwy|parkway|ter|terrace|cir|circle|trl|route|rte)\.?$/i;
const where = g => { const parts = String(g || "").split(",").map(x => x.trim().replace(/\s*\b[A-Z]?\d[\dA-Z -]*$/i, "").trim()).filter(Boolean);
  const keep = parts.filter((x, i) => !(i < parts.length - 1 && (/^\d/.test(x) || STREET.test(x))));   // drop street addresses and postcodes
  return keep.slice(-3).join(", "); };
// a ripped edge for a sheet of paper: a ragged line along the top and bottom (as a clip-path)
const tear = () => { const top = [], bot = []; let x = 0;
  while (x < 100) { top.push(`${x.toFixed(1)}% ${(Math.random() * 7).toFixed(1)}px`); x += 1.2 + Math.random() * 2.6; } top.push(`100% ${(Math.random() * 7).toFixed(1)}px`);
  x = 100; while (x > 0) { bot.push(`${x.toFixed(1)}% calc(100% - ${(Math.random() * 7).toFixed(1)}px)`); x -= 1.2 + Math.random() * 2.6; } bot.push(`0% calc(100% - ${(Math.random() * 7).toFixed(1)}px)`);
  return `polygon(${top.join(",")},${bot.join(",")})`; };
const firstSeen = new Map();   // "login:species id" → id of their first sighting of it (0 = none in what was checked)
// "Swarthmore, PA, US" → "Swarthmore, PA" (town and state fit on the post's one When · Where line; the full place shows on hover)
const townState = w => { const p = String(w || "").split(", "); return p.length >= 3 ? p.slice(0, -1).join(", ") : String(w || ""); };
function mountJournal(box, opt){
  handFont(); if (opt.sheets) box.classList.add("sheets");
  const meId = session ? session.user.id : null, names = opt.names, logins = opt.logins, since = opt.since;
  const dayKey = o => String(o.observed_on || "").slice(0, 10);
  const dayLabel = k => { const t = new Date(k + "T12:00:00"), now = new Date(); now.setHours(12, 0, 0, 0); const days = Math.round((now - t) / 864e5);
    return days <= 0 ? "Today" : days === 1 ? "Yesterday" : days < 7 ? t.toLocaleDateString(undefined, {weekday: "long"}) : t.toLocaleDateString(undefined, {month: "short", day: "numeric"}); };
  const clock = o => o.time_observed_at ? new Date(o.time_observed_at).toLocaleTimeString(undefined, {hour: "numeric", minute: "2-digit"}) : "";
  const longDay = k => { const t = new Date(k + "T12:00:00"), lbl = dayLabel(k), d = t.toLocaleDateString(undefined, {month: "short", day: "numeric", year: t.getFullYear() === new Date().getFullYear() ? undefined : "numeric"});
    return lbl === "Today" || lbl === "Yesterday" ? `${lbl}, ${d}` : t.toLocaleDateString(undefined, {weekday: "long", month: "short", day: "numeric", year: t.getFullYear() === new Date().getFullYear() ? undefined : "numeric"}); };
  const byObs = new Map();   // obs id -> {o, mine, inatDesc, note}
  // the photo on the left and its details beside it (like the leaf card), with the poster's own description and the comments
  const post = o => { const t = o.taxon || {}, ph = (o.photos || [])[0], login = o.user?.login || "", who = names.get(login.toLowerCase());
    // the person's name, not their username: their kwero display name, else the name on their iNaturalist profile, else the username
    const kn = who && who.name && who.name.toLowerCase() !== login.toLowerCase() ? who.name : "";
    const name = kn || (o.user?.name || "").trim() || (who && who.name) || login, n = Math.min(4, (o.photos || []).length);   // at most 4 photos per sighting
    const av = avatarHTML((who && who.avatar) || o.user?.icon_url, name);
    const dim = ph && ph.original_dimensions, sp = cap(t.preferred_common_name || t.name || "Unknown");
    const stamp = o.quality_grade === "research" ? `<span class="e-stamp">Research grade</span>` : "", mine = !!opt.editable && !!who?.me;   // descriptions are edited only from your own profile
    byObs.set(o.id, {o, mine, login, inatDesc: plainText(o.description), note: null});
    // the leaf button (top right, beside Message) opens this species on their tree; the leaf card links on to iNaturalist
    const leafA = t.id && (t.rank_level || 99) <= 10 ? `<a class="post-tree" href="#/tree/${encodeURIComponent(login)}?leaf=${t.min_species_taxon_id || t.id}" title="See this leaf on ${esc(name)}'s tree" aria-label="See this leaf on ${esc(name)}'s tree">${leafIcon}</a>` : "";
    const head = `<div class="e-head"><a class="e-who" href="#/tree/${encodeURIComponent(login)}" title="See ${esc(name)}'s tree">${av}<span class="e-name">${esc(name)}</span>${name.toLowerCase() !== login.toLowerCase() ? `<span class="e-at">@${esc(login)}</span>` : ""}</a>${leafA}${meId ? `<button type="button" class="e-dm" data-share="${o.id}" title="Send this sighting" aria-label="Send this sighting">${dmIcon}</button>` : ""}</div>`;
    const photo = ph ? `<div class="e-stack" data-n="${n}" data-i="0" tabindex="0" aria-label="${esc(sp)}: photo 1 of ${n}. Swipe or use the arrow keys for more."><figure class="post-ph e-photo"><span class="tape t1" aria-hidden="true"></span><span class="tape t2" aria-hidden="true"></span><img alt="${esc(sp)}" draggable="false"${dim && dim.width && dim.height ? ` style="aspect-ratio:${+dim.width}/${+dim.height}"` : ""} loading="lazy" src="${esc(String(ph.url).replace("/square.", "/large."))}">${n > 1 ? `<span class="post-n">1/${n}</span>` : ""}<span class="post-pop" aria-hidden="true">${eyeIcon}</span>${stamp}</figure><div class="e-swipe" hidden></div></div>` : "", side = !!opt.sheets;   // Peer Review: words on the left, the photo bigger on the right
    const own = !!profile?.inat_login && login.toLowerCase() === profile.inat_login.toLowerCase();   // no chirping your own sightings
    return `<article class="post entry${side ? " e-split" : ""}" data-obs="${o.id}"${own ? ` data-own="1"` : ""}>${side ? "" : head}
      <div class="e-body">
        ${side ? "" : photo}
        <div class="e-side">${side ? head : ""}
          <div class="e-row e-sp-row"><b class="e-sp${sp.length > 22 ? " long" : ""}" title="${esc(sp)}">${esc(sp)}</b></div>
          ${t.preferred_common_name && t.name ? `<div class="e-row e-sci"><i>${esc(t.name)}</i></div>` : ""}
          <dl class="e-facts"><dt><span>When</span></dt><dd><span>${esc(longDay(dayKey(o)).replace(/^([A-Za-z]{3})[A-Za-z]*/, "$1"))}${clock(o) ? ` · ${esc(clock(o))}` : ""}</span></dd>${where(o.place_guess) ? `<dt><span>Where</span></dt><dd title="${esc(o.place_guess)}">${mapLink(o) ? `<a class="e-where" href="${mapLink(o)}" title="${esc(o.place_guess)}: see it on your map"><span>${esc(townState(where(o.place_guess)))}</span></a>` : `<span>${esc(townState(where(o.place_guess)))}</span>`}</dd>` : ""}</dl>
          <div class="e-desc"></div>
          <div class="post-act">${own ? "" : `<button class="eye" type="button" aria-pressed="false" title="Chirp">${eyeIcon}<span>Chirp</span></button>`}<span class="eye-n"></span>
            ${meId ? `<button class="act c-tog c-icon" type="button" aria-pressed="false" title="Comment" aria-label="Comment">${commentIcon}<span class="c-n" hidden></span></button>` : ""}</div>
          <div class="e-comments"><ol class="c-list"></ol>
            <div class="post-meta c-bar"><button class="c-count" type="button" hidden></button></div>
            ${meId ? `<form class="c-form"><input class="c-in" maxlength="500" placeholder="Write a comment…" aria-label="Write a comment" autocomplete="off"><button class="c-go" type="submit">Post</button></form>` : ""}</div>
        </div>${side ? photo : ""}
      </div></article>`; };
  // which slide of a post shows: photos 0…n-1, then the description card (slide n) if there is one
  function slide(s, i){ if (!s) return; const d = byObs.get(+s.closest(".post")?.dataset.obs), ph = (d && d.o.photos || []).filter(p => p && p.url).slice(0, 4), n = Math.max(1, ph.length);
    const note = s.classList.contains("has-note"), last = n - 1 + (note ? 1 : 0); i = Math.max(0, Math.min(last, i || 0)); s.dataset.i = i;
    const onNote = note && i === n; s.classList.toggle("flip", onNote);
    const img = s.querySelector(".e-photo img"), k = onNote ? n - 1 : i, big = ph[k] ? String(ph[k].url).replace("/square.", "/large.") : null;
    if (img && big && img.getAttribute("src") !== big) { s.dataset.want = big; const nx = new Image(); nx.src = big;   // swap only once it's ready, so there's no blank moment
      (nx.decode ? nx.decode() : Promise.resolve()).catch(() => {}).then(() => { if (s.dataset.want === big) img.src = big; }); }
    const badge = s.querySelector(".post-n"); if (badge) badge.textContent = `${k + 1}/${n}`;
    const dots = s.querySelector(".e-swipe"); if (dots) { dots.hidden = last < 1;
      dots.innerHTML = last < 1 ? "" : Array.from({length: last + 1}, (_, j) => `<button type="button" class="e-sw${j === i ? " on" : ""}${note && j === n ? " d" : ""}" data-i="${j}" aria-label="${note && j === n ? "Description" : `Photo ${j + 1}`}"${j === i ? ` aria-current="true"` : ""}></button>`).join(""); }
    s.setAttribute("aria-label", onNote ? "Description. Swipe right or press the left arrow for the photo." : `Photo ${k + 1} of ${n}${last > 0 ? ". Swipe or use the arrow keys for more." : ""}`);
    if (last < 1) s.removeAttribute("tabindex"); else s.tabIndex = 0;
    const p0 = s.querySelector(".e-photo img"); if (p0 && ph[k + 1]) { const pre = new Image(); pre.src = String(ph[k + 1].url).replace("/square.", "/large."); } }
  // the description: the poster's note on kwero if they wrote one, otherwise their iNaturalist description; they can edit it here
  const paintDesc = el => { const d = byObs.get(+el.dataset.obs), box2 = el.querySelector(".e-desc"); if (!d || !box2) return;
    const text = d.note != null ? d.note : d.inatDesc;
    // with a photo, the description is a note card tucked behind it (a corner and a tab stick out; tap to bring it to the front)
    const stack = el.querySelector(".e-stack");
    if (stack) { stack.querySelector(".e-note")?.remove(); stack.classList.remove("flip", "has-note");
      if (text) { stack.classList.add("has-note"); stack.insertAdjacentHTML("afterbegin", `<div class="e-note" aria-label="Description"><p>${esc(text)}</p></div>`); }
      slide(stack, 0); }
    box2.innerHTML = (text && !stack ? `<p class="d-text"><span>${esc(text)}</span></p>` : "") + (d.mine ? `<button class="d-edit" type="button">${text ? "Edit Description" : "Add a Description"}</button>` : ""); };
  const editDesc = el => { const d = byObs.get(+el.dataset.obs), b = el.querySelector(".e-desc"), text = d.note != null ? d.note : d.inatDesc;
    b.innerHTML = `<textarea class="d-in" maxlength="2000" rows="${Math.max(2, Math.min(8, Math.ceil((text.length || 1) / 38)))}" aria-label="Description">${esc(text)}</textarea>
      <div class="d-btns"><button class="d-save" type="button">Save</button><button class="d-cancel" type="button">Cancel</button>${d.note != null && d.inatDesc ? `<button class="d-reset" type="button">Use My iNaturalist Description</button>` : ""}</div>`;
    const ta = b.querySelector(".d-in"); ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length); resnap(); };
  const saveDesc = async (el, reset) => { const d = byObs.get(+el.dataset.obs), b = el.querySelector(".e-desc"), val = reset ? "" : b.querySelector(".d-in").value.trim();
    const { error } = reset || val === d.inatDesc ? await sb.from("post_notes").delete().eq("owner", meId).eq("obs_id", d.o.id)
      : await sb.from("post_notes").upsert({obs_id: d.o.id, body: val}, {onConflict: "obs_id,owner"});
    if (error) return toast(error.message);
    d.note = reset || val === d.inatDesc ? null : val; paintDesc(el); resnap(); toast("Description saved"); };
  const loadNotes = async obs => { if (!obs.length) return;
    const { data: N } = await sb.from("post_notes").select("obs_id, owner, body").in("obs_id", obs.map(o => o.id));
    const owners = [...new Set((N || []).map(n => n.owner))], login = new Map();
    if (owners.length) { const { data: P } = await sb.from("profiles").select("id, inat_login").in("id", owners); (P || []).forEach(p => login.set(p.id, String(p.inat_login || "").toLowerCase())); }
    (N || []).forEach(n => { const d = byObs.get(+n.obs_id); if (d && login.get(n.owner) === d.login.toLowerCase()) d.note = n.body; });   // only the person who posted it can describe it
    obs.forEach(o => { const el = posts.querySelector(`[data-obs="${o.id}"]`); if (el) paintDesc(el); }); resnap(); };
  // comments (table comments: id, obs_id, owner, body); names come from kwero profiles
  const people = new Map(meId ? [[meId, "You"]] : []);
  // replies (like Strava): each comment has a Reply link; replies sit indented under the comment they answer (one level deep)
  const commentLi = c => { const who = people.get(c.owner) || "Someone"; if (blocked.has(c.owner)) return "";   // (people you blocked: their comments are hidden)
    return `<li data-c="${esc(c.id)}" data-owner="${esc(c.owner)}" data-who="${esc(who === "You" ? "" : who)}"${c.parent_id ? "" : ` class="c-top"`}><b>${esc(who)}</b> <span>${esc(c.body)}</span>${meId ? ` <button class="c-rep" type="button">Reply</button>` : ""}${meId && c.owner !== meId ? ` <button class="c-flag" type="button" title="Report or block" aria-label="Report or block">Report</button>` : ""}${c.owner === meId ? ` <button class="c-del" type="button" title="Delete your comment" aria-label="Delete your comment">×</button>` : ""}${c.parent_id ? "" : `<ol class="c-replies"></ol>`}</li>`; };
  const placeComment = (list, c) => { const par = c.parent_id && list.querySelector(`li.c-top[data-c="${c.parent_id}"] > .c-replies`);
    (par || list).insertAdjacentHTML("beforeend", commentLi(par ? c : {...c, parent_id: null})); };
  // comments are folded like Instagram: the newest one shows, and "View all N comments" (or Comment) opens the rest and the reply box
  const paintCount = el => { if (!el) return; const n = el.querySelectorAll(".c-list li[data-c]").length, b = el.querySelector(".c-count"), open = el.querySelector(".e-comments").classList.contains("open");
    if (b) { b.hidden = !n || (n === 1 && !open); b.textContent = open ? "Hide comments" : `View all ${n} comments`; }
    // folded, a post shows no comment text: just how many there are, beside the comment button
    const cn = el.querySelector(".c-n"); if (cn) { cn.textContent = n || ""; cn.hidden = !n; cn.parentElement.classList.toggle("has-n", !!n); cn.parentElement.setAttribute("aria-label", n ? `${n} comment${n === 1 ? "" : "s"}` : "Comment"); } };
  const toggleComments = (el, on) => { const c = el.querySelector(".e-comments"); on = on == null ? !c.classList.contains("open") : on; c.classList.toggle("open", on);
    const tg = el.querySelector(".c-tog"); if (tg) tg.setAttribute("aria-pressed", on); paintCount(el);
    if (on) { const i = c.querySelector(":scope > .c-form .c-in"); if (i) i.focus({preventScroll: true}); } resnap(); };
  const loadComments = async ids => { if (!ids.length) return;
    const { data: C } = await sb.from("comments").select("*").in("obs_id", ids).order("created_at");
    const need = [...new Set((C || []).map(c => c.owner))].filter(id => !people.has(id));
    if (need.length) { const { data: P } = await sb.from("profiles").select("id, display_name, inat_login").in("id", need); (P || []).forEach(p => people.set(p.id, p.display_name || p.inat_login || "Someone")); }
    (C || []).forEach(c => { const el = posts.querySelector(`[data-obs="${c.obs_id}"] .c-list`); if (el) placeComment(el, c); });
    ids.forEach(id => paintCount(posts.querySelector(`[data-obs="${id}"]`)));
    resnap(); };
  // Good eyes: who gave one to each post (table good_eyes: owner, obs_id)
  const eyes = new Map();   // obs id -> Set of user ids
  // who chirped: a few of their little photos sit beside the button, like kudos on Strava (yours first)
  const chirpers = new Map(meId && profile ? [[meId, profile]] : []);
  const loadChirpers = async ids => { const need = [...new Set(ids)].filter(id => !chirpers.has(id)); if (!need.length) return;
    const { data: P } = await sb.from("profiles").select("*").in("id", need); (P || []).forEach(p => chirpers.set(p.id, p)); };
  const paintEye = el => { const id = +el.dataset.obs, set = new Set([...(eyes.get(id) || [])].filter(u => !(el.dataset.own && u === meId))),   // (an old chirp on your own sighting isn't counted)
    mine = set.has(meId), b = el.querySelector(".eye");
    if (b) { b.setAttribute("aria-pressed", mine); b.querySelector("span").textContent = mine ? "Chirped" : "Chirp"; }
    const who = [...set].sort((a, b) => (b === meId) - (a === meId)).slice(0, 3).map(uid => chirpers.get(uid)).filter(Boolean);
    const names = [...set].map(uid => uid === meId ? "You" : (chirpers.get(uid)?.display_name || chirpers.get(uid)?.inat_login)).filter(Boolean);
    el.querySelector(".eye-n").innerHTML = set.size ? `<span class="chirpers" title="${esc(names.join(", "))}">${who.map(p => avatarHTML(p.avatar_url, p.display_name || p.inat_login, "mini-av")).join("")}</span>${set.size} chirp${set.size === 1 ? "" : "s"}` : ""; };
  const toggleEye = async (el, forceOn) => { if (el.dataset.own) return; if (!meId) { location.hash = "#/login?next=" + encodeURIComponent(location.hash.slice(2)); return; }
    const id = +el.dataset.obs, set = eyes.get(id) || new Set(); eyes.set(id, set);
    const on = !set.has(meId); if (forceOn && !on) return; if (on) set.add(meId); else set.delete(meId); paintEye(el);
    if (on) { const pop = el.querySelector(".post-pop"); if (pop) { pop.classList.remove("go"); void pop.offsetWidth; pop.classList.add("go"); } }
    const { error } = on ? await sb.from("good_eyes").insert({obs_id: id}) : await sb.from("good_eyes").delete().eq("owner", meId).eq("obs_id", id);
    if (error && !/duplicate/i.test(error.message)) { if (on) set.delete(meId); else set.add(meId); paintEye(el); toast(error.message); } };
  // keep the handwriting on the journal's ruled lines: rows of writing are one line (36px) tall; blocks and entries are padded
  // so whatever follows them starts on a line; the rules are moved to the handwriting's measured baseline
  const snap = () => { if (!document.body.contains(box) || !box.offsetParent) return;
    // one ruled page (profile), or one per torn sheet (Feed): line the writing up with each page's own rules
    (opt.sheets ? [...posts.querySelectorAll(".sheet")].map(sh => [sh, sh.querySelector(".sheet-posts")]) : [[box, posts]]).forEach(([pg, inner]) => snapPage(pg, inner)); };
  const snapPage = (pg, inner) => {
    const G = parseFloat(getComputedStyle(pg).getPropertyValue("--g")) || 36;   // the ruled line height (tighter on phones)
    const head = inner.querySelector(".e-head");
    if (head) { const p = document.createElement("span"); p.style.cssText = "display:inline-block;width:0;height:0;vertical-align:baseline"; head.appendChild(p);
      const base = p.getBoundingClientRect().top - head.getBoundingClientRect().top; p.remove();
      const top = head.getBoundingClientRect().top - pg.getBoundingClientRect().top - pg.clientTop;
      pg.style.setProperty("--gy", (top + base + 2 - (G - 1)).toFixed(1) + "px"); }
    const o0 = inner.getBoundingClientRect().top, up = v => { const r = ((Math.round(v * 2) / 2 % G) + G) % G; return r < .5 || G - r < .5 ? 0 : G - r; };
    inner.querySelectorAll(".entry").forEach(el => { const f = el.querySelector(".e-photo"), side = el.querySelector(".e-side"), body = el.querySelector(".e-body"), desc = el.querySelector(".e-desc");
      if (desc) { desc.style.paddingBottom = "0px"; desc.style.paddingBottom = up(desc.getBoundingClientRect().bottom - o0) + "px"; }
      if (f) { f.style.marginBottom = "0px"; f.style.width = ""; f.style.transition = "none"; f.style.transform = "none"; const r = f.getBoundingClientRect(); f.style.transform = ""; void f.offsetWidth; f.style.transition = "";
        if (side && (getComputedStyle(side).display === "contents" || side.getBoundingClientRect().top > r.top + 20)) {   // stacked (phone): what follows the photo starts on a line
          const b = (r.top + r.bottom) / 2 + f.offsetHeight / 2 - o0;   // the print is tilted a little: use its untilted bottom
          // the photo is square: shrink the print a few px so it ends 10px above a ruled line; the Chirp row then sits right under it, on the line
          const x = (G - up(b + 10)) % G; if (x > .5) f.style.width = (f.offsetWidth - x).toFixed(1) + "px";
          f.style.marginBottom = "10px"; } }
      if (body) { body.style.paddingBottom = "0px"; body.style.paddingBottom = up(body.getBoundingClientRect().bottom - o0) + "px"; }   // padding, not margin (a margin would leak out of the entry)
      el.style.paddingBottom = "0px"; const eb = el.getBoundingClientRect().bottom - o0; el.style.paddingBottom = up(eb) + "px"; }); };
  let snapT = 0; const resnap = () => { clearTimeout(snapT); snapT = setTimeout(snap, 60); };
  window.addEventListener("resize", resnap); if (document.fonts) { document.fonts.ready.then(resnap); document.fonts.addEventListener("loadingdone", resnap); }   // the handwriting font can arrive after the first layout
  let page = 1, total = Infinity, busy = false, seen = 0;
  box.innerHTML = `<div class="j-posts"></div><div class="empty s-end"${opt.sheets ? ` style="--tear:${tear()}"` : ""}>Loading…</div>`;
  const posts = box.querySelector(".j-posts"), endEl = box.querySelector(".s-end");
  posts.addEventListener("click", async e => { const t = e.target, el = t.closest(".post"); if (!el) return;
    if (t.closest(".c-tog") || t.closest(".c-count")) return toggleComments(el);
    const dot = t.closest(".e-sw"); if (dot) return slide(dot.closest(".e-stack"), +dot.dataset.i);
    if (t.closest(".e-stack") && swiped) { swiped = false; return; }   // a swipe isn't a tap
    const fl = t.closest(".c-flag"); if (fl) { const li = fl.closest("li"); return moderate({id: li.dataset.owner, name: li.dataset.who || "this person", kind: "comment", ref: li.dataset.c, after: () => { if (blocked.has(li.dataset.owner)) { li.remove(); paintCount(el); resnap(); } }}); }
    if (t.closest(".eye")) return toggleEye(el);
    if (t.closest(".d-edit")) return editDesc(el);
    if (t.closest(".d-cancel")) { paintDesc(el); return resnap(); }
    if (t.closest(".d-save")) return saveDesc(el, false);
    if (t.closest(".d-reset")) return saveDesc(el, true);
    const r = t.closest(".c-rep"); if (r) { const li = r.closest("li"), top = li.closest("li.c-top"); if (!top) return;
      el.querySelectorAll(".c-rf").forEach(x => x.remove());
      const name = li.dataset.who; top.querySelector(".c-replies").insertAdjacentHTML("beforeend", `<li class="c-rf"><form class="c-form" data-parent="${esc(top.dataset.c)}">
        <input class="c-in" maxlength="500" placeholder="Write a reply…" aria-label="Write a reply" autocomplete="off" value="${name ? "@" + esc(name) + " " : ""}"><button class="c-go" type="submit">Reply</button></form></li>`);
      const inp = top.querySelector(".c-rf .c-in"); inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length); resnap(); return; }
    const d = t.closest(".c-del"); if (d) { const li = d.closest("li"); const { error } = await sb.from("comments").delete().eq("id", li.dataset.c); if (error) return toast(error.message); li.remove(); paintCount(el); resnap(); } });
  posts.addEventListener("input", e => { if (e.target.closest(".d-in")) resnap(); });
  posts.addEventListener("load", e => { if (e.target.tagName === "IMG") resnap(); }, true);   // a photo without known dimensions changes height when it arrives
  posts.addEventListener("submit", async e => { const f = e.target.closest(".c-form"); if (!f) return; e.preventDefault();
    const inp = f.querySelector(".c-in"), body = inp.value.trim(), parent = f.dataset.parent || null; if (!body) return; inp.disabled = true;
    const row = {obs_id: +f.closest(".post").dataset.obs, body}; if (parent) row.parent_id = parent;
    let { data, error } = await sb.from("comments").insert(row).select().single();
    if (error && parent && /parent_id/.test(error.message)) { delete row.parent_id; ({ data, error } = await sb.from("comments").insert(row).select().single()); }   // (before replies.sql has been run)
    inp.disabled = false; if (error) return toast(error.message);
    const list = f.closest(".post").querySelector(".c-list");
    if (parent) { f.closest(".c-rf").remove(); placeComment(list, {...data, parent_id: data.parent_id || parent}); } else { inp.value = ""; placeComment(list, data); }
    paintCount(list.closest(".post")); resnap(); });
  posts.addEventListener("keydown", e => { if (e.key === "Escape" && e.target.closest(".c-rf")) { e.target.closest(".c-rf").remove(); resnap(); } });
  posts.addEventListener("dblclick", e => { const p = e.target.closest(".post-ph"); if (p) { e.preventDefault(); toggleEye(p.closest(".post"), true); } });   // double-tap the photo, like Instagram
  // Swipe through a post: each of its photos, then the description card (if it has one). Touch or mouse drag sideways,
  // the arrow keys when the photo has focus, or the dots under it. Vertical scrolling still works (touch-action: pan-y).
  let swiped = false, drag = null;
  posts.addEventListener("pointerdown", e => { const s = e.target.closest(".e-stack"); if (!s || e.button > 0 || e.target.closest(".e-sw, a, button")) return;
    drag = {s, id: e.pointerId, x: e.clientX, y: e.clientY, dx: 0, on: false}; });
  posts.addEventListener("pointermove", e => { if (!drag || e.pointerId !== drag.id) return; const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (!drag.on) { if (Math.abs(dx) < 8 || Math.abs(dx) < Math.abs(dy)) { if (Math.abs(dy) > 12) drag = null; return; }
      drag.on = true; try { drag.s.setPointerCapture(drag.id); } catch(_) {} drag.s.classList.add("dragging"); }
    e.preventDefault(); drag.dx = dx; drag.s.style.setProperty("--dx", Math.max(-90, Math.min(90, dx * .5)) + "px"); });
  const endDrag = e => { if (!drag || (e && e.pointerId !== drag.id)) return; const {s, dx, on} = drag; drag = null; if (!on) return;
    s.classList.remove("dragging"); s.style.removeProperty("--dx"); swiped = true; setTimeout(() => { swiped = false; }, 350);
    if (Math.abs(dx) > 40) slide(s, +s.dataset.i + (dx < 0 ? 1 : -1)); };
  posts.addEventListener("pointerup", endDrag); posts.addEventListener("pointercancel", endDrag);
  posts.addEventListener("keydown", e => { const s = e.target.closest && e.target.closest(".e-stack"); if (!s || e.target !== s) return;
    if (e.key === "ArrowRight" || e.key === "ArrowLeft") { e.preventDefault(); slide(s, +s.dataset.i + (e.key === "ArrowRight" ? 1 : -1)); } });
  // New Leaf: a sighting that was the first time its poster found that species (their earliest verifiable sighting of it) gets a stamp,
  // linked to that leaf on their tree. One iNaturalist request per person per page of posts.
  const markLeaves = async obs => {
    const by = new Map();
    obs.forEach(o => { const t = o.taxon || {}, l = String(o.user?.login || ""); if (!l || !t.id || (t.rank_level || 99) > 10 || o.quality_grade === "casual") return;
      if (!by.has(l)) by.set(l, new Map()); by.get(l).set(o.id, t.min_species_taxon_id || t.id); });
    for (const [l, m] of by) { const key = sp => l.toLowerCase() + ":" + sp;
      const need = [...new Set(m.values())].filter(sp => !firstSeen.has(key(sp)));
      for (let i = 0; i < need.length; i += 30) { const ids = need.slice(i, i + 30);
        try { const d = await inat("/observations", {user_login: l, taxon_id: ids.join(","), verifiable: "true", order_by: "observed_on", order: "asc", per_page: 200});
          (d.results || []).forEach(x => { const sp = x.taxon && (x.taxon.min_species_taxon_id || x.taxon.id); if (sp && !firstSeen.has(key(sp))) firstSeen.set(key(sp), x.id); });
          if ((d.total_results || 0) <= 200) ids.forEach(sp => { if (!firstSeen.has(key(sp))) firstSeen.set(key(sp), 0); });
        } catch(e) {} }
      for (const [oid, sp] of m) { if (firstSeen.get(key(sp)) !== oid) continue;
        const el = posts.querySelector(`[data-obs="${oid}"] .e-photo`); if (!el || el.querySelector(".e-leaf")) continue;
        el.insertAdjacentHTML("beforeend", `<a class="e-leaf" href="#/tree/${encodeURIComponent(l)}?leaf=${sp}" title="The first time @${esc(l)} found this species: a new leaf on their tree">${leafIcon}<span>New Leaf</span></a>`); } } };

  const fetchObs = (per, pg) => { const q = {user_id: logins.join(","), photos: "true", verifiable: "true", order_by: "observed_on", order: "desc", per_page: per, page: pg}; if (since) { if (opt.byUpload) q.created_d1 = since; else q.d1 = since; } if (opt.byUpload) q.order_by = "created_at"; if (opt.ids) q.id = opt.ids.join(","); return inat("/observations", q); };   // Peer Review: newest uploads first (so nobody's sighting gets missed); journals: by date seen
  let caught = false;
  const addObs = async obs => {   // write entries onto the page, then fill in descriptions, good eyes and comments
    if (opt.caughtUp && !opt.paged && !caught) { const i = obs.findIndex(o => Date.parse(o.created_at) <= opt.caughtUp);
      if (i >= 0) { caught = true;   // split this batch around the "caught up" line (it goes between sheets, never inside one)
        if (i > 0) await addObs(obs.slice(0, i));
        posts.insertAdjacentHTML("beforeend", `<div class="caught-up" role="note"><b>✓ You're all caught up</b> <small>· ${posts.querySelector("[data-obs]") ? "older posts below" : "nothing new since last time"}</small></div>`);
        return addObs(obs.slice(i)); } }
    if (!opt.sheets) posts.insertAdjacentHTML("beforeend", obs.map(post).join(""));
    else obs.forEach(o => { const login = String(o.user?.login || "").toLowerCase(), last = posts.lastElementChild;
      if (last && last.dataset.login === login) { const sh = last.querySelector(".sheet"); sh.classList.add("multi"); sh.querySelector(".sheet-posts").insertAdjacentHTML("beforeend", post(o)); }   // same person again: same sheet
      else posts.insertAdjacentHTML("beforeend", `<div class="sheet-wrap" data-login="${esc(login)}"><div class="sheet" style="--tear:${tear()}"><div class="sheet-posts">${post(o)}</div></div></div>`); });
    obs.forEach(o => { const el = posts.querySelector(`[data-obs="${o.id}"]`); if (el) paintDesc(el); });
    snap();
    if (obs.length) { const { data: E } = await sb.from("good_eyes").select("obs_id, owner").in("obs_id", obs.map(o => o.id));
      (E || []).forEach(r => { if (!eyes.has(+r.obs_id)) eyes.set(+r.obs_id, new Set()); eyes.get(+r.obs_id).add(r.owner); });
      await loadChirpers((E || []).map(r => r.owner)).catch(() => {});
      obs.forEach(o => { const el = posts.querySelector(`[data-obs="${o.id}"]`); if (el) paintEye(el); });
      loadComments(obs.map(o => o.id)); loadNotes(obs); markLeaves(obs); } };
  // A paged journal (your profile): a few entries per page, numbered like a real notebook (page 1 = your first sightings, the
  // last page = the latest). It opens on the last page; flip back for older ones, or jump straight to a page number.
  if (opt.paged) { const per = opt.paged; let pages = 0, cur = 0, busyP = false;
    posts.insertAdjacentHTML("afterend", `<nav class="j-pager" hidden aria-label="Journal pages"><button type="button" class="j-turn" data-d="-1">‹ Flip back</button>
      <form class="j-pno"><span class="j-pw">Page</span> <input class="j-num" type="text" inputmode="numeric" autocomplete="off" aria-label="Page number: type one to jump to it" title="Click and type a page number"> of <span></span>
        <button type="submit" class="j-go" hidden>Go to page <b></b></button></form><button type="button" class="j-turn" data-d="1">Flip forward ›</button></nav>`);
    const pager = box.querySelector(".j-pager"), still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    // the page number is itself the box you type in: write another number and a "Go" button appears under it
    const num = pager.querySelector(".j-num"), goBtn = pager.querySelector(".j-go"), want = () => { const v = parseInt(num.value, 10); return v >= 1 && v <= pages ? v : 0; };
    const sizeNum = () => { num.style.width = Math.max(1, String(num.value || cur).length) + 0.9 + "ch"; };
    const syncGo = () => { const v = want(); goBtn.hidden = !v || v === cur; goBtn.querySelector("b").textContent = v || ""; sizeNum(); };
    const paint = () => { pager.hidden = pages < 1; num.value = cur; pager.querySelector(".j-pno span:not(.j-pw)").textContent = pages;
      pager.querySelector('[data-d="-1"]').disabled = cur <= 1; pager.querySelector('[data-d="1"]').disabled = cur >= pages; syncGo(); };
    // a page = its sightings + their photos, loaded before turning (no blank moment); the pages either side are loaded ahead, so turning is quick
    const ahead = new Map(), pics = d => Promise.race([Promise.all((d.results || []).map(o => (o.photos || [])[0]).filter(Boolean).map(ph => new Promise(r => { const i = new Image(); i.onload = i.onerror = r; i.src = String(ph.url).replace("/square.", "/large."); }))), sleep(2500)]);
    const getPage = p => { if (!ahead.has(p)) { const pr = fetchObs(per, pages - p + 1).then(async d => { await pics(d); return d; }); pr.catch(() => ahead.delete(p)); ahead.set(p, pr); } return ahead.get(p); };
    const show = async (p, dir) => { p = Math.max(1, Math.min(pages || 1, Math.round(p))); if (busyP || (p === cur && pages)) return; busyP = true;
      try { let d; if (pages) d = await getPage(p); else { d = await fetchObs(per, 1);
          pages = Math.ceil(Math.min(d.total_results || 0, 10000) / per); p = Math.max(1, pages); await pics(d); ahead.set(p, Promise.resolve(d)); }   // the newest sightings are the last page
        if (!still && cur) { posts.className = "j-posts j-out" + (dir < 0 ? "-back" : "-fwd"); await sleep(150); }
        posts.style.minHeight = posts.offsetHeight + "px";   // keep the page's height while it's swapped, so the screen doesn't jump
        posts.after(pager); if (opt.head && posts.contains(opt.head)) opt.head.remove();   // (lift the controls off the old page first)
        posts.innerHTML = ""; cur = p; await Promise.race([addObs((d.results || []).slice().reverse()), sleep(120)]);   // oldest at the top of the page, like writing it down (the page is in at once; chirps fill in, waited on only briefly)
        const sh = posts.querySelectorAll(".sheet"); if (sh.length) {   // (the page turner stays below the paper, on the dark background)
          if (opt.head && !opt.head.closest(".jb-index")) { sh[0].prepend(opt.head); sh[0].classList.add("has-bar"); } }
        if (!still && dir) { posts.className = "j-posts j-in" + (dir < 0 ? "-back" : "-fwd"); setTimeout(() => { posts.className = "j-posts"; resnap(); }, 260); } else posts.className = "j-posts";   // (re-measure once the page has stopped moving)
        posts.style.minHeight = ""; endEl.innerHTML = pages ? "" : opt.end(0); paint(); resnap();
        [cur - 1, cur + 1].forEach(q => { if (q >= 1 && q <= pages) getPage(q).catch(() => {}); });
      } catch(e) { posts.style.minHeight = ""; posts.className = "j-posts"; endEl.innerHTML = `<span class="err">Couldn't reach iNaturalist.</span>`; }
      busyP = false; };
    pager.addEventListener("click", e => { const b = e.target.closest(".j-turn"); if (b && !b.disabled) show(cur + +b.dataset.d, +b.dataset.d); });
    num.addEventListener("input", () => { num.value = num.value.replace(/\D/g, "").slice(0, 5); syncGo(); });
    num.addEventListener("focus", () => num.select());
    num.addEventListener("blur", () => setTimeout(() => { if (!want() || want() === cur) { num.value = cur; syncGo(); } }, 200));   // left blank or unchanged: put the current page back
    num.addEventListener("keydown", e => { if (e.key === "Escape") { num.value = cur; syncGo(); num.blur(); } });
    pager.querySelector(".j-pno").addEventListener("submit", e => { e.preventDefault(); const p = want(); if (p && p !== cur) { goBtn.hidden = true; num.blur(); show(p, p < cur ? -1 : 1); } });
    show(1, 0);
    return {resnap, go: n => show(n, n < cur ? -1 : 1), turn: d => show(cur + d, d), pages: () => pages}; }
  const more = async () => {
    if (busy || seen >= total || !document.body.contains(box)) return; busy = true;
    try { const d = await fetchObs(20, page);
      total = Math.min(d.total_results || 0, opt.max || 10000); const obs = (d.results || []).slice(0, Math.max(0, total - seen)); seen += obs.length; page++;
      await addObs(obs);
      if (!obs.length) total = seen;
      endEl.innerHTML = seen < total ? "" : opt.end(seen);
    } catch(e) { endEl.innerHTML = `<span class="err">Couldn't reach iNaturalist.</span> <button class="btn small" type="button">Try Again</button>`; const b = endEl.querySelector("button"); if (b) b.onclick = () => { endEl.textContent = "Loading…"; more(); }; }
    busy = false;
  };
  more();
  // keep loading older sightings as you scroll down
  const io = new IntersectionObserver(es => { if (!document.body.contains(box)) return io.disconnect(); if (es.some(e => e.isIntersecting)) more(); }, {rootMargin: "800px"});
  io.observe(endEl);
  return {resnap};
}

// Feed › Tracking: who you track, who tracks you, and people from your leagues
async function viewTracking(){
  if (!requireAuth("me/following")) return;
  view.innerHTML = `<section class="lhead"><a class="eyebrow back" href="#/me">← Your Profile</a><h1>Following</h1>
      <p class="muted" style="margin:0">Follow anyone by their iNaturalist username and their sightings show up in Peer Review. They don't have to follow you back.</p></section>
    <section class="card" style="gap:8px"><form id="f-add" class="f-add"><label for="f-login">Follow someone<input id="f-login" placeholder="Their iNaturalist username" autocomplete="off" autocapitalize="off"></label>
      <button class="btn primary" type="submit">Follow</button></form><div class="err" id="f-err" hidden></div></section>
    <section class="list" id="t-mine"><div class="empty">Loading…</div></section>
    <section class="list" id="t-them"></section>
    <section class="list" id="t-league"></section>`;
  const meId = session.user.id, me = (profile?.inat_login || "").toLowerCase();
  const row = (p, btn) => `<div class="item friend" data-login="${esc(p.login)}">
      <a class="f-who" href="#/tree/${encodeURIComponent(p.login)}" title="See ${esc(p.name || p.login)}'s profile"><div class="avatar" data-av>${esc((p.name || p.login || "?")[0].toUpperCase())}</div><div><h3>${esc(p.name || p.login)}</h3>
        <div class="meta">@${esc(p.login)} · <span data-sp>… species</span></div></div></a>
      <div class="row-wrap">${btn}</div></div>`;
  const fill = async box => { for (const el of box.querySelectorAll("[data-login]")) { const login = el.dataset.login;
      try { const u = await findInatUser(login); if (!document.body.contains(el)) return;
        if (u?.icon_url) el.querySelector("[data-av]").outerHTML = `<img class="avatar" alt="" src="${esc(u.icon_url)}">`;
        el.querySelector("[data-sp]").textContent = u ? (await inat("/observations/species_counts", {user_id: u.id, verifiable: "true", per_page: 1})).total_results.toLocaleString() + " species" : "not found on iNaturalist";
      } catch(e) { const sp = el.querySelector("[data-sp]"); if (sp) sp.textContent = ""; } } };
  const load = async () => {
    const [F, T, M] = await Promise.all([
      sb.from("friends").select("inat_login").eq("owner", meId).order("created_at", {ascending: false}),
      me ? sb.from("friends").select("owner").ilike("inat_login", likeEsc(me)) : Promise.resolve({data: []}),
      sb.from("league_members").select("league_id").eq("user_id", meId)]);
    if (F.error) { $("#t-mine").innerHTML = `<div class="err">${esc(F.error.message)}</div>`; return; }
    const mine = (F.data || []).map(r => r.inat_login), tracked = new Set(mine.map(l => l.toLowerCase()));
    // names for everyone involved, from kwero profiles
    const trackerIds = (T.data || []).map(r => r.owner).filter(id => id !== meId);
    const leagueIds = (M.data || []).map(r => r.league_id);
    const [PM, PT, LM] = await Promise.all([
      mine.length ? sb.from("profiles").select("display_name, inat_login").in("inat_login", mine) : Promise.resolve({data: []}),
      trackerIds.length ? sb.from("profiles").select("id, display_name, inat_login").in("id", trackerIds) : Promise.resolve({data: []}),
      leagueIds.length ? sb.from("league_members").select("profile:profiles(display_name, inat_login)").in("league_id", leagueIds) : Promise.resolve({data: []})]);
    const nm = new Map((PM.data || []).map(p => [String(p.inat_login).toLowerCase(), p.display_name]));
    const box1 = $("#t-mine"), box2 = $("#t-them"), box3 = $("#t-league"); if (!box1) return;
    box1.innerHTML = `<h2 class="t-h">Following <span>${mine.length}</span></h2>` + (mine.length ? mine.map(l => row({login: l, name: nm.get(l.toLowerCase())}, `<button class="btn small" type="button" data-untrack>Unfollow</button>`)).join("")
      : `<div class="empty">You're not following anyone yet. Add someone above.</div>`);
    const trackers = (PT.data || []).filter(p => p.inat_login);
    box2.innerHTML = `<h2 class="t-h">Followers <span>${trackerIds.length}</span></h2>` + (trackers.length ? trackers.map(p => row({login: p.inat_login, name: p.display_name},
        tracked.has(p.inat_login.toLowerCase()) ? `<span class="chip">Following ✓</span>` : `<button class="btn small primary" type="button" data-track>Follow Back</button>`)).join("")
      : `<div class="empty">Nobody's following you yet. Share your tree to get some followers.</div>`);
    const seenL = new Set(), mates = [];
    (LM.data || []).forEach(m => { const l = m.profile?.inat_login, k = String(l || "").toLowerCase(); if (!l || k === me || tracked.has(k) || seenL.has(k)) return; seenL.add(k); mates.push({login: l, name: m.profile.display_name}); });
    box3.innerHTML = mates.length ? `<h2 class="t-h">From Your Leagues</h2>` + mates.map(p => row(p, `<button class="btn small primary" type="button" data-track>Follow</button>`)).join("") : "";
    view.querySelectorAll("[data-untrack]").forEach(b => b.onclick = async () => { b.disabled = true; await untrack(b.closest("[data-login]").dataset.login); load(); });
    view.querySelectorAll("[data-track]").forEach(b => b.onclick = async () => { b.disabled = true; const l = b.closest("[data-login]").dataset.login, { error } = await track(l);
      if (error) { toast(error.message); b.disabled = false; return; } toast("Following @" + l); load(); });
    for (const bx of [box1, box2, box3]) await fill(bx);
  };
  $("#f-add").onsubmit = async e => { e.preventDefault(); const err = $("#f-err"); err.hidden = true;
    const say = m => { err.textContent = m; err.hidden = false; };
    const login = $("#f-login").value.trim().replace(/^@/, ""); if (!login) return;
    let u = null; try { u = await findInatUser(login); } catch(x) {}
    if (!u) return say(`No iNaturalist user named "${login}".`);
    if (u.login.toLowerCase() === me) return say("That's you!");
    const { error } = await track(u.login); if (error) return say(error.message);
    $("#f-login").value = ""; toast("Following @" + u.login); load(); };
  load();
}

function leagueItem(L, km){
  return `<a class="item" href="#/l/${esc(L.code)}"><div><h3>${esc(L.name)}</h3>
    <div class="meta">${esc(FORMATS[L.format]?.label)} · ${esc(whatCounts(L))} · ${esc(whereText(L))} · ${esc(dateText(L))} · ${L.research_grade ? "Research grade only" : "Any verifiable sighting"}</div></div>
    <span class="row-wrap" style="flex:none">${!isActive(L) && km == null ? `<span class="chip ended">Ended</span>` : ""}<span class="chip${L.visibility==="public"?"":" gold"}">${km === 0 ? "You're in this area" : km != null ? (km < 10 ? km.toFixed(1) : Math.round(km)) + " km away" : L.visibility==="public"?"Public":"Private"}</span></span></a>`;
}

const haversine = (a, b) => { const R = 6371, r = x => x*Math.PI/180, dLat = r(b.lat-a.lat), dLng = r(b.lng-a.lng);
  const h = Math.sin(dLat/2)**2 + Math.cos(r(a.lat))*Math.cos(r(b.lat))*Math.sin(dLng/2)**2; return 2*R*Math.asin(Math.sqrt(h)); };
const placeCoords = new Map();
async function fillPlaceCoords(leagues){
  const need = [...new Set(leagues.filter(l => l.place?.id && l.place.lat == null && !placeCoords.has(l.place.id)).map(l => l.place.id))];
  for (let i = 0; i < need.length; i += 30) {
    try { const d = await inat("/places/" + need.slice(i, i+30).join(","), {});
      (d.results||[]).forEach(p => placeCoords.set(p.id, latlng(p.location))); } catch(e){}
  }
}
function leagueCenter(L){
  if (L.patch?.lat != null) return {lat:L.patch.lat, lng:L.patch.lng};
  if (L.place?.lat != null) return {lat:L.place.lat, lng:L.place.lng};
  const c = L.place?.id && placeCoords.get(L.place.id);
  return c && c.lat != null ? c : null;
}
async function viewExplore(){
  view.innerHTML = joinHead("public") + `<section class="list">
    <div class="card" style="padding:14px;gap:10px">
      <div class="two">
        <label for="x-q">Search<input id="x-q" placeholder="League name, group or place: warblers, Boston…" autocomplete="off"></label>
        <label for="x-fmt">Format<select id="x-fmt"><option value="">Any format</option>${Object.entries(FORMATS).map(([k,f])=>`<option value="${k}">${f.label}</option>`).join("")}</select></label>
      </div>
      <div class="row-wrap">
        <button class="btn small" id="x-near" type="button">Near Me</button>
        <label style="flex-direction:row;align-items:center;gap:6px" for="x-dist">within<select id="x-dist" style="width:auto"><option value="25">25 km</option><option value="50" selected>50 km</option><option value="100">100 km</option><option value="250">250 km</option><option value="1000">1,000 km</option></select></label>
        <label class="check" for="x-any"><input type="checkbox" id="x-any" checked> Include leagues open anywhere</label>
        <span class="hint" id="x-status"></span>
      </div>
    </div>
    <div id="x-results" class="list"><div class="empty">Loading…</div></div></section>`;
  const { data, error } = await sb.from("leagues").select("*").eq("visibility","public").gte("d2", today()).order("created_at",{ascending:false}).limit(200);
  const out = $("#x-results");
  if (error) { out.innerHTML = `<div class="err">${esc(error.message)}</div>`; return; }
  const all = data || [];
  if (!all.length) { out.innerHTML = `<div class="empty">No public leagues running right now. <a href="${session?"#/new":"#/login?next=new"}">Start the first one.</a></div>`; return; }
  let me = null, inside = new Set();
  const draw = () => {
    const q = $("#x-q").value.trim().toLowerCase(), fmt = $("#x-fmt").value, maxKm = +$("#x-dist").value, any = $("#x-any").checked;
    let rows = all.filter(L => (!fmt || L.format === fmt) &&
      (!q || [L.name, L.description, whatCounts(L), L.place?.name].join(" ").toLowerCase().includes(q)));
    const withDist = rows.map(L => { const c = leagueCenter(L) || (L.place?.id && inside.has(L.place.id) ? me : null);
      const km = !me || !c ? null : L.place?.id && inside.has(L.place.id) && !L.patch ? 0 : haversine(me, c);
      return {L, c, km}; });
    let html = "";
    if (me) {
      const near = withDist.filter(x => x.km != null && x.km <= maxKm).sort((a,b) => a.km - b.km);
      const open = withDist.filter(x => !x.c);
      html += `<h2 style="font-size:18px">Near You</h2>` + (near.length ? near.map(x => leagueItem(x.L, x.km)).join("") : `<div class="empty">No location-based leagues within ${maxKm} km.</div>`);
      if (any) html += `<h2 style="font-size:18px">Open Anywhere</h2>` + (open.length ? open.map(x => leagueItem(x.L)).join("") : `<div class="empty">None match.</div>`);
    } else {
      html = withDist.filter(x => any || x.c).map(x => leagueItem(x.L)).join("") || `<div class="empty">No leagues match your filters.</div>`;
    }
    out.innerHTML = html;
  };
  ["x-q","x-fmt","x-dist","x-any"].forEach(id => $("#"+id).addEventListener(id==="x-q" ? "input" : "change", draw));
  $("#x-near").onclick = () => {
    if (!navigator.geolocation) return toast("Location isn't available in this browser");
    $("#x-status").textContent = "Finding you…";
    navigator.geolocation.getCurrentPosition(async pos => {
      me = {lat:pos.coords.latitude, lng:pos.coords.longitude};
      $("#x-status").textContent = "Sorted by distance";
      $("#x-near").classList.add("primary");
      try { const d = 0.01, n = await inat("/places/nearby", {nelat:me.lat+d, nelng:me.lng+d, swlat:me.lat-d, swlng:me.lng-d, per_page:100});
        [...(n.results?.standard||[]), ...(n.results?.community||[])].forEach(pl => inside.add(pl.id)); } catch(e){}
      await fillPlaceCoords(all); draw();
    }, () => { $("#x-status").textContent = "Couldn't get your location"; });
  };
  draw();
}

// Generic iNaturalist search box (taxa or places)
function searchBox(input, results, kind, onPick){
  let t, seq = 0;
  input.addEventListener("input", () => {
    clearTimeout(t);
    const q = input.value.trim();
    if (q.length < 2) { results.hidden = true; return; }
    t = setTimeout(async () => {
      const my = ++seq;
      try {
        const d = await inat(kind==="taxa" ? "/taxa/autocomplete" : "/places/autocomplete", {q, per_page:8});
        if (my !== seq) return;
        const rs = d.results || [];
        results.innerHTML = rs.length ? rs.map((r,i) => kind==="taxa"
          ? `<button type="button" class="result" data-i="${i}">${r.default_photo?`<img src="${esc(r.default_photo.square_url)}" alt="">`:`<span class="ph"></span>`}<span><b>${esc(r.preferred_common_name || r.name)}</b><small>${esc(r.rank)} · <i>${esc(r.name)}</i></small></span></button>`
          : `<button type="button" class="result" data-i="${i}"><span><b>${esc(r.display_name || r.name)}</b></span></button>`).join("")
          : `<div class="result muted">No matches</div>`;
        results.hidden = false;
        results.querySelectorAll("[data-i]").forEach(b => b.onclick = () => {
          const r = rs[+b.dataset.i];
          onPick(kind==="taxa" ? {id:r.id, name: r.preferred_common_name ? `${cap(r.preferred_common_name)}` : r.name} : {id:r.id, name:r.display_name || r.name, ...latlng(r.location)});
          input.value = ""; results.hidden = true;
        });
      } catch(e){ results.innerHTML = `<div class="result err">Couldn't reach iNaturalist</div>`; results.hidden = false; }
    }, 250);
  });
  document.addEventListener("click", e => { if (!results.contains(e.target) && e.target !== input) results.hidden = true; });
}
const latlng = loc => { const [a,b] = String(loc||"").split(",").map(Number); return isFinite(a) && isFinite(b) && loc ? {lat:a, lng:b} : {}; };
// Title Case for names, keeping little joining words small ("Crows, Jays, and Magpies", not "And")
const cap = s => String(s).replace(/(^|\s)(\S+)/g, (m, sp, w, i) => sp + (i > 0 && /^(and|or|of|the|in|on|with|for|a|an)$/i.test(w) ? w.toLowerCase() : w[0].toUpperCase() + w.slice(1)));
// Leaflet is loaded as window.L; leagues are also called L inside views, so keep our own handle.
const LF = window.L;
// Map style (the Layers menu on every map, saved on this device): the street map, or satellite imagery with (each switchable)
// labels & roads (Esri's reference layers on top, like a hybrid map) and US state lines
const mapStyle = () => store.get("fd.mapStyle.v1") === "sat" ? "sat" : "street";
const mapOpt = k => store.get("fd.map" + k + ".v1") !== false;   // "Labels", "Lines": on unless turned off
let usStates = null;
// a ⤢ button on every map: the map takes over the whole screen (✕ or Esc to come back)
function mapFullButton(map){
  const Full = LF.Control.extend({onAdd(){ const b = LF.DomUtil.create("button", "map-fs"); b.type = "button"; b.title = "Full screen"; b.setAttribute("aria-label", "Full screen map"); b.innerHTML = "⤢";
    LF.DomEvent.disableClickPropagation(b);
    const set = on => { const el = map.getContainer(); el.classList.toggle("map-full", on); document.body.classList.toggle("map-open", on); b.innerHTML = on ? "✕" : "⤢"; b.title = on ? "Exit full screen" : "Full screen";
      setTimeout(() => map.invalidateSize(), 60); if (on) { document.addEventListener("keydown", esc); window.addEventListener("hashchange", off, {once: true}); } else document.removeEventListener("keydown", esc); };
    const esc = e => { if (e.key === "Escape" && !document.querySelector(".leafbox")) set(false); }, off = () => set(false);
    b.onclick = () => set(!map.getContainer().classList.contains("map-full")); return b; }});
  new Full({position: "topright"}).addTo(map);
}   // /us-states.json (US Census state outlines, simplified), loaded once when a satellite map first needs it
function baseLayer(map){
  mapFullButton(map);
  // the layers are redrawn in place when the Layers menu on the map changes them
  const on = []; let gen = 0;
  const draw = () => { const my = ++gen; on.splice(0).forEach(l => map.removeLayer(l)); const add = l => { on.push(l.addTo(map)); return l; };
    if (mapStyle() !== "sat") return add(LF.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {maxZoom: 18, attribution: "&copy; OpenStreetMap contributors"}));
    const esri = s => `https://server.arcgisonline.com/ArcGIS/rest/services/${s}/MapServer/tile/{z}/{y}/{x}`;
    add(LF.tileLayer(esri("World_Imagery"), {maxZoom: 18, attribution: "Imagery &copy; Esri, Maxar, Earthstar Geographics" + (mapOpt("Labels") ? ", labels &copy; Esri" : "") + (mapOpt("Lines") ? " · State lines: US Census Bureau" : "")}));
    if (mapOpt("Labels")) { add(LF.tileLayer(esri("Reference/World_Transportation"), {maxZoom: 18})); add(LF.tileLayer(esri("Reference/World_Boundaries_and_Places"), {maxZoom: 18})); }
    if (mapOpt("Lines")) (usStates = usStates || fetch("/us-states.json").then(r => r.ok ? r.json() : null).catch(() => null))
      .then(g => { if (g && my === gen) add(LF.geoJSON(g, {interactive: false, style: {color: "#fff", weight: 1.4, opacity: .85, fill: false}})); }); };
  draw();
  // Layers menu on the map itself: Street Map / Satellite, and (on satellite) Labels & roads, State lines. Remembered on this device.
  const Ctl = LF.Control.extend({onAdd(){ const d = LF.DomUtil.create("div", "map-ly"); LF.DomEvent.disableClickPropagation(d); LF.DomEvent.disableScrollPropagation(d);
    const paint = () => { const sat = mapStyle() === "sat";
      d.innerHTML = `<button type="button" class="map-ly-btn" aria-expanded="${d.classList.contains("open")}" title="Map layers">Layers</button>
        <div class="map-ly-menu" role="group" aria-label="Map layers"${d.classList.contains("open") ? "" : " hidden"}>
          <label><input type="radio" name="ly" value="street"${sat ? "" : " checked"}> Street map</label>
          <label><input type="radio" name="ly" value="sat"${sat ? " checked" : ""}> Satellite</label>
          <label class="sub${sat ? "" : " off"}"><input type="checkbox" data-o="Labels"${mapOpt("Labels") ? " checked" : ""}${sat ? "" : " disabled"}> Labels &amp; roads</label>
          <label class="sub${sat ? "" : " off"}"><input type="checkbox" data-o="Lines"${mapOpt("Lines") ? " checked" : ""}${sat ? "" : " disabled"}> State lines</label></div>`; };
    paint();
    d.addEventListener("click", e => { if (e.target.closest(".map-ly-btn")) { d.classList.toggle("open"); paint(); } });
    d.addEventListener("change", e => { const t = e.target; if (t.name === "ly") store.set("fd.mapStyle.v1", t.value); else if (t.dataset.o) store.set("fd.map" + t.dataset.o + ".v1", t.checked); paint(); draw(); });
    return d; }});
  new Ctl({position: "topright"}).addTo(map);
}
function patchMap(el, patch, onPick){
  if (!LF) { el.hidden = true; return null; }
  el.hidden = false;
  const map = LF.map(el, {scrollWheelZoom:false});
  baseLayer(map);
  const style = {color:"#b4472f", weight:2, fillColor:"#b4472f", fillOpacity:.12};
  let circle = null, dot = null;
  const set = p => {
    if (circle) { circle.remove(); dot.remove(); }
    if (!p) { map.setView([42.3, -71.8], 8); return; }
    map.setView([p.lat, p.lng], 12);
    circle = LF.circle([p.lat, p.lng], {...style, radius:p.radius_km*1000}).addTo(map);
    dot = LF.circleMarker([p.lat, p.lng], {radius:5, color:"#b4472f", fillColor:"#b4472f", fillOpacity:1}).addTo(map);
    map.fitBounds(circle.getBounds(), {padding:[12,12]});
  };
  set(patch);
  if (onPick) map.on("click", e => onPick(+e.latlng.lat.toFixed(4), +e.latlng.lng.toFixed(4)));
  setTimeout(() => map.invalidateSize(), 50);
  return {set};
}

function viewNew(){
  if (!requireAuth("new")) return;
  const st = {taxa:[{id:3,name:"Birds"}], exclude:[], place:null, patch:null};
  const yr = today().slice(0,4);
  view.innerHTML = `${backLink("#/leagues", "Your Leagues")}<div class="card">
    <div class="eyebrow">New league</div><h1 style="font-size:30px">Set Up Your League</h1>
    <form id="nForm">
      <label for="n-name">League name<input id="n-name" maxlength="60" required placeholder="Weekend Warblers"></label>
      <label for="n-desc">Description <span class="hint">Optional</span><textarea id="n-desc" maxlength="280" placeholder="House rules, trash talk, prizes…"></textarea></label>
      <div><div class="hint" style="font-weight:600;font-size:13px;margin-bottom:6px">Format</div>
        <div class="opts">${Object.entries(FORMATS).map(([k,f],i)=>`<label class="opt"><input type="radio" name="fmt" value="${k}" ${i===0?"checked":""}><span>${f.label}<small>${f.blurb}</small></span></label>`).join("")}</div></div>
      <div class="card" style="padding:14px;gap:10px">
        <b>What counts</b>
        <div class="row-wrap" id="n-chips"></div>
        <div class="search"><input id="n-taxon" placeholder="Search any group or species: warblers, trout, oaks…" autocomplete="off"><div class="results" id="n-taxon-r" hidden></div></div>
        <div class="row-wrap"><span class="hint">Quick add:</span>${PRESETS.map(p=>`<button type="button" class="btn small" data-preset="${p.id}">${p.name}</button>`).join("")}</div>
        <label class="check" for="n-exmode"><input type="checkbox" id="n-exmode"> Next pick <b>excludes</b> a group instead (e.g. birds, minus gulls)</label>
        <p class="hint" style="margin:0">Leave empty to count all life.</p>
      </div>
      <div class="card" style="padding:14px;gap:10px">
        <b>Where <span class="hint">(optional)</span></b>
        <div class="row-wrap" id="n-where"></div>
        <div class="search"><input id="n-place" placeholder="Limit to a place: Massachusetts, Middlesex County, Acadia…" autocomplete="off"><div class="results" id="n-place-r" hidden></div></div>
        <div class="row-wrap"><button type="button" class="btn small" id="n-patch">Center on My Location</button><button type="button" class="btn small" id="n-pick">Pick a Spot on a Map</button>
          <label style="flex-direction:row;align-items:center;gap:6px" for="n-radius">Radius<input id="n-radius" type="number" min="0.5" max="50" step="0.5" value="5" style="width:80px"> km</label></div>
        <p class="hint" style="margin:0">A patch is one fixed circle that applies to everyone in the league.</p>
        <div id="n-map" class="map" hidden></div><p class="hint" id="n-maphint" style="margin:0" hidden>Tap the map to move the center.</p>
      </div>
      <div class="two">
        <label for="n-d1"><span id="n-d1l">Start date</span><input id="n-d1" type="date" required value="${today()}"></label>
        <label for="n-d2" id="n-d2w">End date<input id="n-d2" type="date" value="${yr}-12-31"></label>
      </div>
      <label class="check" for="n-rg"><input id="n-rg" type="checkbox"> Research-grade only <span class="hint">(community-confirmed IDs; stricter)</span></label>
      <label class="check" for="n-dim"><input id="n-dim" type="checkbox"> Variety rule <span class="hint">(extra species from a genus a player already has count half, so nobody wins by grinding one group)</span></label>
      <div><div class="hint" style="font-weight:600;font-size:13px;margin-bottom:6px">Who can join</div>
        <div class="opts">
          <label class="opt"><input type="radio" name="vis" value="private" checked><span>Private<small>Join by invite link</small></span></label>
          <label class="opt"><input type="radio" name="vis" value="public"><span>Public<small>Listed in Public Leagues; anyone can join</small></span></label>
        </div></div>
      <label for="n-max">Member limit <span class="hint">Leave blank for no limit</span><input id="n-max" type="number" min="2" max="10000" step="1" placeholder="No limit" style="max-width:180px"></label>
      <label for="n-pass" id="n-passw">Password <span class="hint">Optional extra lock for private leagues</span><input id="n-pass" type="text" autocomplete="off" maxlength="40"></label>
      <div class="err" id="n-err" hidden></div>
      <button class="btn primary" type="submit">Create League</button>
    </form></div>`;
  const drawChips = () => {
    $("#n-chips").innerHTML = st.taxa.map((t,i)=>`<span class="chip">${esc(t.name)}<button type="button" aria-label="Remove" data-rm="t${i}">×</button></span>`).join("")
      + st.exclude.map((t,i)=>`<span class="chip ex">minus ${esc(t.name)}<button type="button" aria-label="Remove" data-rm="x${i}">×</button></span>`).join("")
      || `<span class="muted">All life</span>`;
    $("#n-where").innerHTML = (st.place ? `<span class="chip">${esc(st.place.name)}<button type="button" data-rm="place">×</button></span>` : "")
      + (st.patch ? `<span class="chip">Within ${st.patch.radius_km} km of the pin<button type="button" data-rm="patch">×</button></span>` : "")
      || `<span class="muted">Anywhere</span>`;
    view.querySelectorAll("[data-rm]").forEach(b => b.onclick = () => {
      const k = b.dataset.rm;
      if (k==="place") st.place = null; else if (k==="patch") { st.patch = null; $("#n-map").hidden = true; $("#n-maphint").hidden = true; }
      else if (k[0]==="t") st.taxa.splice(+k.slice(1),1); else st.exclude.splice(+k.slice(1),1);
      drawChips();
    });
  };
  const addTaxon = t => {
    const ex = $("#n-exmode").checked, list = ex ? st.exclude : st.taxa;
    if (!list.some(x=>x.id===t.id)) list.push(t);
    $("#n-exmode").checked = false; drawChips();
  };
  searchBox($("#n-taxon"), $("#n-taxon-r"), "taxa", addTaxon);
  searchBox($("#n-place"), $("#n-place-r"), "places", p => { st.place = p; drawChips(); });
  view.querySelectorAll("[data-preset]").forEach(b => b.onclick = () => addTaxon(PRESETS.find(p=>p.id===+b.dataset.preset)));
  let pm = null;
  const radius = () => Math.min(50, Math.max(0.5, +$("#n-radius").value || 5));
  const setPatch = (lat, lng) => { st.patch = {lat, lng, radius_km:radius(), label:"pin"}; showMap(); drawChips(); };
  const showMap = () => {
    $("#n-map").hidden = false; $("#n-maphint").hidden = false;
    if (!pm) pm = patchMap($("#n-map"), st.patch, setPatch); else pm.set(st.patch);
  };
  $("#n-patch").onclick = () => {
    if (!navigator.geolocation) return toast("Location isn't available in this browser");
    navigator.geolocation.getCurrentPosition(pos => setPatch(+pos.coords.latitude.toFixed(4), +pos.coords.longitude.toFixed(4)),
      () => toast("Couldn't get your location. Pick a spot on the map instead."));
  };
  $("#n-pick").onclick = () => { showMap(); toast("Tap the map to drop the center"); };
  $("#n-radius").onchange = () => { if (st.patch) { st.patch.radius_km = radius(); pm && pm.set(st.patch); drawChips(); } };
  const sync = () => {
    const big = $("input[name=fmt]:checked").value === "bigday";
    $("#n-d2w").hidden = big; $("#n-d1l").textContent = big ? "Big Day date" : "Start date";
    $("#n-passw").hidden = $("input[name=vis]:checked").value !== "private";
  };
  $("#nForm").addEventListener("change", sync); sync(); drawChips();
  $("#nForm").onsubmit = async e => {
    e.preventDefault();
    const err = $("#n-err"); err.hidden = true;
    const fmt = $("input[name=fmt]:checked").value, vis = $("input[name=vis]:checked").value;
    let d1 = $("#n-d1").value, d2 = fmt==="bigday" ? d1 : ($("#n-d2").value || d1);
    if (d2 < d1) [d1, d2] = [d2, d1];
    const { data, error } = await sb.rpc("create_league", {
      p_name:$("#n-name").value.trim(), p_description:$("#n-desc").value.trim(), p_visibility:vis,
      p_password: vis==="private" ? $("#n-pass").value : "", p_format:fmt, p_taxa:st.taxa, p_exclude_taxa:st.exclude,
      p_place:st.place, p_patch:st.patch, p_d1:d1, p_d2:d2, p_research_grade:$("#n-rg").checked, p_max_members: +$("#n-max").value >= 2 ? Math.floor(+$("#n-max").value) : null });
    if (error) { err.textContent = error.message; err.hidden = false; return; }
    if ($("#n-dim").checked) { const { error: e2 } = await sb.from("leagues").update({diminish: true}).eq("id", data.id);
      if (e2) { toast("League created, but the variety rule isn't switched on yet (league_variety.sql)"); location.hash = "#/l/" + data.code; return; } }
    toast("League created"); location.hash = "#/l/" + data.code;
  };
}

async function viewLeague(code){
  view.innerHTML = `<div class="empty">Loading league…</div>`;
  const { data: L } = await sb.from("leagues").select("*").eq("code", code).maybeSingle();
  if (!L) return viewJoin(code);
  const { data: mem } = await sb.from("league_members").select("user_id, profile:profiles(display_name, inat_login)").eq("league_id", L.id);
  const members = (mem||[]).map(m => ({user_id:m.user_id, display_name:m.profile?.display_name, inat_login:m.profile?.inat_login}));
  const isMember = session && members.some(m=>m.user_id===session.user.id);
  const isOwner = session && L.owner_id === session.user.id;
  const invite = location.origin + "/l/" + L.code;
  view.innerHTML = `
    <section class="lhead">${isMember ? backLink("#/leagues", "Your Leagues") : backLink(session ? "#/join" : "#/explore", session ? "Join a League" : "Public Leagues", true)}
      <div class="eyebrow">${esc(FORMATS[L.format].label)}</div>
      <h1>${esc(L.name)}</h1>
      ${L.description ? `<p class="muted" style="margin:0;max-width:60ch">${esc(L.description)}</p>` : ""}
      <div class="row-wrap">
        <span class="chip">${esc(whatCounts(L))}</span><span class="chip">${esc(dateText(L))}</span>
        ${L.place ? `<span class="chip">${esc(L.place.name)}</span>` : ""}${L.patch ? `<span class="chip">Within ${L.patch.radius_km} km patch</span>` : ""}
        ${L.diminish ? `<span class="chip" title="Extra species from a genus a player already has count half">Variety rule</span>` : ""}
        ${L.research_grade ? `<span class="chip gold" title="Only sightings the iNaturalist community has confirmed count">Research grade only</span>` : `<span class="chip" title="Any verifiable iNaturalist sighting counts, confirmed or not">Any verifiable sighting</span>`}
        <span class="chip${L.visibility==="public"?"":" gold"}">${L.visibility==="public"?"Public":"Private"}${L.has_password?" · password":""}</span>
        <span class="chip">${members.length}${L.max_members ? " / " + L.max_members : ""} member${members.length===1&&!L.max_members?"":"s"}</span>
      </div>
      <div class="row-wrap">
        ${isMember ? `<button class="btn primary" id="l-invite" type="button">Copy Invite Link</button>` : session
          ? `<button class="btn primary" id="l-join" type="button">Join League</button>` : `<a class="btn primary" href="#/login?next=${encodeURIComponent("l/"+L.code)}">Sign In to Join</a>`}
        <button class="btn" id="l-refresh" type="button">Refresh</button><button class="btn" id="l-share" type="button">Share Standings</button><span class="hint" id="l-upd" aria-live="polite"></span>
        ${isMember && !isOwner ? `<button class="btn danger" id="l-leave" type="button">Leave</button>` : ""}
        ${isOwner ? `<a class="btn" href="#/l/${esc(L.code)}/edit">Edit League</a><button class="btn danger" id="l-delete" type="button">Delete League</button>` : ""}
      </div>
      ${L.patch ? `<div id="l-map" class="map" aria-label="Map of the league patch"></div><p class="hint" style="margin:0">Only sightings inside the circle (${L.patch.radius_km} km) count.</p>` : ""}
      <div id="l-confirm"></div>
    </section>
    <section class="board" id="board"></section>
    <section class="card" id="ledger" hidden>
      <div class="row-wrap" style="justify-content:space-between"><h2 id="ledgerTitle" style="font-size:20px"></h2>
        <div class="tabs" id="ledgerTabs"><button class="tab" type="button" data-f="all" aria-pressed="true">All</button><button class="tab" type="button" data-f="only" aria-pressed="false">Only Them</button></div></div>
      <div class="species" id="species"></div>
    </section>
    <section class="card" id="l-recent"><h2 style="font-size:20px">Recent Sightings</h2><div class="lr-grid" id="lr-grid"><div class="empty">Loading…</div></div></section>
    <section class="card" id="l-chat"><h2 style="font-size:20px">League Chat</h2><div id="lc-body"><div class="empty">Loading…</div></div></section>
    <p class="muted" style="font-size:12px;text-align:center">Data from <a href="https://www.inaturalist.org" target="_blank" rel="noopener">iNaturalist</a>. New sightings can take a few minutes to appear.</p>`;
  if (L.patch) patchMap($("#l-map"), L.patch);
  if ($("#l-invite")) $("#l-invite").onclick = () => copy(invite, "Invite link copied" + (L.has_password ? " (share the password separately)" : ""));
  if ($("#l-join")) $("#l-join").onclick = async () => {
    const { error } = await sb.rpc("join_league", {p_code:L.code});
    if (error) return toast(error.message);
    if (!profile?.inat_login) { toast("Joined! Now link your iNaturalist username."); location.hash = "#/me?next=" + encodeURIComponent("l/"+L.code); return; }
    toast("Joined"); viewLeague(code);
  };
  const confirmBox = (msg, label, fn) => {
    $("#l-confirm").innerHTML = `<div class="card" style="padding:12px;flex-direction:row;align-items:center;flex-wrap:wrap;gap:10px"><span>${msg}</span><button class="btn danger small" id="c-yes" type="button">${label}</button><button class="btn small" id="c-no" type="button">Cancel</button></div>`;
    $("#c-no").onclick = () => $("#l-confirm").innerHTML = ""; $("#c-yes").onclick = fn;
  };
  if ($("#l-leave")) $("#l-leave").onclick = () => confirmBox("Leave this league?", "Leave", async () => {
    await sb.from("league_members").delete().eq("league_id", L.id).eq("user_id", session.user.id); location.hash = "#/leagues"; });
  if ($("#l-delete")) $("#l-delete").onclick = () => confirmBox("Delete this league for everyone? This can't be undone.", "Delete", async () => {
    const { error } = await sb.from("leagues").delete().eq("id", L.id); if (error) return toast(error.message); toast("League deleted"); location.hash = "#/leagues"; });
  let ranked = [], selected = null, filter = "all";
  const unit = FORMATS[L.format].unit;
  const drawBoard = () => {
    const max = Math.max(1, ...ranked.map(p=>p.score)); let prev = null, rank = 0;
    $("#board").innerHTML = ranked.length ? ranked.map((p,i) => {
      if (!p.error && p.score !== prev) { rank = i+1; prev = p.score; }
      const av = p.icon ? `<img class="avatar" src="${esc(p.icon)}" alt="">` : `<div class="avatar">${esc((p.name||"?")[0].toUpperCase())}</div>`;
      const sub = p.error ? `<div class="err" style="font-size:13px">${esc(p.error)}</div>` :
        `<div class="sub">@${esc(p.login)} · ${p.species.length} species${p.onlyCount?` · ${p.onlyCount} only-you`:""}</div><div class="bar"><i style="width:${(p.score/max*100).toFixed(1)}%"></i></div>`;
      return `<button type="button" class="prow${!p.error&&rank===1&&p.score>0?" first":""}${selected===p.key?" sel":""}" data-k="${esc(p.key)}">
        <div class="rank">${p.error?"–":rank}</div>${av}<div class="who"><div class="name">${esc(p.name)}</div>${sub}</div>
        <div class="score"><b>${p.error?"–":p.score}</b><span>${unit}</span></div></button>`;
    }).join("") : `<div class="empty">No members yet.</div>`;
    $("#board").querySelectorAll(".prow").forEach(b => b.onclick = () => { selected = b.dataset.k; drawBoard(); drawLedger(); });
  };
  const drawLedger = () => {
    const p = ranked.find(x=>x.key===selected) || ranked.find(x=>!x.error);
    if (!p) { $("#ledger").hidden = true; return; }
    selected = p.key; $("#ledger").hidden = false; $("#ledgerTitle").innerHTML = `${esc(p.name)}'s species <a class="tlink" href="#/tree/${encodeURIComponent(p.login)}">See their tree</a>`;
    const list = p.species.filter(s => filter==="all" || s.only).sort((a,b)=>(b.only-a.only)||(b.pts-a.pts)||a.common.localeCompare(b.common));
    $("#species").innerHTML = list.length ? list.map(s => `<a class="sp" href="https://www.inaturalist.org/taxa/${s.id}" target="_blank" rel="noopener">
      ${s.photo?`<img src="${esc(s.photo)}" alt="" loading="lazy">`:`<div class="ph"></div>`}
      <div class="t"><b>${esc(cap(s.common||""))}</b><i>${esc(s.sci)}</i><span class="pts">${L.format==="rarity"?`+${s.pts} pt${s.pts>1?"s":""}`:`${s.n} sighting${s.n === 1 ? "" : "s"}`}${s.half ? " · counts ½" : ""}</span>${s.only?`<span class="only">Only Them</span>`:""}</div></a>`).join("")
      : `<div class="empty">${filter==="only" ? "Nothing only this player has yet." : "No species yet. Time to get outside."}</div>`;
  };
  $("#ledgerTabs").onclick = e => { const b = e.target.closest(".tab"); if (!b) return; filter = b.dataset.f;
    $("#ledgerTabs").querySelectorAll(".tab").forEach(t=>t.setAttribute("aria-pressed", t===b)); drawLedger(); };
  // Standings: the last ones this device saw show at once, then fresh ones from iNaturalist replace them (players load 4 at a time).
  const KEY = "kw:st:" + L.code, who = members.map(m => m.user_id).sort().join();
  const upd = t => { const e = $("#l-upd"); if (e) e.textContent = t; };
  const since = t => { const m = Math.round((Date.now() - t) / 6e4); return m < 1 ? "just now" : m < 60 ? m + " min ago" : m < 1440 ? Math.round(m / 60) + " h ago" : Math.round(m / 1440) + " days ago"; };
  const load = async (force) => {
    if (force) cache.clear();
    let old = null; try { old = JSON.parse(localStorage.getItem(KEY) || "null"); } catch(e) {}
    if (old && (old.who !== who || !Array.isArray(old.p))) old = null;
    // nothing on this device yet: use the standings the last member saved to kwero (shared cache), if they match today's members
    if (!old && !force) { try { const { data: S } = await sb.rpc("league_standings_get", {p_code: L.code}); const s = S && S[0];
      if (s && s.payload && s.payload.who === who && Array.isArray(s.payload.p)) old = {...s.payload, t: Date.parse(s.updated_at)}; } catch(e) {} }
    if (old && !force) {
      ranked = score(L.format, old.p, L.diminish); drawBoard(); drawLedger();
      if (Date.now() - old.t < 120000) return upd("Updated " + since(old.t));
      upd("Updated " + since(old.t) + " · checking for new sightings…");
    } else {
      upd(members.length ? "Loading sightings…" : "");
      $("#board").innerHTML = members.map(m=>`<div class="prow"><div class="rank">·</div><div class="avatar"></div><div class="who"><div class="name">${esc(m.display_name||"Player")}</div><div class="sub">Loading sightings…</div></div><div></div></div>`).join("") || `<div class="empty">No members yet.</div>`;
    }
    const players = await pool(members, 4, m => loadPlayer(L, m));
    if (old && players.length && players.every(p => p.error)) return upd("Couldn't reach iNaturalist. Showing standings from " + since(old.t) + ".");
    ranked = score(L.format, players, L.diminish); drawBoard(); drawLedger(); upd("Updated just now");
    const slim = players.map(p => ({key:p.key, login:p.login, name:p.name, icon:p.icon, error:p.error,
        species: p.species.map(s => ({id:s.id, sci:s.sci, common:s.common, obs:s.obs, photo:s.photo, n:s.n}))}));
    // members also save them to kwero, so the next visitor on any device sees them straight away (at most once a minute per league)
    if (isMember && !players.some(p => p.error)) { const payload = {who, p: slim}; if (JSON.stringify(payload).length < 450000) sb.rpc("save_league_standings", {p_code: L.code, p_payload: payload}).then(() => {}, () => {}); }
    try {
      localStorage.setItem(KEY, JSON.stringify({t: Date.now(), who, p: slim}));
      const ks = Object.keys(localStorage).filter(k => k.startsWith("kw:st:")).map(k => { try { return [k, JSON.parse(localStorage.getItem(k)).t || 0]; } catch(e) { return [k, 0]; } });
      ks.sort((a, b) => b[1] - a[1]).slice(8).forEach(([k]) => localStorage.removeItem(k));   // keep the 8 most recent leagues
    } catch(e) {}
  };
  $("#l-refresh").onclick = () => load(true);
  // ---- league home: recent sightings that count, and the league's group chat (members only; needs league_chat.sql) ----
  const logins = members.map(m => m.inat_login).filter(Boolean), nameOf = id => { const m = members.find(x => x.user_id === id); return m?.display_name || m?.inat_login || "Someone"; };
  const loadRecent = async () => { const g = $("#lr-grid"); if (!g) return;
    if (!logins.length) { g.innerHTML = `<div class="empty">No sightings yet.</div>`; return; }
    try { const d = await inat("/observations", {...obsParams(L), user_id: logins.join(","), photos: "true", per_page: 12, order_by: "created_at", order: "desc"});
      const rs = (d.results || []).filter(o => o.photos?.[0]);
      g.innerHTML = rs.length ? rs.map(o => { const who = members.find(m => (m.inat_login || "").toLowerCase() === (o.user?.login || "").toLowerCase());
        return `<a class="lr" href="#/post/${o.id}"><img loading="lazy" alt="" src="${esc(String(o.photos[0].url).replace("/square.", "/small."))}"><b>${esc(cap(o.taxon?.preferred_common_name || o.taxon?.name || "Unknown"))}</b><small>${esc(who?.display_name || o.user?.login || "")} · ${esc(ago(o.created_at))}</small></a>`; }).join("")
        : `<div class="empty">No sightings yet. Time to get outside.</div>`;
    } catch(e) { g.innerHTML = `<div class="err">Couldn't reach iNaturalist. Tap Refresh to try again.</div>`; } };
  loadRecent(); let refreshChat = () => {};
  $("#l-share").onclick = async () => { const top = ranked.filter(p => !p.error).slice(0, 3);
    const txt = top.length && top[0].score > 0 ? `${L.name} on kwero: ` + top.map((p, i) => `${i + 1}. ${p.name} (${p.score})`).join(", ") : `Join ${L.name} on kwero`;
    if (navigator.share && /Mobi|iPhone|Android/i.test(navigator.userAgent)) { try { await navigator.share({title: L.name + " · kwero", text: txt, url: invite}); return; } catch(e) { if (e.name === "AbortError") return; } }
    try { await navigator.clipboard.writeText(txt + "\n" + invite); toast("Standings copied. Paste them anywhere"); } catch(e) { window.prompt("Copy this:", txt + " " + invite); } };
  const cb = $("#lc-body");
  if (cb && !isMember) cb.innerHTML = `<p class="muted" style="margin:0">${session ? "Join the league to chat with the other players." : "Sign in and join the league to chat with the other players."}</p>`;
  else if (cb) {
    cb.innerHTML = `<ol class="lc-list" id="lc-list"></ol><form class="lc-form" id="lc-f"><input id="lc-in" maxlength="1000" placeholder="Message the league…" autocomplete="off" aria-label="Message the league"><button class="btn primary small" type="submit">Send</button></form>`;
    let lastKey = null;   // null: nothing painted yet (so an empty chat still shows its empty state)
    const paintChat = async () => { const list = $("#lc-list"); if (!list) return false;
      const { data, error } = await sb.from("league_chat").select("id, sender, body, created_at").eq("league_id", L.id).order("created_at", {ascending: false}).limit(60);
      if (error) { cb.innerHTML = `<p class="muted" style="margin:0">${/league_chat|schema cache|relation/i.test(error.message) ? "League chat switches on once league_chat.sql has been run in Supabase." : esc(error.message)}</p>`; return false; }
      const rows = (data || []).filter(m => !blocked.has(m.sender)).reverse(), key = rows.map(m => m.id).join();
      if (key === lastKey) return true; lastKey = key;
      const near = list.scrollHeight - list.scrollTop - list.clientHeight < 60;
      list.innerHTML = rows.length ? rows.map(m => { const mine = m.sender === session.user.id;
        return `<li class="lc-m${mine ? " mine" : ""}" data-id="${m.id}" data-s="${m.sender}">${mine ? "" : `<b>${esc(nameOf(m.sender))}</b>`}<span>${esc(m.body)}</span><small>${esc(ago(m.created_at))}${mine ? ` · <button type="button" class="linkish lc-del">Delete</button>` : ` · <button type="button" class="linkish lc-rep">Report or block</button>`}</small></li>`; }).join("")
        : `<li class="empty">No messages yet. Say hi to the league!</li>`;
      if (near || list.dataset.first !== "1") { list.scrollTop = list.scrollHeight; list.dataset.first = "1"; }
      return true; };
    $("#lc-f").onsubmit = async e => { e.preventDefault(); const i = $("#lc-in"), body = i.value.trim(); if (!body) return; i.disabled = true;
      const { error } = await sb.from("league_chat").insert({league_id: L.id, body}); i.disabled = false;
      if (error) return toast(/league_chat|schema cache|relation/i.test(error.message) ? "League chat isn't switched on yet" : error.message);
      i.value = ""; i.focus(); paintChat(); };
    cb.addEventListener("click", async e => { const li = e.target.closest(".lc-m"); if (!li) return;
      if (e.target.closest(".lc-del")) { const { error } = await sb.from("league_chat").delete().eq("id", li.dataset.id); if (error) return toast(error.message); paintChat(); }
      if (e.target.closest(".lc-rep")) moderate({id: li.dataset.s, name: nameOf(li.dataset.s), kind: "message", ref: "league:" + L.code + ":" + li.dataset.id, after: () => { lastKey = null; paintChat(); }}); });
    refreshChat = () => { lastKey = null; paintChat(); };
    paintChat().then(on => { if (!on) return; const vis = () => { if (!document.body.contains(cb)) return document.removeEventListener("visibilitychange", vis); if (!document.hidden) paintChat(); };
      document.addEventListener("visibilitychange", vis);
      const t = setInterval(() => { if (!document.body.contains(cb)) return clearInterval(t); if (!document.hidden) paintChat(); }, 8000); });
  }
  $("#l-refresh").onclick = () => { load(true); loadRecent(); refreshChat(); };
  // deep link for a future home-screen widget: /l/CODE?go=chat (or #/l/CODE?go=chat) opens the league at its chat
  { const go = new URLSearchParams((location.hash.split("?")[1]) || "").get("go"); if (go === "chat" || go === "recent") setTimeout(() => $(go === "chat" ? "#l-chat" : "#l-recent")?.scrollIntoView({block: "start"}), 400); }
  load(false);
}

async function viewEdit(code){
  if (!requireAuth("l/" + code + "/edit")) return;
  view.innerHTML = `<div class="empty">Loading…</div>`;
  const { data: L } = await sb.from("leagues").select("*").eq("code", code).maybeSingle();
  if (!L || L.owner_id !== session.user.id) {
    view.innerHTML = `<div class="card"><h2>Only the League Owner Can Edit This League</h2><p><a href="#/l/${esc(code)}">Back to the league</a></p></div>`; return;
  }
  const { data: mem } = await sb.from("league_members").select("user_id, profile:profiles(display_name, inat_login)").eq("league_id", L.id);
  const others = (mem||[]).filter(m => m.user_id !== L.owner_id);
  view.innerHTML = `${backLink("#/l/" + esc(code), "Back to the League")}<div class="card">
    <div class="eyebrow">Edit League</div><h1 style="font-size:30px">${esc(L.name)}</h1>
    <form id="eForm">
      <label for="e-name">League name<input id="e-name" maxlength="60" required value="${esc(L.name)}"></label>
      <label for="e-desc">Description<textarea id="e-desc" maxlength="280">${esc(L.description)}</textarea></label>
      <div><div class="hint" style="font-weight:600;font-size:13px;margin-bottom:6px">Who can join</div>
        <div class="opts">
          <label class="opt"><input type="radio" name="evis" value="private" ${L.visibility==="private"?"checked":""}><span>Private<small>Join by invite link</small></span></label>
          <label class="opt"><input type="radio" name="evis" value="public" ${L.visibility==="public"?"checked":""}><span>Public<small>Listed in Public Leagues; anyone can join</small></span></label>
        </div></div>
      <label for="e-max">Member limit <span class="hint">Leave blank for no limit. Currently ${(mem||[]).length} member${(mem||[]).length===1?"":"s"}.</span><input id="e-max" type="number" min="2" max="10000" step="1" placeholder="No limit" value="${L.max_members ?? ""}" style="max-width:180px"></label>
      <div class="card" style="padding:14px;gap:10px">
        <b>Password</b>
        <p class="hint" style="margin:0">${L.has_password ? "This league has a password. Members who already joined aren't affected by changes." : "No password. Anyone with the invite link can join."}</p>
        <label for="e-pass">${L.has_password ? "New password" : "Add a password"} <span class="hint">Leave blank to keep as is</span><input id="e-pass" type="text" autocomplete="off" maxlength="40"></label>
        ${L.has_password ? `<label class="check" for="e-nopass"><input type="checkbox" id="e-nopass"> Remove the password</label>` : ""}
      </div>
      <div class="err" id="e-err" hidden></div>
      <div class="row-wrap"><button class="btn primary" type="submit">Save Changes</button><a class="btn" href="#/l/${esc(code)}">Cancel</a></div>
    </form>
    <p class="hint" style="margin:0">Format, dates, what counts and location are locked once a league starts, so the rules stay fair for everyone.</p>
  </div>
  <section class="card"><h2 style="font-size:20px">Members</h2><div class="list" id="e-members">
    ${others.length ? others.map(m => `<div class="item" style="padding:10px 14px"><div><b>${esc(m.profile?.display_name || "Player")}</b><div class="meta">${m.profile?.inat_login ? "@" + esc(m.profile.inat_login) : "No iNaturalist username yet"}</div></div>
      <span class="row-wrap" data-u="${esc(m.user_id)}"><button class="btn small danger" type="button" data-rm>Remove</button></span></div>`).join("")
      : `<div class="empty">No other members yet.</div>`}
  </div></section>`;
  $("#e-members").querySelectorAll("[data-rm]").forEach(b => b.onclick = () => {
    const box = b.parentElement;
    box.innerHTML = `<span class="muted" style="font-size:13px">Remove?</span><button class="btn small danger" type="button" data-yes>Remove</button><button class="btn small" type="button" data-no>Cancel</button>`;
    box.querySelector("[data-no]").onclick = () => viewEdit(code);
    box.querySelector("[data-yes]").onclick = async () => {
      const { error } = await sb.rpc("remove_member", {p_league:L.id, p_user:box.dataset.u});
      if (error) return toast(error.message);
      toast("Member removed"); viewEdit(code);
    };
  });
  $("#eForm").onsubmit = async e => {
    e.preventDefault();
    const err = $("#e-err"); err.hidden = true;
    const { error } = await sb.rpc("update_league_info", {p_id:L.id, p_name:$("#e-name").value.trim(), p_description:$("#e-desc").value.trim(), p_visibility:$("input[name=evis]:checked").value, p_max_members: +$("#e-max").value >= 2 ? Math.floor(+$("#e-max").value) : null});
    if (error) { err.textContent = error.message; err.hidden = false; return; }
    const remove = $("#e-nopass") && $("#e-nopass").checked, pw = $("#e-pass").value;
    if (remove || pw) {
      const { error: pe } = await sb.rpc("set_league_password", {p_id:L.id, p_password: remove ? "" : pw});
      if (pe) { err.textContent = pe.message; err.hidden = false; return; }
    }
    toast("League updated"); location.hash = "#/l/" + code;
  };
}

async function viewJoin(code){
  const { data } = await sb.rpc("league_by_code", {p_code:code});
  const L = data && data[0];
  if (!L) { view.innerHTML = `<div class="card"><h2>League Not Found</h2><p class="muted">Check the invite link, or ask the league creator for a new one.</p></div>`; return; }
  view.innerHTML = `<div style="max-width:520px;width:100%;margin:8px auto 0">${backLink(session ? "#/leagues" : "#/", session ? "Your Leagues" : "Home")}</div><div class="card" style="max-width:520px;width:100%;margin:0 auto">
    <div class="eyebrow">You're invited</div><h1 style="font-size:30px">${esc(L.name)}</h1>
    ${L.description?`<p class="muted" style="margin:0">${esc(L.description)}</p>`:""}
    <div class="row-wrap"><span class="chip">${esc(FORMATS[L.format]?.label)}</span><span class="chip">${esc(whatCounts(L))}</span><span class="chip">${esc(dateText(L))}</span><span class="chip">${L.member_count}${L.max_members ? " / " + L.max_members : ""} member${L.member_count==1&&!L.max_members?"":"s"}</span></div>
    ${L.max_members && L.member_count >= L.max_members ? `<p class="err" style="margin:0">This league is full.</p>` : ""}
    ${session ? `<form id="jForm">${L.has_password?`<label for="j-pass">League password<input id="j-pass" required autocomplete="off"></label>`:""}
      <div class="err" id="j-err" hidden></div><button class="btn primary" type="submit">Join League</button></form>`
      : `<a class="btn primary" href="#/login?next=${encodeURIComponent("l/"+code)}">Sign In to Join</a>`}
  </div>`;
  if ($("#jForm")) $("#jForm").onsubmit = async e => {
    e.preventDefault();
    const { error } = await sb.rpc("join_league", {p_code:code, p_password: $("#j-pass") ? $("#j-pass").value : null});
    if (error) { $("#j-err").textContent = error.message; $("#j-err").hidden = false; return; }
    if (!profile?.inat_login) { location.hash = "#/me?next=" + encodeURIComponent("l/"+code); return; }
    viewLeague(code);
  };
}

// ---------- Your tree (tree of life from a player's iNaturalist life list) ----------
const TREE_RANKS = ["kingdom","phylum","class","order","family"];
const RANK_LABEL = {kingdom:"Kingdoms", phylum:"Phyla", class:"Classes", order:"Orders", family:"Families"};
const OPEN_LIC = {"cc0":"CC0", "cc-by":"CC BY"};   // only licenses that allow adapted + commercial use
const sleep = ms => new Promise(r => setTimeout(r, ms));
const store = {
  get(k){ try { return JSON.parse(localStorage.getItem(k)); } catch(e){ return null; } },
  set(k, v){ try { localStorage.setItem(k, JSON.stringify(v)); } catch(e){} }
};

// a fingerprint of someone's sightings: how many there are and when the latest change was (a new sighting, an ID, a deletion
// changes it). One small request; fresh from iNaturalist, never from the in-memory cache.
async function lifeSig(uid, research){
  const q = new URLSearchParams({user_id: uid, per_page: "1", order_by: "updated_at", order: "desc"}); q.set(research ? "quality_grade" : "verifiable", research ? "research" : "true");
  const r = await fetch(INAT + "/observations?" + q, {headers: {Accept: "application/json"}}); if (!r.ok) throw new Error("iNaturalist returned " + r.status);
  const d = await r.json(); return (d.total_results || 0) + "|" + (d.results?.[0]?.updated_at || "");
}
async function lifeList(login, research, onProgress){
  const u = await findInatUser(login);
  if (!u) return null;
  const species = []; let page = 1, total = Infinity;
  while ((page-1)*500 < total && page <= 40) {
    const q = {user_id:u.id, per_page:500, page}; if (research) q.quality_grade = "research"; else q.verifiable = "true";
    const d = await inat("/observations/species_counts", q);
    total = d.total_results || 0;
    (d.results||[]).forEach(r => { const t = r.taxon || {};
      species.push({id:t.id, sci:t.name, common:t.preferred_common_name || "", n:r.count, anc:t.ancestor_ids || []}); });
    onProgress && onProgress(species.length, total);
    page++; if ((page-1)*500 < total) await sleep(1000);
  }
  return {user:u, species};
}

// Ancestors + one open-licensed photo per species. Cached in this browser for 30 days in IndexedDB (big life lists don't fit in
// localStorage, which made them reload every visit), saved after every batch so an interrupted first load picks up where it stopped.
const TX_KEY = "fd.taxa.v3", TX_TTL = 30*864e5;
const txDB = (() => { let p = null; return () => p || (p = new Promise(ok => {
  try { const r = indexedDB.open("kwero", 1); r.onupgradeneeded = () => r.result.createObjectStore("taxa");
    r.onsuccess = () => ok(r.result); r.onerror = () => ok(null); } catch(e) { ok(null); } })); })();
async function txGet(ids){
  const out = {}, db = await txDB();
  if (db) await new Promise(ok => { try { const st = db.transaction("taxa").objectStore("taxa");
    ids.forEach(id => { const q = st.get(String(id)); q.onsuccess = () => { if (q.result) out[id] = q.result; }; });
    st.transaction.oncomplete = ok; st.transaction.onerror = ok; } catch(e) { ok(); } });
  else Object.assign(out, store.get(TX_KEY) || {});
  return out;
}
async function txPut(entries){
  const db = await txDB();
  if (!db) { const all = Object.assign(store.get(TX_KEY) || {}, entries); store.set(TX_KEY, all); return; }
  await new Promise(ok => { try { const tx = db.transaction("taxa", "readwrite"), st = tx.objectStore("taxa");
    Object.entries(entries).forEach(([id, v]) => st.put(v, String(id))); tx.oncomplete = ok; tx.onerror = ok; } catch(e) { ok(); } });
}
async function taxonDetails(ids, onProgress){
  ids = [...new Set(ids)].filter(Boolean);
  const all = await txGet(ids), now = Date.now();
  { const old = store.get(TX_KEY); if (old && await txDB()) { const keep = {}; ids.forEach(id => { if (!all[id] && old[id]) keep[id] = all[id] = old[id]; });   // move the old localStorage cache over once
      await txPut(keep); try { localStorage.removeItem(TX_KEY); } catch(e) {} } }
  const need = ids.filter(id => !all[id] || now - all[id].t > TX_TTL);
  for (let i = 0; i < need.length; i += 30) {
    const d = await inat("/taxa/" + need.slice(i, i+30).join(","), {}), batch = {};
    (d.results||[]).forEach(t => {
      const photos = (t.taxon_photos||[]).map(x => x.photo).filter(Boolean);
      const ph = photos.find(p => OPEN_LIC[p.license_code]);
      // A few small open-data photos, used only to sample the species' colors (nothing from them is shown).
      const cp = photos.map(p => String(p.square_url || p.url || "").replace("/square.", "/small.")).filter(u => /inaturalist-open-data/.test(u)).slice(0, 5);
      all[t.id] = batch[t.id] = { t: now,
        anc: (t.ancestors||[]).filter(a => TREE_RANKS.includes(a.rank)).map(a => ({id:a.id, rank:a.rank, name:a.name, common:a.preferred_common_name || ""})),
        photo: ph ? { url: ph.medium_url || String(ph.url||"").replace("/square.", "/medium."),
                      by: ph.attribution_name || String(ph.attribution||"").replace(/^\(c\)\s*/i, "").split(",")[0],
                      lic: OPEN_LIC[ph.license_code], src: "https://www.inaturalist.org/photos/" + ph.id } : null, cp };
    });
    await txPut(batch);
    onProgress && onProgress(Math.min(i+30, need.length), need.length);
    if (i + 30 < need.length) await sleep(1000);
  }
  return all;
}

// Species colors: sampled from a few of the species' iNaturalist photos (center-weighted), cached per species.
const COL_KEY = "fd.colors.v2", colMem = store.get(COL_KEY) || {};
const loadImg = (src, cors) => new Promise((ok, no) => { const im = new Image(); if (cors) im.crossOrigin = "anonymous"; im.onload = () => ok(im); im.onerror = no; im.src = src; });
const hsl = ([r, g, b]) => { r/=255; g/=255; b/=255; const mx = Math.max(r,g,b), mn = Math.min(r,g,b), l = (mx+mn)/2, d = mx-mn;
  const s = d ? d / (1 - Math.abs(2*l - 1)) : 0; let h = 0;
  if (d) h = mx === r ? ((g-b)/d) % 6 : mx === g ? (b-r)/d + 2 : (r-g)/d + 4; return [(h*60+360)%360, s, l]; };
const css = ([h, s, l]) => `hsl(${h.toFixed(0)} ${(Math.min(1,s)*100).toFixed(0)}% ${(Math.min(1,Math.max(0,l))*100).toFixed(0)}%)`;
async function speciesColors(id, urls, plant){
  if (id in colMem) return colMem[id];
  const px = [];
  for (const u of (urls || [])) {
    try {
      const im = await loadImg(u, true), S = 40, c = document.createElement("canvas"); c.width = c.height = S;
      const x = c.getContext("2d", {willReadFrequently:true}), m = Math.min(im.naturalWidth, im.naturalHeight);
      x.drawImage(im, (im.naturalWidth-m)/2, (im.naturalHeight-m)/2, m, m, 0, 0, S, S);
      const d = x.getImageData(0, 0, S, S).data;
      for (let y = 0; y < S; y++) for (let xx = 0; xx < S; xx++) {
        const dx = (xx - S/2 + .5)/(S/2), dy = (y - S/2 + .5)/(S/2), w = 1 - (dx*dx + dy*dy);   // the subject is usually centered
        if (w <= .05) continue;
        const i = (y*S + xx)*4, c = [d[i], d[i+1], d[i+2]], [h, sa, l] = hsl(c); let wt = w*w;
        if (!plant && h > 55 && h < 170 && sa > .15 && l > .12) wt *= .06;    // grass and leaves behind an animal or mushroom
        if (h > 185 && h < 230 && l > .5) wt *= .15;                          // sky and water
        px.push([c[0], c[1], c[2], wt]);
      }
    } catch(e) {}
  }
  let out = null;
  if (px.length) {
    let C = [[0,0,0],[255,255,255],[128,128,128],[px[0][0],px[0][1],px[0][2]]].map(c => ({c, w:0}));   // 4-color weighted k-means
    for (let it = 0; it < 8; it++) {
      const acc = C.map(() => [0,0,0,0]);
      for (const p of px) { let bi = 0, bd = Infinity;
        C.forEach((k, j) => { const dd = (p[0]-k.c[0])**2 + (p[1]-k.c[1])**2 + (p[2]-k.c[2])**2; if (dd < bd) { bd = dd; bi = j; } });
        const a = acc[bi]; a[0] += p[0]*p[3]; a[1] += p[1]*p[3]; a[2] += p[2]*p[3]; a[3] += p[3]; }
      C = acc.map((a, j) => a[3] ? {c:[a[0]/a[3], a[1]/a[3], a[2]/a[3]], w:a[3]} : {c:C[j].c, w:0});
    }
    C.sort((a, b) => b.w - a.w);
    const main = C[0], far = C.slice(1).find(k => k.w > main.w*.18 && Math.hypot(k.c[0]-main.c[0], k.c[1]-main.c[1], k.c[2]-main.c[2]) > 60);
    const tame = c => { const [h, s, l] = hsl(c); return [h, Math.min(.85, s*1.15), Math.min(.74, Math.max(.2, l))]; };
    const m = tame(main.c), acc = far ? tame(far.c) : [m[0], m[1], Math.max(.14, m[2] - .2)];
    out = {top:css([m[0], m[1], m[2] + .06]), mid:css(m), bot:css(acc)};
  }
  colMem[id] = out; store.set(COL_KEY, colMem);
  return out;
}
// Paint a black PhyloPic silhouette in the species' colors with soft shading (works without CORS: the canvas is only shown).
function paintSil(el, img, col){
  const dpr = Math.min(2, window.devicePixelRatio || 1), S = Math.max(64, Math.round((el.clientWidth || 140) * dpr));
  const iw = img.naturalWidth || 100, ih = img.naturalHeight || 100, k = Math.min(S/iw, S/ih) * .92;
  const w = iw*k, h = ih*k, ox = (S-w)/2, oy = (S-h)/2;
  const a = document.createElement("canvas"); a.width = a.height = S; const x = a.getContext("2d");
  x.drawImage(img, ox, oy, w, h);
  x.globalCompositeOperation = "source-in";
  const g = x.createLinearGradient(0, oy, 0, oy + h); g.addColorStop(0, col.top); g.addColorStop(.5, col.mid); g.addColorStop(1, col.bot);
  x.fillStyle = g; x.fillRect(0, 0, S, S);
  x.globalCompositeOperation = "source-atop";
  const r = x.createRadialGradient(ox + w*.3, oy + h*.22, 0, ox + w*.3, oy + h*.22, Math.max(w, h)*.75);
  r.addColorStop(0, "rgba(255,255,255,.16)"); r.addColorStop(1, "rgba(255,255,255,0)"); x.fillStyle = r; x.fillRect(0, 0, S, S);
  const c = document.createElement("canvas"); c.width = c.height = S; c.className = "ink"; const y = c.getContext("2d");
  y.shadowColor = "rgba(30,22,14,.35)"; y.shadowBlur = 3*dpr; y.shadowOffsetY = 1.5*dpr; y.drawImage(a, 0, 0);
  el.innerHTML = ""; el.appendChild(c);
}
const PLAIN = {top:"#857866", mid:"#6b5f50", bot:"#4a4038"};

// ---- Feature coloring: put the photo's color patches on the matching parts of the silhouette ----
// 1) find the animal in each photo (pixels that differ from the photo's border colors),
// 2) line it up with the silhouette (pick the photo + flip whose outline overlaps best),
// 3) copy a coarse grid of its colors onto the silhouette, simplified to 5 flat colors.
const silSrc = u => "/api/sil?u=" + encodeURIComponent(u);
const FN = 32, FG = 12;
function pixelsOf(img, W){
  const k = Math.min(W / (img.naturalWidth || W), W / (img.naturalHeight || W));
  const w = Math.max(1, Math.round((img.naturalWidth || W) * k)), h = Math.max(1, Math.round((img.naturalHeight || W) * k));
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  const x = c.getContext("2d", {willReadFrequently:true}); x.drawImage(img, 0, 0, w, h);
  return {w, h, d: x.getImageData(0, 0, w, h).data};
}
function normMask(w, h, on){
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (on[y*w + x]) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (x1 < 0) return null;
  const bw = x1 - x0 + 1, bh = y1 - y0 + 1, m = new Uint8Array(FN*FN);
  for (let j = 0; j < FN; j++) for (let i = 0; i < FN; i++) m[j*FN + i] = on[(y0 + Math.floor((j + .5)*bh/FN))*w + x0 + Math.floor((i + .5)*bw/FN)];
  return {m, x0, y0, bw, bh};
}
function silMask(img){ const {w, h, d} = pixelsOf(img, 96), on = new Uint8Array(w*h); for (let i = 0; i < w*h; i++) on[i] = d[i*4 + 3] > 100 ? 1 : 0; return {...normMask(w, h, on), w, h}; }
function kmeans(pts, k, iters = 8){
  const srt = pts.slice().sort((a, b) => (a[0] + a[1] + a[2]) - (b[0] + b[1] + b[2]));
  let C = Array.from({length:k}, (_, i) => srt[Math.floor((i + .5) * srt.length / k)].slice(0, 3));
  let lab = new Int32Array(pts.length);
  for (let it = 0; it < iters; it++) {
    const acc = C.map(() => [0, 0, 0, 0]);
    pts.forEach((p, n) => { let bi = 0, bd = Infinity;
      C.forEach((c, j) => { const dd = (p[0]-c[0])**2 + (p[1]-c[1])**2 + (p[2]-c[2])**2; if (dd < bd) { bd = dd; bi = j; } });
      lab[n] = bi; const a = acc[bi]; a[0] += p[0]; a[1] += p[1]; a[2] += p[2]; a[3]++; });
    C = acc.map((a, j) => a[3] ? [a[0]/a[3], a[1]/a[3], a[2]/a[3]] : C[j]);
  }
  return {C, lab};
}
async function photoSubject(url){
  const im = await loadImg(url, true), {w, h, d} = pixelsOf(im, 96), px = i => [d[i*4], d[i*4+1], d[i*4+2]];
  const border = [];
  for (let x = 0; x < w; x++) for (const y of [0, 1, h-2, h-1]) border.push(px(y*w + x));
  for (let y = 0; y < h; y++) for (const x of [0, 1, w-2, w-1]) border.push(px(y*w + x));
  const bg = kmeans(border, 3).C, on = new Uint8Array(w*h);
  for (let i = 0; i < w*h; i++) { const p = px(i); let md = Infinity; for (const c of bg) md = Math.min(md, Math.hypot(p[0]-c[0], p[1]-c[1], p[2]-c[2])); on[i] = md > 48 ? 1 : 0; }
  // keep the largest connected blob (the animal), drop specks
  const comp = new Int32Array(w*h).fill(-1); let best = -1, bestN = 0;
  for (let s0 = 0; s0 < w*h; s0++) { if (!on[s0] || comp[s0] >= 0) continue;
    const st = [s0]; comp[s0] = s0; let n = 0;
    while (st.length) { const i = st.pop(); n++; const x = i % w, y = (i / w) | 0;
      for (const j of [x > 0 ? i-1 : -1, x < w-1 ? i+1 : -1, y > 0 ? i-w : -1, y < h-1 ? i+w : -1]) if (j >= 0 && on[j] && comp[j] < 0) { comp[j] = s0; st.push(j); } }
    if (n > bestN) { bestN = n; best = s0; } }
  if (bestN < w*h*.06 || bestN > w*h*.8) return null;
  for (let i = 0; i < w*h; i++) on[i] = comp[i] === best ? 1 : 0;
  const nm = normMask(w, h, on); if (!nm) return null;
  const sum = Array.from({length:FG*FG}, () => [0, 0, 0, 0]);
  for (let y = nm.y0; y < nm.y0 + nm.bh; y++) for (let x = nm.x0; x < nm.x0 + nm.bw; x++) { const i = y*w + x; if (!on[i]) continue;
    const g = Math.min(FG-1, Math.floor((y - nm.y0)/nm.bh*FG))*FG + Math.min(FG-1, Math.floor((x - nm.x0)/nm.bw*FG)), a = sum[g];
    a[0] += d[i*4]; a[1] += d[i*4+1]; a[2] += d[i*4+2]; a[3]++; }
  let grid = sum.map(a => a[3] ? [a[0]/a[3], a[1]/a[3], a[2]/a[3]] : null);
  for (let pass = 0; pass < FG && grid.some(c => !c); pass++) grid = grid.map((c, g) => { if (c) return c;
    const x = g % FG, y = (g / FG) | 0, nb = [[x-1,y],[x+1,y],[x,y-1],[x,y+1]].filter(([a, b]) => a >= 0 && b >= 0 && a < FG && b < FG).map(([a, b]) => grid[b*FG + a]).filter(Boolean);
    return nb.length ? [0, 1, 2].map(ch => nb.reduce((t, q) => t + q[ch], 0) / nb.length) : null; });
  return {m: nm.m, grid};
}
function overlap(a, b, flip){ let I = 0, U = 0;
  for (let j = 0; j < FN; j++) for (let i = 0; i < FN; i++) { const p = a[j*FN + i], q = b[j*FN + (flip ? FN-1-i : i)]; if (p && q) I++; if (p || q) U++; }
  return U ? I/U : 0; }
async function featureMap(img, urls){
  const sil = silMask(img); if (!sil.m) return null;
  let best = null;
  for (const u of urls) { try { const ph = await photoSubject(u); if (!ph) continue;
      for (const f of [0, 1]) { const o = overlap(sil.m, ph.m, f); if (!best || o > best.o) best = {o, f, grid: ph.grid}; } } catch(e) {} }
  if (!best || best.o < .42) return null;                    // outline doesn't match the photo well enough: fall back to plain colors
  const {C, lab} = kmeans(best.grid, 5);
  const tame = c => { const [h, s, l] = hsl(c); return [h, Math.min(.9, s*1.2), Math.min(.9, Math.max(.1, l))]; };
  const rgb = ([h, s, l]) => { const a = s*Math.min(l, 1-l), f = n => { const k = (n + h/30) % 12; return Math.round(255*(l - a*Math.max(-1, Math.min(k-3, 9-k, 1)))); }; return [f(0), f(8), f(4)]; };
  return {p: C.map(c => rgb(tame(c))), g: Array.from(lab).join(""), f: best.f, o: +best.o.toFixed(2)};
}
function paintFeatures(el, img, a){
  const dpr = Math.min(2, window.devicePixelRatio || 1), S = Math.max(64, Math.round((el.clientWidth || 140) * dpr));
  const iw = img.naturalWidth || 100, ih = img.naturalHeight || 100, k = Math.min(S/iw, S/ih) * .92;
  const w = iw*k, h = ih*k, ox = (S-w)/2, oy = (S-h)/2, sil = silMask(img);
  // the silhouette's own bounding box inside the drawn image (SVGs can have padding)
  const bx = ox + sil.x0/sil.w*w, by = oy + sil.y0/sil.h*h, bw = sil.bw/sil.w*w, bh = sil.bh/sil.h*h;
  const c1 = document.createElement("canvas"); c1.width = c1.height = S; const x = c1.getContext("2d");
  const W = Math.ceil(bw) + 2, H = Math.ceil(bh) + 2, id = x.createImageData(W, H), g = a.g, P = a.p;
  for (let py = 0; py < H; py++) for (let qx = 0; qx < W; qx++) {
    let u = (qx - 1 + .5)/bw, v = (py - 1 + .5)/bh; if (a.f) u = 1 - u;
    const gx = Math.min(FG-1, Math.max(0, u*FG - .5)), gy = Math.min(FG-1, Math.max(0, v*FG - .5));
    const x0 = Math.floor(gx), y0 = Math.floor(gy), x1 = Math.min(FG-1, x0+1), y1 = Math.min(FG-1, y0+1), fx = gx - x0, fy = gy - y0;
    const wt = [0, 0, 0, 0, 0];   // smooth boundaries between the flat color patches
    wt[g[y0*FG + x0]] += (1-fx)*(1-fy); wt[g[y0*FG + x1]] += fx*(1-fy); wt[g[y1*FG + x0]] += (1-fx)*fy; wt[g[y1*FG + x1]] += fx*fy;
    let bi = 0; for (let n = 1; n < 5; n++) if (wt[n] > wt[bi]) bi = n;
    const o = (py*W + qx)*4, c = P[bi]; id.data[o] = c[0]; id.data[o+1] = c[1]; id.data[o+2] = c[2]; id.data[o+3] = 255;
  }
  x.putImageData(id, Math.floor(bx) - 1, Math.floor(by) - 1);
  x.globalCompositeOperation = "destination-in"; x.drawImage(img, ox, oy, w, h);
  x.globalCompositeOperation = "source-atop";
  const r = x.createRadialGradient(bx + bw*.3, by + bh*.22, 0, bx + bw*.3, by + bh*.22, Math.max(bw, bh)*.75);
  r.addColorStop(0, "rgba(255,255,255,.14)"); r.addColorStop(1, "rgba(255,255,255,0)"); x.fillStyle = r; x.fillRect(0, 0, S, S);
  const c = document.createElement("canvas"); c.width = c.height = S; c.className = "ink"; const y = c.getContext("2d");
  y.shadowColor = "rgba(30,22,14,.35)"; y.shadowBlur = 3*dpr; y.shadowOffsetY = 1.5*dpr; y.drawImage(c1, 0, 0);
  el.innerHTML = ""; el.appendChild(c);
}
// ---- Shared art table (Supabase species_art): each species is painted once, by whoever sees it first ----
// A row stores the recipe, not an image: silhouette URL + credit, and either 5 colors + a 12x12 color layout ("feat")
// or one shaded color ("flat"). Branch icons store just the silhouette ("ink"); "none" = PhyloPic has nothing.
const ART_VERSION = 1, artDB = new Map();
async function loadArtRows(ids){
  if (!sb) return;
  const need = [...new Set(ids.map(String))].filter(id => !artDB.has(id));
  for (let i = 0; i < need.length; i += 250) {
    try { const { data } = await sb.from("species_art").select("*").in("taxon_id", need.slice(i, i + 250));
      (data || []).forEach(r => artDB.set(String(r.taxon_id), r)); } catch(e) {}
  }
}
function saveArt(row){
  if (!sb || !row.taxon_id) return;
  const r = {...row, version: ART_VERSION}; artDB.set(String(row.taxon_id), r);
  sb.rpc("save_species_art", {p: r}).then(() => {}, () => {});
}
const silOf = r => r && r.sil_url ? {svg: r.sil_url, by: r.sil_by, lic: r.sil_lic, page: r.sil_page} : null;
const silRow = v => v ? {sil_url: v.svg, sil_by: v.by || "", sil_lic: v.lic || "", sil_page: v.page || ""} : {};

async function paintSpecies(el, v, id, urls, plant, animal){
  const img = await loadImg(silSrc(v.svg), false), row = artDB.get(String(id));
  let a = null;
  if (row && row.sil_url === v.svg && (row.mode === "feat" || row.mode === "flat")) a = row.mode === "feat" ? {p: row.palette, g: row.grid, f: row.flip ? 1 : 0} : {col: row.col};
  if (!a) {
    a = {};
    // Feature coloring is for animals: plant and fungus photos rarely match the silhouette's shape.
    if (animal) try { const fm = await featureMap(img, urls); if (fm) Object.assign(a, fm); } catch(e) {}
    if (!a.g) a.col = await speciesColors(id, urls, plant) || PLAIN;
    saveArt(a.g ? {taxon_id: +id, mode: "feat", ...silRow(v), palette: a.p, grid: a.g, flip: !!a.f, overlap: a.o}
                : {taxon_id: +id, mode: "flat", ...silRow(v), col: a.col});
  }
  if (a.g) paintFeatures(el, img, a); else paintSil(el, img, a.col);
}

function buildTree(species, details){
  const root = {id:"life", rank:"life", name:"Life", common:"All life", kids:new Map(), sp:[], count:0};
  for (const s of species) {
    const d = details[s.id]; let node = root; root.count++;
    for (const a of (d?.anc || [])) {
      let k = node.kids.get(a.id);
      if (!k) { k = {...a, kids:new Map(), sp:[], count:0}; node.kids.set(a.id, k); }
      k.count++; node = k;
    }
    const anc = (d?.anc || []).map(a => a.name);
    node.sp.push({...s, cp:d?.cp || [], plant:anc.includes("Plantae"), animal:anc.includes("Animalia"), sil:[s.sci, String(s.sci||"").split(" ")[0], ...anc.slice().reverse()].filter((v, i, a) => v && a.indexOf(v) === i)});
  }
  return root;
}

// PhyloPic silhouettes (CC0 / CC BY only), looked up by scientific name, cached in this browser.
const PP = "https://api.phylopic.org", PP_KEY = "fd.phylopic.v2";
const ppMem = store.get(PP_KEY) || {}, ppPending = new Map(); let ppBuild = null;
const ppOk = img => { const h = img?._links?.license?.href || ""; return /publicdomain|\/by\//.test(h) && !/-(nc|sa|nd)/.test(h); };
const ppLic = h => /publicdomain/.test(h||"") ? "CC0" : "CC BY";
function phylopic(name){
  const key = String(name||"").toLowerCase();
  if (!key) return Promise.resolve(null);
  if (key in ppMem) return Promise.resolve(ppMem[key]);
  if (ppPending.has(key)) return ppPending.get(key);
  const p = (async () => {
    try {
      if (!ppBuild) ppBuild = (await (await fetch(PP + "/")).json()).build;
      const j = await (await fetch(`${PP}/nodes?build=${ppBuild}&filter_name=${encodeURIComponent(key)}&page=0&embed_items=true&embed_primaryImage=true`)).json();
      const node = (j._embedded?.items || [])[0];  // filter_name also matches synonyms (Animalia → Metazoa)
      let img = null;
      if (node) {
        const pi = node._embedded?.primaryImage;
        if (ppOk(pi)) img = pi;
        else {
          const k = await (await fetch(`${PP}/images?build=${ppBuild}&filter_clade=${node.uuid}&filter_license_nc=false&filter_license_sa=false&page=0&embed_items=true`)).json();
          img = (k._embedded?.items || []).find(ppOk) || null;
        }
      }
      const v = img ? { svg: img._links?.vectorFile?.href || img._links?.thumbnailFiles?.[0]?.href,
                        by: img.attribution || img._links?.contributor?.title || "", lic: ppLic(img._links?.license?.href),
                        page: "https://www.phylopic.org/images/" + img.uuid } : null;
      ppMem[key] = v; store.set(PP_KEY, ppMem);
      return v;
    } catch(e) { return null; } finally { ppPending.delete(key); }
  })();
  ppPending.set(key, p);
  return p;
}
async function firstSilhouette(names){ for (const n of names) { const v = await phylopic(n); if (v && v.svg) return v; } return null; }

// a silhouette in the tree's rust color (the black PhyloPic drawing used as a mask, so it follows light/dark mode)
const plainInk = v => `<span class="ink plain" role="img" aria-hidden="true" style="--m:url('${silSrc(v.svg)}')"></span>`;
async function loadSil(el){
  const names = (el.dataset.sil || "").split("|").filter(Boolean), tx = el.dataset.tx || el.dataset.node;
  const row = tx ? artDB.get(String(tx)) : null, fresh = row && row.version >= ART_VERSION;
  if (fresh && row.mode === "none") { el.classList.add("none"); return; }
  const v = (fresh && silOf(row)) || await firstSilhouette(names);
  if (!v) { el.classList.add("none"); if (tx) saveArt({taxon_id: +tx, mode: "none"}); return; }
  if (el.dataset.node && !fresh) saveArt({taxon_id: +tx, mode: "ink", ...silRow(v)});
  if (el.classList.contains("art")) {
    try {
      await paintSpecies(el, v, el.dataset.tx, (el.dataset.cp || "").split("|").filter(Boolean), el.dataset.plant === "1", el.dataset.animal === "1");
    } catch(e) { el.innerHTML = plainInk(v); }
  } else el.innerHTML = plainInk(v);
  el.title = `Silhouette: ${v.by || "PhyloPic contributor"} (${v.lic}) via PhyloPic`;
  const cr = el.parentElement && el.parentElement.querySelector(":scope > .credit");
  if (cr && v.by) cr.innerHTML = `Silhouette by <a href="${esc(v.page)}" target="_blank" rel="noopener">${esc(v.by)}</a>, ${v.lic}`;
}
let artObserver = null;
function watchArt(root){
  if (!artObserver) artObserver = new IntersectionObserver(entries => entries.forEach(en => {
    if (!en.isIntersecting) return; const el = en.target; artObserver.unobserve(el);
    if (el.dataset.sil) loadSil(el);
  }), {rootMargin:"300px"});
  root.querySelectorAll("[data-sil]:not([data-w])").forEach(el => { el.dataset.w = 1; artObserver.observe(el); });
}

// ---- Illustrated tree: a line-art tree in Kestrel rust, shaped by when groups actually split ----
// PHYLO is a hand-made outline of the big splits on the tree of life with rough ages (millions of years ago).
// Names match iNaturalist taxa (kingdom / phylum / class); unnamed clades only exist to get the branching order right.
const PHYLO_TEXT = `
Life 4000 All life
  Bacteria 1500
  Archaea 1500
  Viruses 0
  Eukaryota 1800 Complex life
    Protozoa 900
    Diaphoretickes 1700 Plants, algae & kin
      Chromista 900
      Plantae 1500 Plants
        Rhodophyta 600
        Viridiplantae 1000 Green plants
          Chlorophyta 600
          Charophyta 500
          Embryophyta 470 Land plants
            Bryophyta 300
            Marchantiophyta 300
            Anthocerotophyta 200
            Tracheophyta 430 Vascular plants
              Lycopodiopsida 300
              Euphyllophyta 400 Ferns & seed plants
                Polypodiopsida 300
                Spermatophyta 330 Seed plants
                  Pinopsida 250
                  Cycadopsida 200
                  Ginkgoopsida 100
                  Gnetopsida 150
                  Angiospermae 180 Flowering plants
                    Magnoliopsida 140
                    Liliopsida 130
    Opisthokonta 1300 Animals & fungi
      Fungi 1000 Fungi
        Chytridiomycota 600
        Mucoromycota 500
        Zoopagomycota 500
        Dikarya 600 Mushrooms, molds & lichens
          Ascomycota 450
          Basidiomycota 450
      Animalia 750 Animals
        Porifera 500
        Ctenophora 400
        Cnidaria 600
        Bilateria 600 Bilateral animals
          Protostomia 580 Insects, snails, worms & kin
            Ecdysozoa 560 Molting animals
              Nematoda 400
              Tardigrada 300
              Arthropoda 530 Arthropods
                Chelicerata 520 Spiders & kin
                  Arachnida 450
                  Merostomata 300
                  Pycnogonida 300
                Mandibulata 510 Insects, crustaceans & centipedes
                  Chilopoda 400
                  Diplopoda 400
                  Pancrustacea 500 Insects & crustaceans
                    Malacostraca 450
                    Branchiopoda 400
                    Hexanauplia 400
                    Ostracoda 400
                    Hexapoda 440 Six-legged animals
                      Collembola 300
                      Insecta 400
            Spiralia 550 Molluscs, worms & kin
              Mollusca 530
              Annelida 500
              Platyhelminthes 450
              Bryozoa 450
              Brachiopoda 450
              Rotifera 400
          Deuterostomia 580 Starfish & chordates
            Echinodermata 500
            Chordata 530 Chordates
              Ascidiacea 400
              Myxini 300
              Petromyzonti 300
              Gnathostomata 460 Jawed vertebrates
                Elasmobranchii 300
                Holocephali 300
                Osteichthyes 430 Bony vertebrates
                  Actinopterygii 350
                  Sarcopterygii 410 Lobe-fins & land animals
                    Actinistia 300
                    Dipnoi 300
                    Tetrapoda 350 Four-limbed animals
                      Amphibia 300
                      Amniota 320 Amniotes
                        Mammalia 180
                        Sauropsida 280 Reptiles & birds
                          Reptilia 250
                          Aves 100
`;
// One line per group: "Name age Label". Indent 2 spaces per level. A group with children: age = when it split up (Mya);
// a group with no children (an iNaturalist kingdom / phylum / class): age = when that group itself started diversifying.
const PHYLO = (() => {
  const top = [0, 0, null, []], stack = [[-1, top]];
  for (const line of PHYLO_TEXT.split("\n")) {
    if (!line.trim()) continue;
    const ind = line.search(/\S/), [name, age, ...lab] = line.trim().split(/\s+/);
    const node = [name, +age, lab.join(" ") || null, null];
    while (stack[stack.length - 1][0] >= ind) stack.pop();
    const parent = stack[stack.length - 1][1]; (parent[3] = parent[3] || []).push(node);
    stack.push([ind, node]);
  }
  return top[3][0];
})();
const RANK_AGE = {kingdom: .9, phylum: .8, class: .7, order: .55, family: .35};   // unlisted groups: split a bit after their parent
const RANK_CAP = {order: 150, family: 70};

// Turn the player's rank-based tree into a dated tree that follows PHYLO.
function datedTree(tree){
  const dmap = new Map(), byName = new Map();
  (function w(n){ for (const k of n.kids.values()) { if (k.rank === "kingdom" || k.rank === "phylum" || k.rank === "class") byName.set(k.name, k); w(k); } })(tree);
  const build = (spec, parentAge) => {
    const [name, age = 0, label, kids] = spec, u = byName.get(name);
    const d = {key: u ? u.id : "bb:" + name, u, name, label: u ? cap(u.common || u.name) : (label || name), rank: u ? u.rank : "clade",
               age: kids ? age : Math.min(age || parentAge * .6, parentAge * .9), kids: [], sp: []};
    if (u) dmap.set(u.id, d);
    if (kids) for (const ks of kids) d.kids.push(build(ks, age));
    return d;
  };
  const root = build(PHYLO, 4200);
  const hang = (u, parentAge) => {
    const age = Math.min(parentAge * (RANK_AGE[u.rank] || .5), RANK_CAP[u.rank] || Infinity);
    const d = {key: u.id, u, name: u.name, label: cap(u.common || u.name), rank: u.rank, age, kids: [], sp: u.sp.slice()};
    for (const k of u.kids.values()) if (!dmap.has(k.id)) d.kids.push(hang(k, age));
    return d;
  };
  // attach each placed group's own species, and hang its unlisted subgroups below it
  (function w(u){
    const d = u === tree ? root : dmap.get(u.id);
    if (d) { if (u !== tree) d.sp.push(...u.sp); for (const k of u.kids.values()) if (!dmap.has(k.id)) d.kids.push(hang(k, d.age)); }
    for (const k of u.kids.values()) w(k);
  })(tree);
  // count, prune empty clades, skip clades with a single child (the branch simply runs through)
  const prune = d => { d.kids = d.kids.map(prune).filter(Boolean); d.count = d.sp.length + d.kids.reduce((t, k) => t + k.count, 0);
    if (!d.count) return null;
    if (!d.sp.length && d.kids.length === 1 && d !== root) { const c = d.kids[0];
      if (d.u || d.keepName) { c.label = d.label; c.latin = d.latin || d.name; c.rank = d.rank; c.keepName = true; }   // keep the broader name: "Ferns", not "Chain Fern Family"
      c.alias = [...(c.alias || []), d.key];
      return c; }
    return d; };
  let r = prune(root);
  while (r && !r.sp.length && r.kids.length === 1) r = r.kids[0];   // start the crown at the first real split
  // fork many-way splits into pairs (by size), stepping the ages down between the parent and its children
  const binarize = d => {
    d.kids.forEach(binarize);
    if (d.kids.length <= 2) return;
    const ks = d.kids.slice().sort((a, b) => b.count - a.count), A = d.age;
    const group = (list, lvl) => {
      if (list.length === 1) return list[0];
      const half = list.reduce((t, k) => t + k.count, 0) / 2; let acc = 0, cut = 1;
      for (let i = 0; i < list.length - 1; i++) { acc += list[i].count; if (acc >= half) { cut = i + 1; break; } cut = i + 1; }
      const youngest = Math.max(...list.map(k => k.age));
      const n = {key: d.key + "~" + lvl + "~" + list.length, syn: d.key, label: "", rank: "fork",
                 age: lvl === 0 ? A : A - (A - youngest) * Math.min(.75, .28 * lvl), sp: [], kids: []};
      n.kids = [group(list.slice(0, cut), lvl + 1), group(list.slice(cut), lvl + 1)];
      n.count = n.kids.reduce((t, k) => t + k.count, 0);
      return n;
    };
    const g = group(ks, 0); d.kids = g.kids;
  };
  if (r) binarize(r);
  return r;
}

// Draw the tree like a real one: each limb keeps growing through its biggest group, and smaller groups come off the side.
// WHERE a group branches off its limb comes from evolution (older splits lower down); HOW LONG and HOW THICK a branch is
// comes only from how many species (leaves) it carries. Line-art style: rust outlines, bark strokes, leaves set right on the branches.
function treeViz(host, tree, opt){
  const root = datedTree(tree);
  if (!root) { host.innerHTML = `<div class="empty">No species placed on the tree yet.</div>`; return null; }
  const total = root.count, deg = Math.PI / 180, f1 = v => v.toFixed(1);
  const hash = id => { let h = 2166136261; for (const ch of String(id)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619); return ((h >>> 0) % 10000) / 10000; };
  // growth stage: a few species = a sprout, a few dozen = a sapling, more = a full tree. The view always fits the whole plant,
  // so as the tree grows its leaves get smaller relative to it, leaving room for thousands of species (zoom in to see them).
  const N = root.count, stage = N < 8 ? "sprout" : "tree", g = Math.min(1, Math.log10(Math.max(1, N)) / Math.log10(400));
  // how grown-up a full tree is: 0 = juvenile (40 species), ~.2 = young tree (~150), ~.5 = maturing (~1,000), 1 = old oak (20,000, about the biggest life list on iNaturalist)
  let treeInfo = null; const m = stage === "tree" ? Math.min(1, Math.max(0, Math.log(N / 40) / Math.log(20000 / 40))) : 0; let TWtop = 0;
  let LEAF = 17 + 9 * (1 - g);                                              // leaf length (layout units)
  const lenOf = n => 24 + 46 * Math.sqrt(n);                                // branch length from its number of leaves
  const wOf = n => 3 + 3.9 * Math.pow(n, .45);                                // branch thickness from its number of leaves
  const strokes = [], leafEls = [], labels = [], bark = [], ground = [], barkOf = {}, boxes = new Map();
  const grow = (keys, x, y) => keys.forEach(id => { const b = boxes.get(String(id)) || [Infinity, Infinity, -Infinity, -Infinity];
    boxes.set(String(id), [Math.min(b[0], x), Math.min(b[1], y), Math.max(b[2], x), Math.max(b[3], y)]); });
  const dirV = th => [Math.sin(th), -Math.cos(th)];
  const chainKeys = (chain, upTo) => { const ks = []; for (const c of chain) { ks.push(c.node.syn || c.node.key, ...(c.node.alias || [])); if (c.node === upTo) break; } return ks; };
  // leaves sit right on the branch (no stalk); the exact angle and size are settled later so they never cover a branch
  const leafOn = (spc, stroke, i, side, off, path) => leafEls.push({spc, stroke, i, side, off, path, sc: .9 + hash(spc.id + "z") * .2});
  const leavesAlong = (owner, stroke, path) => {
    let sp = owner.sp.slice().sort((a, b) => hash(a.id) - hash(b.id)), n = sp.length, N = stroke.pts.length; if (!n) return;
    if (n > 7 && stroke.br && N > 6) {   // a big group of species: little twigs of ~4 leaves near the end of the branch, like a real leafy shoot
      const keep = sp.slice(0, 3), rest = sp.slice(3), chunks = [];
      for (let i = 0; i < rest.length; i += 4) chunks.push(rest.slice(i, i + 4));
      chunks.forEach((ch, c) => { const j = Math.max(1, Math.min(N - 2, Math.round(N * (.45 + .5 * (c + .5) / chunks.length)))), p = stroke.pts[j], q = stroke.pts[j - 1];
        const t = Math.atan2(p.x - q.x, -(p.y - q.y)), side = c % 2 ? 1 : -1;
        twig({key: owner.key + "~" + c, sp: ch}, p.x, p.y, t + side * (38 + hash(owner.key + c) * 18) * deg, path, stroke.br, j); });
      sp = keep; n = sp.length;
    }
    const from = Math.floor(N * (n > 3 ? .4 : .55));
    sp.forEach((spc, i) => {
      const t = i === n - 1 ? N - 1 : from + (N - 1 - from) * ((i + .2 + hash(spc.id + "t") * .7) / n);
      leafOn(spc, stroke, Math.min(N - 1, Math.max(1, Math.round(t))), i === n - 1 ? 0 : (i % 2 ? 1 : -1), i === n - 1 ? 0 : (40 + hash(spc.id + "a") * 30) * deg, path);
    });
  };
  const shown = new Set(), depthOf = new Map();
  (function dw(n, dd){ depthOf.set(n, dd); for (const k of n.kids) dw(k, dd + (k.syn ? 0 : 1)); })(root, 0);
  const labelAt = (n, p, th, depth) => {
    if (!n || n.syn || shown.has(n.key) || !n.label || n === root) return;
    shown.add(n.key);
    const dd = depthOf.get(n) ?? depth, lvl = n.rank === "kingdom" || dd <= 1 ? 1 : n.rank === "order" || n.rank === "family" ? 3 : 2;
    labels.push({n, p, th, lvl});
  };
  // 1) crown plan: every species gets a spot around a round crown, in tree order (each group's biggest subgroup in the middle,
  //    the others alternating left and right). Each limb rises, then curves out toward its group's part of the crown.
  const A = 125 * deg, sumPhi = new Map(); let li = 0;
  const plan = d => {
    const items = [...d.kids, ...(d.sp.length ? [{own: true, count: d.sp.length}] : [])].sort((a, b) => b.count - a.count);
    const arr = []; items.forEach((it, i) => i % 2 ? arr.push(it) : arr.unshift(it));
    let s = 0;
    for (const it of arr) {
      if (it.own) d.sp.forEach(spc => { const p = -A + 2 * A * (li++ + .5) / total; spc._phi = p; s += p; });
      else s += plan(it);
    }
    sumPhi.set(d, s); return s;
  };
  plan(root);
  const RC = lenOf(total) * .42, CX = 0, CY = -lenOf(total) * .26, TURN = 3.6 * deg;   // the round crown the limbs aim for
  // no branch may touch another: each new step looks ahead and turns aside (or the branch stops) if it would run into one
  const GC = 20, grid = new Map(), gk = (i, j) => i + "," + j;
  const addSeg = (st, i) => { const a = st.pts[i - 1], b = st.pts[i], r = 30;
    for (let gi = Math.floor((Math.min(a.x, b.x) - r) / GC); gi <= Math.floor((Math.max(a.x, b.x) + r) / GC); gi++)
      for (let gj = Math.floor((Math.min(a.y, b.y) - r) / GC); gj <= Math.floor((Math.max(a.y, b.y) + r) / GC); gj++) {
        const key = gk(gi, gj); if (!grid.has(key)) grid.set(key, []); grid.get(key).push({a, b, st, i}); } };
  const sDist = (x, y, a, b) => { const dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy || 1, t = Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / l2));
    return Math.hypot(x - a.x - dx * t, y - a.y - dy * t); };
  // the joints are exempt: a new branch may start inside its parent until it has grown clear of the parent's width
  const joint = (st, parentBr, seg) => { const pw = parentBr ? parentBr.stroke.pts[parentBr.stroke.pts.length - 1].w : tw * 1.3;
    st.esc = Math.ceil((pw / 2 + st.pts[0].w / 2 + 8) / seg) + 2; st.pesc = Math.ceil((st.pts[0].w / 2 + 8) / 7) + 2; };
  const related = (it, st, k) => it.st === st
    || (it.st === st.parentStroke && k < st.esc && Math.abs(it.i - st.baseIdx) < st.pesc + 2)                     // where this branch leaves its parent
    || (it.st.parentStroke === st && Math.abs(it.st.baseIdx - (st.pts.length - 1)) < it.st.pesc + 2 && it.i < it.st.esc)   // where a child leaves this one
    || (it.st.parentStroke === st.parentStroke && (!st.parentStroke || Math.abs(it.st.baseIdx - st.baseIdx) < 2) && k < st.esc && it.i < it.st.esc);   // siblings from the same fork (or both off the trunk)
  const roomAt = (x, y, half, st, k) => { let m = Infinity;
    for (const it of grid.get(gk(Math.floor(x / GC), Math.floor(y / GC))) || []) { if (related(it, st, k)) continue;
      m = Math.min(m, sDist(x, y, it.a, it.b) - Math.max(it.a.w, it.b.w) / 2 - half - 3); }
    return m; };
  const steer = (st, k, x, y, dir, seg, half) => {
    for (const dd of [0, 6, -6, 12, -12, 20, -20, 30, -30, 42, -42, 56, -56]) {
      const d2 = dir + dd * deg; let ok = true;
      for (const f of [1, 2.2]) if (roomAt(x + Math.sin(d2) * seg * f, y - Math.cos(d2) * seg * f, half, st, k + f) < 0) { ok = false; break; }
      if (ok) return d2;
    }
    return null;   // boxed in: the branch ends here
  };
  const branches = [];
  const newBranch = (stroke, parent, phi) => { const b = {stroke, parent, kids: [], leaves: [], phi}; stroke.br = b; if (parent) parent.kids.push(b); branches.push(b); return b; };
  // a limb ("axis") that starts at (x,y) heading th, and carries node d onward through its biggest child each time.
  // WHERE a group leaves the limb = when it split off (older = lower). Length and thickness = how many species it carries.
  const growAxis = (d, x, y, th, startAge, path, depth, parentBr) => {
    const chain = []; let cur = d;
    while (true) {
      const kids = cur.kids.slice().sort((a, b) => b.count - a.count);
      const sides = kids.slice(1); if (cur.sp.length && kids.length) sides.push({tipOnly: true, owner: cur, count: cur.sp.length});
      chain.push({node: cur, sides});
      if (!kids.length) break; cur = kids[0];
    }
    // big enough groups keep growing until they reach the crown's edge (so the crown comes out round; in a huge tree only the bigger
    // groups do, and the rest stay shorter twigs inside it); a single species is just a leaf on its parent
    const reach = d.count >= Math.max(3, Math.round(N / 120)), ph0 = sumPhi.get(d) / d.count, toEdge = Math.hypot(CX + RC * Math.sin(ph0) - x, CY - RC * Math.cos(ph0) - y);
    const tip = cur, length = reach ? Math.max(lenOf(d.count) * .5, toEdge * 1.02) : lenOf(d.count) * .55, steps = Math.max(10, Math.round(length / 7)), A0 = Math.max(startAge, 1);
    const edge = RC * (.84 + .16 * hash(d.key));   // the crown's edge, a little uneven
    const posOf = age => Math.min(.78, Math.max(.12, 1 - Math.pow(Math.max(0, age) / A0, .45)));
    const splits = chain.filter(c => c.sides.length).map(c => ({...c, s: posOf(c.node.age)}));
    { // groups that split at (almost) the same time still get their own spot along the limb, in the same order
      const gap = Math.min(.07, .62 / Math.max(1, splits.length));
      for (let i = 1; i < splits.length; i++) splits[i].s = Math.max(splits[i].s, splits[i - 1].s + gap);
      const over = splits.length ? splits[splits.length - 1].s - .86 : 0;
      if (over > 0) { const s0 = splits[0].s, k = (.86 - s0) / Math.max(1e-6, splits[splits.length - 1].s - s0); splits.forEach(x => x.s = s0 + (x.s - s0) * k); } }
    let px = x, py = y, dir = th, remaining = d.count, sum = sumPhi.get(d), si = 0, bendLeft = 0, aim = sum / d.count;
    const lpath = [...path, d.syn || d.key, ...(d.alias || [])];
    const stroke = {pts: [{x, y, w: wOf(remaining)}], cls: "br-path", key: d.syn || d.key, path: lpath, parentStroke: parentBr && parentBr.stroke, baseIdx: parentBr ? parentBr.stroke.pts.length - 1 : 0}; strokes.push(stroke);
    const br = newBranch(stroke, parentBr, sum / d.count); let blocked = false; joint(stroke, parentBr, length / steps);
    for (let k = 1; k <= steps * 2.5; k++) {
      const s = Math.min(1, k / steps), seg = length / steps;
      const ai = aim * (.8 + .2 * s), want = Math.atan2(CX + RC * Math.sin(ai) - px, -(CY - RC * Math.cos(ai) - py)), turn = Math.atan2(Math.sin(want - dir), Math.cos(want - dir));
      dir += Math.max(-TURN, Math.min(TURN, turn * .5)) + (hash(d.key + k) - .5) * .015;   // curve gently toward its spot on the round crown
      aim = sum / Math.max(1, remaining);
      const b = bendLeft * .3; dir += b; bendLeft -= b;                                  // jags ease in over a few steps
      const wNow = Math.max(2.2, wOf(Math.max(1, remaining)) * (1 - .62 * Math.pow(s, 1.3))), nd = steer(stroke, k, px, py, dir, seg, wNow / 2);
      if (nd === null || Math.abs(Math.atan2(Math.sin(nd - want), Math.cos(nd - want))) > 80 * deg || Math.abs(nd) > 165 * deg) blocked = true; else dir = nd;   // never curl back on itself
      if (!blocked) { px += Math.sin(dir) * seg; py -= Math.cos(dir) * seg; }
      const pt = blocked ? stroke.pts[stroke.pts.length - 1] : {x: px, y: py, w: wNow};
      if (!blocked) { stroke.pts.push(pt); addSeg(stroke, stroke.pts.length - 1); }
      while (si < splits.length && (blocked || splits[si].s <= s)) {
        const sp = splits[si++], pathHere = [...lpath, ...chainKeys(chain, sp.node)];
        let alt = hash(sp.node.key) < .5 ? -1 : 1;
        for (const sd of sp.sides) {
          const own = sd.tipOnly ? sd.owner.sp.reduce((t, q) => t + q._phi, 0) : sumPhi.get(sd), ph = own / sd.count;
          const rest = (sum - own) / Math.max(1, remaining - sd.count), side = Math.abs(ph - rest) < 1e-6 ? (alt = -alt) : ph > rest ? 1 : -1;   // go to the side its spot is on
          const big = sd.count / Math.max(1, remaining), ang = (32 + 22 * (1 - Math.sqrt(big)) + (hash((sd.key || sd.owner.key) + "a") - .5) * 12) * deg;
          const th2 = Math.max(-150 * deg, Math.min(150 * deg, dir + side * ang));
          const lone = sd.tipOnly ? sd.owner.sp.length === 1 && sd.owner.sp[0] : !sd.kids.length && sd.sp.length === 1 && sd.sp[0];
          if (lone) leafOn(lone, stroke, stroke.pts.length - 1, side, ang, sd.tipOnly ? pathHere : [...pathHere, sd.syn || sd.key, ...(sd.alias || [])]);
          else if (sd.tipOnly) twig(sd.owner, px, py, th2, pathHere, br);
          else growAxis(sd, px, py, th2, sp.node.age, pathHere, depth + 1, br);
          remaining -= sd.count; sum -= own;
          bendLeft -= side * (4 + hash(sp.node.key) * 4) * deg;                        // the limb leans away from each new branch
        }
        labelAt(sp.node, pt, dir, depth);
      }
      if (!blocked) pt.w = Math.max(2.2, wOf(Math.max(1, remaining)) * (1 - .62 * Math.pow(s, 1.3)));   // taper to a slim, rounded tip
      if (blocked) break;
      if (k >= steps && si >= splits.length && (!reach || Math.hypot(px - CX, py - CY) >= edge)) break;
    }
    if (stroke.pts.length < 2) stroke.pts.push({x: x + Math.sin(th) * 4, y: y - Math.cos(th) * 4, w: 2.6});
    if (!d.syn && d !== root) labelAt(d, stroke.pts[Math.round(stroke.pts.length * .22)], th, depth);
    leavesAlong(tip, stroke, [...lpath, ...chainKeys(chain, tip)]);
  };
  const twig = (owner, x, y, th, path, parentBr, atIdx) => {   // a short twig carrying a group's own species
    const n = owner.sp.length, len = lenOf(n) * .5, steps = 7, stroke = {pts: [{x, y, w: wOf(n) * .8}], cls: "br-path", key: owner.key, path: [...path, owner.key],
      parentStroke: parentBr && parentBr.stroke, baseIdx: atIdx != null ? atIdx : parentBr ? parentBr.stroke.pts.length - 1 : 0};
    joint(stroke, parentBr, len / steps); let px = x, py = y, dir = th;
    for (let k = 1; k <= steps; k++) { const w = Math.max(2.6, wOf(n) * .8 * (1 - .5 * k / steps)), nd = steer(stroke, k, px, py, dir, len / steps, w / 2);
      if (nd === null) break; dir = nd; px += Math.sin(dir) * len / steps; py -= Math.cos(dir) * len / steps;
      stroke.pts.push({x: px, y: py, w}); addSeg(stroke, stroke.pts.length - 1); }
    if (stroke.pts.length < 2) stroke.pts.push({x: x + Math.sin(th) * 4, y: y - Math.cos(th) * 4, w: 2.6});
    strokes.push(stroke); newBranch(stroke, parentBr, owner.sp.reduce((t, q) => t + q._phi, 0) / n); leavesAlong(owner, stroke, stroke.path);
  };
  // trunk: the first split sits at the top of the trunk; each of its groups becomes a main limb
  let tw = stage === "sprout" ? 6 : stage === "tree" ? 520 * .19 : wOf(total) * .8;
  let base = stage === "sprout" ? 60 + 26 * N : stage === "tree" ? 230 : lenOf(total) * (.2 + .35 * (1 - g)), kids = root.kids.slice().sort((a, b) => b.count - a.count);
  if (stage === "tree") {
    // A full tree is drawn like an old oak: a short trunk, limbs fanning out from its top, and a broad dome of leaves.
    // Every group (kingdom ... family, genus) is its own branch, and every species its own little twig.
    // 1) more branching: within a group, species of the same genus share a genus twig; big bunches are split into small sprays
    const genusSplit = d => {
      d.kids.forEach(genusSplit); d.sp.sort((a, b) => a.id - b.id);   // a fixed order (not by how often each was seen), so the tree keeps its shape
      if (d.sp.length >= 2) {
        const byG = new Map(); d.sp.forEach(s => { const gname = String(s.sci || "").split(" ")[0]; if (!byG.has(gname)) byG.set(gname, []); byG.get(gname).push(s); });
        if (byG.size >= 2) { d.sp = [];
          for (const [gname, list] of byG) { if (list.length === 1) { d.sp.push(list[0]); continue; }
            d.kids.push({key: d.key + ":g:" + gname, label: gname, rank: "genus", age: d.age * .5, kids: [], sp: list, count: list.length}); } }
      }
      if (d.sp.length > 4 && (d.kids.length || d.sp.length > 4)) {   // spread a big bunch over little sprays of up to 3
        const list = d.sp; d.sp = [];
        for (let i = 0; i < list.length; i += 3) { const ch = list.slice(i, i + 3);
          if (ch.length === 1) d.sp.push(ch[0]); else d.kids.push({key: d.key + ":s:" + i, label: "", syn: d.key, rank: "spray", age: d.age * .55, kids: [], sp: ch, count: ch.length}); }
      }
    };
    genusSplit(root);
    // The tree is GROWN by rules alone (like a real oak), and the species are seated on it by taxonomy: at every fork, the
    // groups on one side of the split take one branch and the rest take the other, sized by how many species each carries.
    // Rules: a limb's length and thickness follow the number of species it carries (thickness: area = species, da Vinci); at a
    // fork the bigger branch barely changes course and the smaller one leaves at a wider angle (the more unequal, the wider);
    // thick wood leans a little toward the light, thin twigs sag under their own weight; every branch has its own gentle bend;
    // nothing bends back across the vertical; a branch that would touch another turns a little or grows shorter.
    const Rx = 400 + 120 * m, CR = 430 + 140 * m;   // the crown's radius it grows toward
    const skey = d => String(d.syn || d.key), keyPath = new Map();
    (function walk(d, kp){ const k2 = [...kp, skey(d), ...(d.alias || []).map(String)]; keyPath.set(d, k2); d.kids.forEach(k => walk(k, k2)); })(root, []);
    // 1) the branching plan: a group's contents (subgroups and its own species, biggest in the middle) split in two by size,
    //    again and again (the age-ordering forks made earlier are opened up and re-split into balanced halves)
    const flat = d => d.kids.flatMap(k => k.rank === "fork" ? flat(k) : [k]);
    const tie = it => it.leaf ? "s" + it.leaf.id : String(it.key);
    const order = d => { const items = [...flat(d), ...d.sp.map(s => ({leaf: s, count: 1}))].sort((a, b) => b.count - a.count || (tie(a) < tie(b) ? -1 : tie(a) > tie(b) ? 1 : 0));
      const arr = []; items.forEach((it, i) => i % 2 ? arr.push(it) : arr.unshift(it)); return arr; };
    const bin = list => { if (list.length <= 2) return list; const tot = list.reduce((t, x) => t + x.n, 0); let acc = 0, cut = 1;
      for (let i = 0; i < list.length - 1; i++) { acc += list[i].n; cut = i + 1; if (acc >= tot / 2) break; }
      const part = L => L.length === 1 ? L[0] : {kids: bin(L), n: L.reduce((t, x) => t + x.n, 0)}; return [part(list.slice(0, cut)), part(list.slice(cut))]; };
    const mk = d => { const items = order(d).map(it => it.leaf ? {leaf: it.leaf, owner: d, n: 1} : mk(it)); return {d, kids: bin(items), n: items.reduce((t, x) => t + x.n, 0)}; };
    const G = mk(root);
    // 2) sizes: length ~ species^0.42 (so a path from the trunk to any leaf is about a crown radius), thickness ~ √species
    // length ~ species^0.42 (so a path from the trunk to a leaf is about a crown radius); each stretch is also at most ~80% of
    // the one before it. Where a lineage just sheds a small group, the stretch is short: the small group is a side shoot close
    // along the limb, so a long lineage makes one limb with shoots along it, not a tall spire
    const PX = .42, L1 = CR * (1 - Math.pow(2, -PX)) / Math.pow(N, PX), lenOf = g => { const L = L1 * Math.pow(g.n, PX);
      if (!g.kids || g.kids.length < 2) return L; const fb = Math.max(...g.kids.map(k => k.n)) / g.n; return L * (1 - .45 * Math.max(0, (fb - .6) / .4)); };
    const W0 = Rx * (.046 + .012 * m) * Math.min(1, Math.sqrt(N / 60)), wN = n => Math.max(.9, W0 * Math.sqrt(n / N));
    const DS = CR / 70, GC = DS * 2, grid = new Map(), gk = (i, j) => i + "," + j, chains = [], labelPos = new Map(), splitOf = new Map();
    const KC = N > 60 ? Math.ceil(Math.sqrt(N / 40)) : 0, LEAFg = Math.max(2, Math.min(300 * (.05 - .03 * m), Math.sqrt(Math.PI * 300 * 300 * .15 / N)));   // leaves per end shoot; expected leaf size
    const GAP = CR * .008, Q = [], LSH = .97 - .17 * m;   // clear space kept between branches, so their outlines never touch on screen
    const dirOf = h => [Math.sin(h), -Math.cos(h)];
    const addSeg = (ch, a, b) => { const r = Math.max(a.w, b.w) / 2 + DS;
      for (let i = Math.floor((Math.min(a.x, b.x) - r) / GC); i <= Math.floor((Math.max(a.x, b.x) + r) / GC); i++)
        for (let j = Math.floor((Math.min(a.y, b.y) - r) / GC); j <= Math.floor((Math.max(a.y, b.y) + r) / GC); j++) { const k = gk(i, j); if (!grid.has(k)) grid.set(k, []); grid.get(k).push({ch, a, b}); } };
    const segD = (p, a, b) => { const dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy || 1, t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2)); return Math.hypot(p.x - a.x - dx * t, p.y - a.y - dy * t); };
    const clearOf = (par, p, w, start) => { const r = w / 2 + GAP, i0 = Math.floor((p.x - r) / GC), i1 = Math.floor((p.x + r) / GC), j0 = Math.floor((p.y - r) / GC), j1 = Math.floor((p.y + r) / GC);
      for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) for (const s of grid.get(gk(i, j)) || []) {
        if ((s.ch === par || s.ch.parent === par) && Math.hypot(p.x - start.x, p.y - start.y) < (par ? par.wEnd : w) + DS * 2) continue;   // where it leaves its own fork
        if (segD(p, s.a, s.b) < (w + Math.max(s.a.w, s.b.w)) / 2 + GAP) return false; } return true; };
    // how much clear space there is around p (Infinity when no wood within R), with the same exemption at the branch's own fork
    const roomAt = (par, p, w, start, R) => { let m = Infinity; const i0 = Math.floor((p.x - R) / GC), i1 = Math.floor((p.x + R) / GC), j0 = Math.floor((p.y - R) / GC), j1 = Math.floor((p.y + R) / GC);
      for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) for (const s of grid.get(gk(i, j)) || []) {
        if ((s.ch === par || s.ch.parent === par) && Math.hypot(p.x - start.x, p.y - start.y) < (par ? par.wEnd : w) + DS * 2) continue;
        m = Math.min(m, segD(p, s.a, s.b) - (w + Math.max(s.a.w, s.b.w)) / 2); } return m; };
    const named = d => !!d.label && !d.syn && d.rank !== "fork" && d.rank !== "spray";
    // one branch: from P, heading h (0 = straight up), carrying the group g
    const CC = {x: 0, y: -CR * .52}, inCrown = q => Math.hypot(q.x / (CR * .98), (q.y - CC.y) / (CR * .62)) <= 1;   // the crown's outline, roughly
    const grow = (g, P, h, par, T, key, hParent, sec) => {
      const n = g.n, Tn = g.d || T, thick = Math.min(1, Math.sqrt(n / N) * 2.2), w1 = wN(n), w0 = par ? Math.min(par.wEnd, w1 * 1.12) : w1 * 1.15;
      const dn = (70 + 52 * Math.pow(1 - thick, 1.5)) * deg,   // thick wood stays well above level; only thin twigs may droop
         lean = Math.abs(hParent) > 15 * deg ? Math.sign(hParent) : 0;
      const lim = a => { a = Math.max(-dn, Math.min(dn, a)); if (lean > 0) a = Math.max(a, -28 * deg); if (lean < 0) a = Math.min(a, 28 * deg); return a; };
      const sag = Math.sign(h || hash(key + "s") - .5) * 18 * deg * Math.pow(1 - thick, 2), rise = -h * .08 * thick, bend = (hash(key + "b") - .5) * 18 * deg;
      // branches lean a little outward from below the crown's middle, so the crown fills out into a dome
      let L = Math.min(lenOf(g) * LSH * (.82 + .36 * hash(key + "l")), par ? par.L * (.84 + .12 * hash(key + "d")) : Infinity), best = null;
      // foresight: every group owns a share of the crown's edge (by how many species it carries, in tree order, children
      // splitting their parent's share), and a branch leans toward its own share, so early branches leave room for later ones
      { const phi = (sec[0] + sec[1]) / 2, tx = CC.x + CR * (.86 - .12 * m) * Math.sin(phi), ty = CC.y - CR * .56 * Math.cos(phi);
        const aim = Math.atan2(tx - P.x, -(ty - P.y)), dd = Math.atan2(Math.sin(aim - h), Math.cos(aim - h)); h += dd * (.15 + .5 * thick);   // big limbs plan ahead most
        // and a group still far from its share of the crown grows a longer stretch to get there (instead of bunching up early)
        if (!g.leaf && n > KC && par) { const ex = CC.x + CR * (.53 - .07 * m) * Math.sin(phi), ey = CC.y * .75 - CR * .38 * Math.cos(phi);
          L = Math.max(L, Math.min(Math.hypot(ex - P.x, ey - P.y) * .3 * LSH, par.L * .96, lenOf(g) * LSH * (1.1 + 1.2 * thick))); } }   // (thin groups only a little: a skinny branch stays short)
      const plan = (h0, L0, eb = 0) => { const h1 = lim(h0 + bend + sag + rise + eb), M = Math.max(4, Math.ceil(L0 / (DS * .5))), pts = [{x: P.x, y: P.y, w: w0}]; let x = P.x, y = P.y, ok = true, bad = 0;
        for (let k = 1; k <= M; k++) { const s = k / M, hk = h0 + (h1 - h0) * s, d = dirOf(hk); x += d[0] * L0 / M; y += d[1] * L0 / M;
          const p = {x, y, w: w0 + (w1 - w0) * s}; pts.push(p); if (ok && k >= 2 && !clearOf(par, p, p.w, P)) { ok = false; bad = k; } }
        return {pts, h1, ok, bad}; };
      h = lim(h);
      // a branch also looks ahead: if carrying on the way it ends would soon run into other wood, it bends away now (or leaves at a
      // slightly different angle) instead of growing straight at it; the clearest good option wins, small changes preferred
      const C = GAP * 4 + w1, ahead = r => { const E2 = r.pts[r.pts.length - 1], [ux, uy] = dirOf(r.h1), Lr = Math.max(L * .9, DS * 5); let m = C;
        for (const t of [.25, .5, .75, 1]) { m = Math.min(m, roomAt(par, {x: E2.x + ux * Lr * t, y: E2.y + uy * Lr * t}, w1, P, C + w1)); if (m <= 0) return 0; } return Math.max(0, m); };
      let good = null, goodS = -Infinity, nOk = 0;
      search: for (const f of [1, .8, .62, .45, .3]) for (const a of N > 3000 ? [0, 14, -14, 28, -28, 45, -45] : [0, 9, -9, 18, -18, 28, -28, 40, -40, 55, -55, 70, -70])
        for (const eb of N > 3000 ? [0] : [0, 22, -22, 40, -40]) { if (eb && !nOk && a) continue;
          const r = plan(lim(h + a * deg), L * f, eb * deg); if (!r.ok) { if (!best || r.bad > best.bad) best = r; continue; }
          nOk++; const ah = ahead(r), sc = ah / C - Math.abs(a) * .004 - Math.abs(eb) * .003 - (1 - f) * .6;
          if (sc > goodS) { goodS = sc; good = r; } if (ah >= C || nOk >= 30) break search; }
      if (good) best = good;
      if (!best.ok && best.bad > 6) { best.pts = best.pts.slice(0, best.bad - 2); best.ok = true; }   // stop short of the other wood
      if (!best.ok && !g.leaf && n > Math.max(4, KC)) {   // a bigger group with no clear way: its parts try separately from here
        const A2 = 30 * deg, sg = hash(key + "m") < .5 ? 1 : -1; g.kids.forEach((k, i) => { const sc2 = kidSec(g, sec, i, (i ? 1 : -1) * sg); Q.push(() => grow(k, P, h + (i ? 1 : -1) * A2 * sg, par, Tn, key + "m" + i, hParent, sc2)); }); return; }
      if (!best.ok && par && n <= Math.max(4, KC)) {   // no clear way for a small group: its leaves sit right where it would have branched off
        const lv = []; (function w(x){ if (x.leaf) lv.push(x); else x.kids.forEach(w); })(g);
        // (spread back along the branch it would have left, alternating sides, like leaves along a twig)
        let at = par.pts.length - 1; while (at > 0 && Math.hypot(par.pts[at].x - P.x, par.pts[at].y - P.y) > DS) at--;
        const stride = Math.max(1, Math.round(LEAFg * .55 / (DS * .5)));
        lv.forEach((x, j) => { const i = Math.max(0, at - Math.floor(j / 2) * stride * 2 - (j % 2) * stride), q = par.pts[i], q0 = par.pts[Math.max(0, i - 1)], q1 = par.pts[Math.min(par.pts.length - 1, i + 1)];
          const hd = Math.atan2(q1.x - q0.x, -(q1.y - q0.y)), side = j % 2 ? 1 : -1, [nx, ny] = dirOf(hd + side * Math.PI / 2), o = q.w / 2;
          leafEls.push({spc: x.leaf, path: keyPath.get(x.owner), done: true, bx: q.x + nx * o, by: q.y + ny * o, tw: hd + side * (40 + 30 * hash(x.leaf.id + "a")) * deg, sc: .85 + hash(x.leaf.id + "z") * .3, chain: par}); par.leaves++; });
        return; }
      // past the crown's outline, a branch stops short
      { const P2 = best.pts; let cut = P2.length; for (let i = 2; i < P2.length; i++) if (!inCrown(P2[i])) { cut = Math.max(2, i); break; } if (cut < P2.length && !g.leaf) best.pts = P2.slice(0, cut + 1); }
      const ch = {id: chains.length, parent: par, T: Tn, pts: best.pts, leaves: 0, wEnd: w1, L: L, g}; chains.push(ch);
      for (let i = 1; i < ch.pts.length; i++) addSeg(ch, ch.pts[i - 1], ch.pts[i]);
      if (g.d && named(g.d) && !labelPos.has(g.d)) labelPos.set(g.d, {x: P.x, y: P.y, dir: dirOf(h)});
      const E = ch.pts[ch.pts.length - 1], hE = best.h1;
      if (g.leaf) { leafEls.push({spc: g.leaf, path: keyPath.get(g.owner), done: true, bx: E.x, by: E.y, tw: hE, sc: .85 + hash(g.leaf.id + "z") * .3, chain: ch}); ch.leaves++; return; }
      if (n <= KC) {   // the last twig is a little leafy shoot: leaves alternating up it and one at its tip (two prongs when there are many)
        const lv = []; (function w(x){ if (x.leaf) lv.push(x); else x.kids.forEach(w); })(g);
        const prongs = n > 6 ? [lv.slice(0, n >> 1), lv.slice(n >> 1)] : [lv];
        prongs.forEach((pl, pi) => { const k = pl.length, want = LEAFg * .5 * (k + .5), ws = Math.max(.6, w1 * .7);
          // the shoot takes the clearest way out (it may be shorter, with its leaves closer together)
          let hp = hE + (prongs.length > 1 ? (pi ? 1 : -1) * (20 + 10 * hash(key + "p")) * deg : 0), Ls = 0;
          for (const a of [0, 15, -15, 30, -30, 50, -50]) { const h2 = hp + a * deg, [vx, vy] = dirOf(h2); let l = 0;
            for (let t = DS * .5; t <= want + 1e-6; t += DS * .5) { if (!clearOf(ch, {x: E.x + vx * t, y: E.y + vy * t}, ws, E)) break; l = t; }
            if (l > Ls + 1e-6) { Ls = l; var hb = h2; } if (Ls >= want - 1e-6) break; }
          if (Ls > 0) hp = hb; Ls = Math.max(LEAFg * .3, Math.min(want, Ls)); const [ux, uy] = dirOf(hp), tipP = {x: E.x + ux * Ls, y: E.y + uy * Ls, w: prongs.length > 1 ? .6 : ws};
          if (prongs.length > 1) { const c2 = {id: chains.length, parent: ch, T: Tn, pts: [{x: E.x, y: E.y, w: Math.max(.6, w1 * .6)}, tipP], leaves: 0, wEnd: .6, L: Ls, g}; chains.push(c2); addSeg(c2, c2.pts[0], tipP); }
          else { const last = ch.pts[ch.pts.length - 1]; ch.pts.push(tipP); addSeg(ch, last, tipP); }
          const owner = prongs.length > 1 ? chains[chains.length - 1] : ch;
          pl.forEach((x, j) => { const last = j === k - 1, t = last ? Ls : Ls * (j + .7) / (k + .2), side = (j + pi) % 2 ? 1 : -1;
            leafEls.push({spc: x.leaf, path: keyPath.get(x.owner), done: true, bx: E.x + ux * t, by: E.y + uy * t, tw: last ? hp : hp + side * (40 + 25 * hash(x.leaf.id + "a")) * deg, sc: .85 + hash(x.leaf.id + "z") * .3, chain: owner}); owner.leaves++; }); });
        return; }
      if (g.kids.length === 1) { Q.push(() => grow(g.kids[0], E, hE, ch, Tn, key + "c", hE, sec)); return; }
      // a fork: the bigger branch barely turns, the smaller one leaves wider (the more unequal the split, the wider); the
      // sides are swapped now and then so a limb branches both ways
      const A = (48 + 34 * hash(key + "a")) * deg, flip = hash(key + "f") < .5 ? 1 : -1;
      g.kids.forEach((k, i) => { const f = k.n / n, s = (i ? 1 : -1) * flip, sc2 = kidSec(g, sec, i, s); Q.push(() => grow(k, E, hE + s * A * Math.pow(1 - f, 1.1), ch, Tn, key + i, hE, sc2)); });
    };
    // a child's share of its parent's share of the crown edge: the one heading left takes the left part, sized by its species
    const kidSec = (g, sec, i, s) => { const k = g.kids[i], o = g.kids[1 - i], cut = sec[0] + (sec[1] - sec[0]) * (s < 0 ? k.n : o.n) / g.n;
      return s < 0 ? [sec[0], cut] : [cut, sec[1]]; };
    // the main limbs leave the trunk top side by side
    // (a grown tree has 3-5 main limbs: the biggest groups are opened up until there are enough, keeping their order, and the
    // limbs fan out across the trunk top by weight)
    { let limbs = G.kids.map(k => ({g: k, T: root}));
      const want = N < 20 ? 2 : N < 100 ? 3 : N < 1000 ? 4 : 5;
      while (limbs.length < want) { let bi = -1; limbs.forEach((l, i) => { if (!l.g.leaf && l.g.kids.length > 1 && (bi < 0 || l.g.n > limbs[bi].g.n)) bi = i; });
        if (bi < 0 || limbs[bi].g.n < N / want * 1.15 || Math.min(...limbs[bi].g.kids.map(k => k.n)) < N / want * .4) break;   // no tiny limbs wedged between big ones
        const L0 = limbs[bi], T2 = L0.g.d || L0.T;
        if (L0.g.d && named(L0.g.d)) splitOf.set(L0.g.d, L0.g.kids);
        limbs.splice(bi, 1, ...L0.g.kids.map(k => ({g: k, T: T2}))); }
      const S = (44 + 12 * m + 8 * (hash(skey(root) + "S") - .5)) * deg; let acc = 0;
      const PHI = (100 - 4 * m) * deg;   // the crown's edge runs from low on the left, over the top, to low on the right
      limbs.forEach((l, i) => { const u = (acc + l.g.n / 2) / N, sc0 = [-PHI + 2 * PHI * acc / N, -PHI + 2 * PHI * (acc + l.g.n) / N]; acc += l.g.n; const s = limbs.length === 1 ? 0 : u - .5;
        Q.push(() => grow(l.g, {x: s * W0 * .8, y: W0 * .3}, s * 2 * S + (hash("r" + i) - .5) * 8 * deg, null, l.T, "r" + i, 0, sc0)); });
      for (let qi = 0; qi < Q.length; qi++) Q[qi]();   // all branches grow together, a stretch at a time (no limb takes all the room first)
      splitOf.forEach((ks, d) => { if (labelPos.has(d)) return; const k = ks.reduce((a, b) => b.n > a.n ? b : a), ch = chains.find(c => c.g === k);
        if (ch) labelPos.set(d, {x: ch.pts[0].x, y: ch.pts[0].y, dir: [0, -1]}); }); }
    // widths from what each branch really carries (da Vinci: its cross-section = all the leaves beyond it), counted after growing,
    // so a branch whose groups had to go elsewhere thins out instead of staying thick, and every branch tapers into its forks
    { const sub = chains.map(c => c.leaves);
      for (let i = chains.length - 1; i >= 0; i--) { const p = chains[i].parent; if (p) sub[p.id] += sub[i]; }
      chains.forEach((c, i) => { const kidsN = sub[i] - c.leaves, wEndNew = kidsN > 0 ? wN(kidsN) : Math.max(.6, wN(1) * .7);
        const w0 = Math.min(wN(Math.max(1, sub[i])), c.parent ? c.parent.wEndNew : Infinity), w1 = Math.min(w0, wEndNew); c.wEndNew = w1;
        const M = c.pts.length - 1; c.pts.forEach((pt, k) => { pt.w = Math.min(pt.w, w0 + (w1 - w0) * (M ? k / M : 1)); }); }); }
    let crownR = 1; leafEls.forEach(l => crownR = Math.max(crownR, Math.hypot(l.bx, l.by)));
    LEAF = Math.max(crownR * .007, Math.min(crownR * (.05 - .03 * m + .04 * Math.max(0, 1 - N / 60)), Math.sqrt(Math.PI * crownR * crownR * .5 * (.3 + .5 * m) / N)));   // small leaves: a grown tree's leaves are tiny next to the tree
    base = crownR * (.48 - .16 * m);   // young trees stand taller on a slimmer trunk
    const TW = TWtop = Math.max(W0 * 1.3, crownR * (.065 + .03 * m) * Math.min(1, Math.pow(N / 40, .6)));   // trunk width at the top
    // 3) branches: each stretch between forks is one smooth stroke, named after its group
    const chaikin = pts => { if (pts.length < 3) return pts; const out = [pts[0]];
      for (let i = 0; i < pts.length - 1; i++) { const a = pts[i], b = pts[i + 1];
        if (i > 0) out.push({x: a.x * .75 + b.x * .25, y: a.y * .75 + b.y * .25, w: a.w * .75 + b.w * .25});
        if (i < pts.length - 2) out.push({x: a.x * .25 + b.x * .75, y: a.y * .25 + b.y * .75, w: a.w * .25 + b.w * .75}); }
      out.push(pts[pts.length - 1]); return out; };
    chains.forEach(ch => { const st = {pts: chaikin(ch.pts), cls: "br-path", key: skey(ch.T), path: keyPath.get(ch.T), chain: ch}; ch.stroke = st; strokes.push(st); });
    treeInfo = {labelPos, skey, root};
    // 5) turn each leaf toward open space (a bit of randomness too), so they don't all point straight out along their twigs
    { const cell = LEAF * 1.2, grid = new Map(), gk = (x, y) => Math.floor(x / cell) + "," + Math.floor(y / cell);
      const add = (x, y, w) => { const k = gk(x, y); if (!grid.has(k)) grid.set(k, []); grid.get(k).push([x, y, w]); };
      const crowd = (x, y, R) => { let c = 0; const i0 = Math.floor(x / cell), j0 = Math.floor(y / cell), n = Math.ceil(R / cell);
        for (let i = i0 - n; i <= i0 + n; i++) for (let j = j0 - n; j <= j0 + n; j++) for (const [px, py, w] of grid.get(i + "," + j) || []) {
          const d = Math.hypot(px - x, py - y); if (d < R) c += w * (1 - d / R); } return c; };
      leafEls.forEach(l => add(l.bx, l.by, .6));                       // every leaf's base takes up a little room
      strokes.forEach(st => { if (st.pts.length > 1) st.pts.forEach((p, i) => i % 2 || add(p.x, p.y, .5)); });   // and so do the branches
      if (N > 3000) leafEls.forEach(l => l.th = l.tw + (hash(l.spc.id + "o") - .5) * 150 * deg);   // thousands of tiny leaves: just scatter them (much faster)
      else leafEls.slice().sort((a, b) => hash(a.spc.id + "q") - hash(b.spc.id + "q")).forEach(l => {
        const L = LEAF * l.sc; let best = l.tw, bestC = Infinity;
        for (let j = -7; j <= 7; j++) { const th = l.tw + j * 16 * deg, mx = l.bx + Math.sin(th) * L * .6, my = l.by - Math.cos(th) * L * .6;
          const c = crowd(mx, my, L * 1.1) + Math.abs(j) * .05 + hash(l.spc.id + ":" + j) * .45;   // emptier is better; slight pull toward the twig's line; a little chance
          if (c < bestC) { bestC = c; best = th; } }
        l.th = best; add(l.bx + Math.sin(best) * L * .45, l.by - Math.cos(best) * L * .45, 1); add(l.bx + Math.sin(best) * L * .85, l.by - Math.cos(best) * L * .85, 1);
      }); }
    // 6) where leaves crowd together, they get smaller (down to half size) until each one can be told apart: they may touch
    //    or overlap a little, but no leaf hides most of another
    for (let pass = 0; pass < 3; pass++) {
      const cell = LEAF * 1.2, g2 = new Map(), key2 = (x, y) => Math.floor(x / cell) + "," + Math.floor(y / cell);
      const ctr = l => { const L = LEAF * l.sc; return [l.bx + Math.sin(l.th) * L * .5, l.by - Math.cos(l.th) * L * .5, L]; };
      leafEls.forEach((l, i) => { const [x, y] = ctr(l), k = key2(x, y); if (!g2.has(k)) g2.set(k, []); g2.get(k).push(i); });
      const shrink = new Float64Array(leafEls.length).fill(1);
      leafEls.forEach((l, i) => { const [x, y, L] = ctr(l), i0 = Math.floor(x / cell), j0 = Math.floor(y / cell);
        for (let a = i0 - 1; a <= i0 + 1; a++) for (let b = j0 - 1; b <= j0 + 1; b++) for (const j of g2.get(a + "," + b) || []) { if (j === i) continue;
          const [x2, y2, L2] = ctr(leafEls[j]), d = Math.hypot(x - x2, y - y2), need = (L + L2) / 2 * .62;
          if (d < need) shrink[i] = Math.min(shrink[i], Math.max(.8, d / need)); } });
      let any = false; leafEls.forEach((l, i) => { if (shrink[i] < 1 && l.sc > .45) { l.sc = Math.max(.45, l.sc * shrink[i]); any = true; } });
      if (!any) break;
    }
  } else if (stage === "sprout") {

    // a single young stem with its leaves alternating up it, in tree order
    const all = []; (function w(n){ all.push(...n.sp); n.kids.forEach(w); })(root); all.sort((a, b) => a._phi - b._phi);
    const stem = {pts: [], cls: "br-path", key: root.key, path: [root.key, ...(root.alias || [])]}, M = 18, lean = (hash(root.key) - .5) * 24;
    for (let k = 0; k <= M; k++) { const s = k / M; stem.pts.push({x: Math.sin(s * Math.PI * 1.3 + hash(root.key) * 2) * 9 * s + lean * s * s, y: base - s * base, w: 5.5 - 3 * s}); }
    strokes.push(stem);
    all.forEach((spc, i) => { const last = i === all.length - 1, idx = last ? M : Math.round(M * (.38 + .55 * (i + 1) / all.length));
      leafOn(spc, stem, idx, last ? 0 : (i % 2 ? 1 : -1), last ? 0 : (48 + hash(spc.id + "a") * 20) * deg, stem.path); });
  } else {
  if (root.sp.length) twig(root, 0, 0, 0, [root.key], null);
  kids.forEach(k => { const th = Math.max(-45 * deg, Math.min(45 * deg, sumPhi.get(k) / k.count * .5));
    growAxis(k, Math.sin(th) * tw * .55, 10, th, root.age, [root.key, ...(root.alias || [])], 1, null); });
  const trunk = {pts: [], cls: "tv-trunk", key: null, path: [], fixed: true};
  for (let k = 0; k <= 12; k++) { const s = k / 12; trunk.pts.push({x: Math.sin(s * 2.4 + hash(root.key) * 3) * tw * .06, y: base - s * (base + 6), w: tw * (1.35 - .2 * Math.pow(s, .6))}); }
  strokes.push(trunk);
  }
  let trunkAt = null;
  if (stage === "tree") {   // a short, stout trunk that flares at the base and reaches up into the limbs
    const TW = TWtop, top = -TW * .15; tw = TW;
    trunkAt = s => ({x: Math.sin(s * 2.1 + hash(root.key) * 3) * TW * .05 * (1 - s), y: base + 4 - s * (base + 4 - top), w: TW * (1 + (.3 + .1 * m) * Math.pow(1 - s, 2.2))});   // straight where it meets the limbs
    const trunk = {pts: [], cls: "tv-trunk", key: null, path: [], fixed: true};
    for (let k = 0; k <= 14; k++) trunk.pts.push(trunkAt(k / 14));
    strokes.unshift(trunk);
  }
  let rootReach = 0, soil = "";
  if (stage === "tree") {   // the trunk spreads into a few surface roots that curve out and dive into the soil (more, and longer, on old trees)
    const TWb = trunkAt(0).w, spots = m > .4 ? [-1, -.5, .55, 1] : [-1, 1];
    spots.forEach((u, r) => { const hr = hash(root.key + "root" + r), side = Math.abs(u) > .8;
      // a root lies on the ground: its underside is the soil line, its top sweeps down from the trunk to a thin tip
      const x0 = u * TWb * .25, x1 = u * TWb * (side ? .72 + .22 * hr + .08 * m : .6 + .15 * hr), W = TWb * (side ? .48 + .14 * hr : .34 + .08 * hr);
      const E0 = {x: x1, y: base + 4}, pts = [], wAt = t => Math.max(1, W * Math.pow(1 - t, 1.7));
      for (let k = 0; k <= 12; k++) { const t = k / 12, w = wAt(t); pts.push({x: x0 + (x1 - x0) * t, y: base + 4 - w / 2, w}); }
      // bark: a furrow or two that runs down the trunk and bends out along the root, thinning toward its tip
      if (TWb > 14) (side ? [.62, .32] : [.5]).forEach((f, j) => { const tS = .32 + .1 * j, top = base + 4 - TWb * (.55 + .15 * hash(r + "fu" + j)), xs = x0 + (x1 - x0) * tS * .2;
        let d = `M${f1(xs)} ${f1(top)}Q${f1(xs)} ${f1(base + 4 - wAt(tS) * f)} `, first = true;
        for (let t = tS; t <= .82 - .12 * j; t += .06) { const x = x0 + (x1 - x0) * t, y = base + 4 - wAt(t) * f; d += first ? `${f1(x)} ${f1(y)}` : `L${f1(x)} ${f1(y)}`; first = false; }
        bark.push(d); });
      rootReach = Math.max(rootReach, Math.abs(E0.x));
      strokes.push({pts, cls: "tv-root", key: null, path: [], fixed: true}); });
  }
  // 3) settle each leaf: attached straight to the branch edge, turned and (if needed) shrunk until it covers no branch
  const CELL = 24, gridOf = () => new Map(), gkey = (i, j) => i + "," + j;
  const segGrid = gridOf(), leafGrid = gridOf();
  const put = (g, x0, y0, x1, y1, item) => { for (let i = Math.floor(x0 / CELL); i <= Math.floor(x1 / CELL); i++) for (let j = Math.floor(y0 / CELL); j <= Math.floor(y1 / CELL); j++) {
    const k = gkey(i, j); if (!g.has(k)) g.set(k, []); g.get(k).push(item); } };
  const near = (g, x, y, r) => { const out = new Set(); for (let i = Math.floor((x - r) / CELL); i <= Math.floor((x + r) / CELL); i++) for (let j = Math.floor((y - r) / CELL); j <= Math.floor((y + r) / CELL); j++) (g.get(gkey(i, j)) || []).forEach(v => out.add(v)); return out; };
  strokes.forEach(s => { for (let i = 1; i < s.pts.length; i++) { const a = s.pts[i - 1], b = s.pts[i], h = Math.max(a.w, b.w) / 2;
    put(segGrid, Math.min(a.x, b.x) - h, Math.min(a.y, b.y) - h, Math.max(a.x, b.x) + h, Math.max(a.y, b.y) + h, {a, b, h: (a.w + b.w) / 4}); } });
  const segDist = (x, y, a, b) => { const dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy || 1, t = Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / l2));
    return Math.hypot(x - a.x - dx * t, y - a.y - dy * t); };
  const TRY = [0, 12, -12, 24, -24, 36, -36, 50, -50, 65, -65, 80, -80].map(v => v * deg), SIZES = [1, .85, .72, .6, .5];
  leafEls.forEach(l => { if (l.done) return;
    const P = l.stroke.pts, p = P[l.i], q = P[Math.max(0, l.i - 1)], r0 = P[Math.min(P.length - 1, l.i + 1)];
    const tx = (l.i === P.length - 1 ? p.x - q.x : r0.x - q.x), ty = (l.i === P.length - 1 ? p.y - q.y : r0.y - q.y), tl = Math.hypot(tx, ty) || 1;
    const t = Math.atan2(tx / tl, -ty / tl), nx = -ty / tl, ny = tx / tl;
    const ax = l.side ? p.x + nx * l.side * p.w * .45 : p.x + tx / tl * p.w * .3, ay = l.side ? p.y + ny * l.side * p.w * .45 : p.y + ty / tl * p.w * .3;
    const goal = t + l.side * l.off;
    let best = null; const reachR = LEAF * l.sc + 4, segsN = [...near(segGrid, ax, ay, reachR + 30)], leavesN = [...near(leafGrid, ax, ay, reachR + 20)];   // look up neighbours once per leaf
    for (const sz of SIZES) { for (const dt of TRY) {
      const th = goal + dt * (l.side || 1), [ux, uy] = dirV(th), L = LEAF * l.sc * sz, rr = L * .3;
      // the leaf, as two circles along its midrib
      const cs = [[ax + ux * L * .36, ay + uy * L * .36], [ax + ux * L * .7, ay + uy * L * .7]];
      let hit = 0, crowd = 0;
      for (const [x, y] of cs) {
        for (const s of segsN) { const o = rr + s.h - segDist(x, y, s.a, s.b) - .5; if (o > 0) hit += o; }
        for (const c of leavesN) { const o = rr + c.r - Math.hypot(x - c.x, y - c.y); if (o > 0) crowd += o; }
      }
      const cost = hit * 10 + crowd * 4 + Math.abs(dt) * 2 + (1 - sz) * 6;
      if (!best || cost < best.cost) best = {cost, th, sz, cs, rr, hit};
      if (!hit && crowd < .5) break;
    } if (best && !best.hit && best.cost < 4) break; }
    l.bx = ax; l.by = ay; l.th = best.th; l.sc *= best.sz;
    best.cs.forEach(([x, y]) => put(leafGrid, x - best.rr, y - best.rr, x + best.rr, y + best.rr, {x, y, r: best.rr}));
  });
  // 4) zoom boxes, bark strokes, and fit the drawing into the view
  strokes.forEach(s => s.pts.forEach(p => grow(s.path, p.x, p.y)));
  leafEls.forEach(l => { const [ux, uy] = dirV(l.th); grow(l.path, l.bx, l.by); grow(l.path, l.bx + ux * LEAF * l.sc, l.by + uy * LEAF * l.sc); });
  // bark, the same style on the trunk and every branch: furrows that follow the wood's direction, spread across its width,
  // broken into medium-length dashes (more furrows and longer dashes on thicker wood), plus the odd crack on big limbs
  strokes.forEach((s, si) => { const pts = s.pts; if (s.cls === "tv-root" || pts.length < 2) return;
    const avgW = pts.reduce((t, p) => t + p.w, 0) / pts.length; if (avgW < 4.5) return;
    const segL = []; let total = 0; for (let i = 1; i < pts.length; i++) { const l = Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y); segL.push(l); total += l; }
    const at = d => { let i = 0; while (i < segL.length - 1 && d > segL[i]) { d -= segL[i]; i++; } const a = pts[i], b = pts[i + 1], t = Math.min(1, d / (segL[i] || 1)), l = segL[i] || 1;
      return {x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, w: a.w + (b.w - a.w) * t, nx: -(b.y - a.y) / l, ny: (b.x - a.x) / l}; };
    const lanes = Math.max(1, Math.min(9, Math.round(avgW / 11))), ds = Math.max(3, Math.min(14, avgW * .3));
    for (let ln = 0; ln < lanes; ln++) {
      const u = lanes === 1 ? (hash(si + "u") - .5) * .5 : -.72 + 1.44 * (ln + .5) / lanes + (hash(si + ":" + ln) - .5) * .1;
      let d = ds * (.3 + hash(si + "s" + ln)), k = 0;
      while (d < total - ds) {
        const h = hash(si + ":" + ln + ":" + k++), len = ds * (2 + 3.5 * h), gap = ds * (.6 + 1.2 * hash(si + "g" + ln + ":" + k));
        let path = "";
        for (let e = d; e <= Math.min(total - ds * .5, d + len); e += ds * .5) { const p = at(e), off = u * p.w / 2 * .88 + Math.sin(e / ds * 1.3 + ln) * p.w * .015;
          path += `${path ? "L" : "M"}${f1(p.x + p.nx * off)} ${f1(p.y + p.ny * off)}`; }
        if (path.includes("L")) barkOf[si] = (barkOf[si] || "") + path;
        d += len + gap;
      }
    }
    if (avgW > 18) for (let c = 0; c < Math.floor(total / (avgW * 2.2)); c++) {   // a few short cracks across big wood
      const p = at(total * (.1 + .8 * hash(si + "c" + c))), off = (hash(si + "co" + c) - .5) * p.w * .6, w = p.w * .07, tx = p.ny, ty = -p.nx;
      const x = p.x + p.nx * off, y = p.y + p.ny * off;
      barkOf[si] = (barkOf[si] || "") + (`M${f1(x - p.nx * w)} ${f1(y - p.ny * w)}Q${f1(x + tx * w * .5)} ${f1(y + ty * w * .5)} ${f1(x + p.nx * w)} ${f1(y + p.ny * w)}`);
    }
  });
  { const G = Math.max(tw * 3.2, rootReach * 1.8, 70), inner = Math.max(rootReach, tw * .7);   // the ground: one line of soil right across, the tree standing on it; a few pebbles and tufts of grass
    const gy = x => { const o = Math.max(0, Math.abs(x) - inner) / Math.max(1, G - inner); return base + 1.5 + o * o * 3 + (hash("gy" + Math.round(x / 6)) - .5) * 1.4 * Math.min(1, o * 4); };
    { let d = ""; for (let x = -G; x <= G + .1; x += 6) d += `${d ? "L" : "M"}${f1(x)} ${f1(gy(x))}`; ground.push(d); soil = d + `L${f1(G)} ${f1(base + 40)}L${f1(-G)} ${f1(base + 40)}Z`; }   // the soil hides where the trunk and roots go underground
    for (let i = 0; i < 5; i++) { const x = (hash("pb" + i) - .5) * G * 1.8; if (Math.abs(x) < inner + 4) continue; const r = 1 + hash("pr" + i) * 1.4;   // pebbles
      ground.push(`M${f1(x - r)} ${f1(gy(x) + r * .6)}a${f1(r)} ${f1(r * .6)} 0 1 0 ${f1(r * 2)} 0a${f1(r)} ${f1(r * .6)} 0 1 0 ${f1(-r * 2)} 0`); }
    // grass: tufts of 4-7 curved blades fanning out from one spot, the middle ones tallest, a few near the roots
    for (let i = 0; i < 9; i++) { const sd = i % 2 ? 1 : -1, x = sd * (inner + 3 + Math.pow(hash("gx" + i), 1.4) * (G - inner - 6)), y = gy(x) - .5;
      const nb = 4 + Math.floor(hash("gn" + i) * 4), H = 6 + hash("gh" + i) * 8, lean = (hash("gl" + i) - .5) * 4;
      for (let j = 0; j < nb; j++) { const u = nb === 1 ? 0 : j / (nb - 1) - .5, a = (u * 70 + (hash("ga" + i + ":" + j) - .5) * 14) * deg, h = H * (1 - Math.abs(u) * .7) * (.8 + .4 * hash("gb" + i + ":" + j));
        const x0 = x + u * 3, ex = x0 + Math.sin(a) * h + lean, ey = y - Math.cos(a) * h;
        ground.push(`M${f1(x0)} ${f1(y)}Q${f1(x0 + Math.sin(a) * h * .15)} ${f1(y - h * .6)} ${f1(ex)} ${f1(ey)}`); } } }
  if (trunkAt) {   // a knot on the trunk
    const p = trunkAt(.45), x = p.x + p.w * .18, r = p.w * .06; bark.push(`M${f1(x - r)} ${f1(p.y)}a${f1(r)} ${f1(r * 1.6)} 0 1 0 ${f1(r * 2)} 0a${f1(r)} ${f1(r * 1.6)} 0 1 0 ${f1(-r * 2)} 0`);
  }
  let bx0 = Infinity, by0 = Infinity, bx1 = -Infinity, by1 = -Infinity;
  for (const b of boxes.values()) { bx0 = Math.min(bx0, b[0]); by0 = Math.min(by0, b[1]); bx1 = Math.max(bx1, b[2]); by1 = Math.max(by1, b[3]); }
  bx0 = Math.min(bx0, -Math.max(tw * 3.2, 70)) - 30; bx1 = Math.max(bx1, Math.max(tw * 3.2, 70)) + 30; by0 -= 30; by1 = base + 24;
  if (stage !== "tree") { const half = Math.max(-bx0, bx1, 190); bx0 = -half; bx1 = half; by0 = Math.min(by0, by1 - half * 1.5); }
  else if (m < 1) { const f = .62 + .38 * m, h = by1 - by0, H2 = h / (.88 + .12 * m), half = Math.max(-bx0, bx1) / f;   // a young tree leaves room to grow in its frame
    by0 = by1 - H2; bx0 = Math.min(bx0, -half); bx1 = Math.max(bx1, half); }   // small plants: centered, with room to grow
  const W = 1000, scale = W / (bx1 - bx0); if (trunkAt) by1 = Math.max(by1, base + 1.5 + 40 / scale);   // room underground for the note
  const H = Math.round((by1 - by0) * scale);
  const T = (x, y) => [(x - bx0) * scale, (y - by0) * scale], tr = `matrix(${f1(scale * 1000) / 1000} 0 0 ${f1(scale * 1000) / 1000} ${f1(-bx0 * scale)} ${f1(-by0 * scale)})`;
  for (const [k, b] of boxes) { const [a, c] = [T(b[0], b[1]), T(b[2], b[3])]; boxes.set(k, [a[0], a[1], c[0], c[1]]); }
  // 5) draw: smooth outlines with rounded tips (thick rust under a background fill, so touching limbs merge cleanly)
  const outline = (pts, flat) => {
    const Lp = [], Rp = [];
    pts.forEach((p, i) => { const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
      const dx = b.x - a.x, dy = b.y - a.y, l = Math.hypot(dx, dy) || 1, nx = -dy / l, ny = dx / l;
      Lp.push([p.x + nx * p.w / 2, p.y + ny * p.w / 2]); Rp.push([p.x - nx * p.w / 2, p.y - ny * p.w / 2]); });
    const e = pts[pts.length - 1], q = pts[pts.length - 2], dx = e.x - q.x, dy = e.y - q.y, l = Math.hypot(dx, dy) || 1, ux = dx / l, uy = dy / l, nx = -uy, ny = ux, r = e.w / 2, cap = [];
    if (!flat) for (let k = 1; k < 8; k++) { const a = Math.PI * k / 8; cap.push([e.x + nx * r * Math.cos(a) + ux * r * Math.sin(a), e.y + ny * r * Math.cos(a) + uy * r * Math.sin(a)]); }
    const ring = [...Lp, ...cap, ...Rp.reverse()];
    let d = `M${f1(ring[0][0])} ${f1(ring[0][1])}`;
    for (let i = 1; i < ring.length - 1; i++) d += `Q${f1(ring[i][0])} ${f1(ring[i][1])} ${f1((ring[i][0] + ring[i + 1][0]) / 2)} ${f1((ring[i][1] + ring[i + 1][1]) / 2)}`;
    return d + `L${f1(ring[ring.length - 1][0])} ${f1(ring[ring.length - 1][1])}Z`;
  };
  const out = strokes.map(s => ({d: outline(s.pts, s.cls === "tv-trunk"), cls: s.cls, key: s.key,
    thin: s.cls === "br-path" && s.pts.reduce((t, p) => t + p.w, 0) / s.pts.length * scale < 5}));   // thin twigs: solid rust, no outline (an outline would make them look twice as thick)
  const leafPath = `M0 0 C${f1(LEAF*.5)} ${f1(-LEAF*.2)} ${f1(LEAF*.45)} ${f1(-LEAF*.8)} 0 ${-LEAF} C${f1(-LEAF*.45)} ${f1(-LEAF*.8)} ${f1(-LEAF*.5)} ${f1(-LEAF*.2)} 0 0Z`;
  const leaves = leafEls.map(({spc, bx, by, th, sc}, i) => {
    const ph = opt.photoOf(spc), fill = opt.colorOf(spc);
    const img = ph ? `<image href="${esc(ph)}" x="${f1(-LEAF*.5)}" y="${f1(-LEAF)}" width="${f1(LEAF)}" height="${f1(LEAF)}" preserveAspectRatio="xMidYMid slice" clip-path="url(#tv-leaf)"/>` : "";
    const body = `<path d="${leafPath}" fill="${fill}"/>${img}<path d="${leafPath}" class="tv-leaf-edge"/>${ph ? "" : `<path d="M0 -1 L0 ${f1(-LEAF*.85)}" class="tv-vein"/>`}`;
    // a species new since the last visit grows in: the leaf unfolds from its stem, overshoots a touch and settles
    const grow = opt.isNew && opt.isNew(spc) ? `<g transform="scale(0)"><animateTransform attributeName="transform" type="scale" values="0;1.2;1" keyTimes="0;.65;1" dur="1.1s" begin="indefinite" fill="freeze"/>${body}</g>` : "";
    return `<g class="tv-leaf" data-i="${i}" transform="translate(${f1(bx)} ${f1(by)}) rotate(${f1(th / deg)}) scale(${sc.toFixed(2)})"><title>${esc(cap(spc.common || spc.sci))}</title>
      ${grow || body}</g>`;
  }).join("");
  // labels: every named group gets one, where its own branch begins (or, failing that, in the middle of its leaves). Only the
  // groups one step below the one in focus are shown: the whole tree shows its top groups; tap one to zoom in on just that part
  const named = d => !!d.label && !d.syn && d.rank !== "fork" && d.rank !== "spray";
  const nodeByKey = new Map(), parentN = new Map();
  (function w(d, par){ if (named(d) || d === root) { nodeByKey.set(String(d.key), d); (d.alias || []).forEach(a => nodeByKey.has(String(a)) || nodeByKey.set(String(a), d)); }
    const np = named(d) || d === root ? d : par; d.kids.forEach(k => { if (named(k)) parentN.set(k, np); w(k, np); }); })(root, null);
  const namedKids = d => d.kids.flatMap(k => named(k) ? [k] : namedKids(k));
  const rootKey = String(root.key), lp = treeInfo ? treeInfo.labelPos : new Map();
  const labelInfo = [];
  // the level of the tree of life a group is at
  const RANKS_PL = {Domain: "Domains", Kingdom: "Kingdoms", Phylum: "Phyla", Class: "Classes", Order: "Orders", Family: "Families", Genus: "Genera", Clade: "Clades"};
  const rankOf = d => { if (!d) return ""; const nm = String(d.latin || d.name || "");
    if (nm === "Life" && d === root) return "";
    if (["Eukaryota", "Bacteria", "Archaea"].includes(nm)) return "Domain";
    const r = String(d.rank || ""); return {kingdom: "Kingdom", phylum: "Phylum", class: "Class", order: "Order", family: "Family", genus: "Genus", clade: "Clade"}[r] || ""; };
  const names = d => { const la = String(d.latin || d.name || d.label || ""), en = String(d.label || ""); return [la, en.toLowerCase() === la.toLowerCase() ? "" : en]; };
  const cen = new Map(); leafEls.forEach(l => new Set(l.path).forEach(k => { const c = cen.get(k) || [0, 0, 0]; c[0] += l.bx; c[1] += l.by; c[2]++; cen.set(k, c); }));
  nodeByKey.forEach((d, k) => { if (d === root || String(d.key) !== k) return;
    const c = cen.get(k); if (!c) return; let p = lp.get(d), dir = p ? p.dir : null; const mid = {x: c[0] / c[2], y: c[1] / c[2]};
    p = p ? {x: p.x + (mid.x - p.x) * .4, y: p.y + (mid.y - p.y) * .4} : mid;   // a little way out along its branch, toward its leaves
    const [X, Y] = T(p.x, p.y); labelInfo.push({d, key: k, x: X, y: Y, side: !dir ? "middle" : dir[0] > .3 ? "start" : dir[0] < -.3 ? "end" : "middle"}); });
  const sw = (5 / scale).toFixed(2);
  host.innerHTML = `<div class="tv-crumbs" aria-label="Where you are in the tree"></div><svg class="tv-svg${N > 3000 ? " big" : ""}" viewBox="0 0 ${W} ${H}" style="aspect-ratio:${W}/${H}" role="img" aria-label="Tree of life">
    <defs><clipPath id="tv-leaf"><path d="${leafPath}"/></clipPath></defs>
    <g transform="${tr}">
      <g class="tv-out" style="stroke-width:${sw}">${out.map((o, i) => `<path data-s="${i}" d="${o.d}"${o.thin ? ` style="stroke-width:${(1.2 / scale).toFixed(2)}"` : ""}/>`).join("")}</g>
      <g class="tv-fill">${out.map((o, i) => `<path data-s="${i}" class="${o.cls}"${o.key != null ? ` data-node="${esc(String(o.key))}"` : ""}${o.thin ? ` style="fill:transparent"` : ""} d="${o.d}"/>`).join("")}</g>
      ${soil ? `<path d="${soil}" style="fill:var(--surface);stroke:none"/>` : ""}
      <g class="tv-barkline" style="stroke-width:${(2 / scale).toFixed(2)}">${Object.keys(barkOf).map(i => `<path data-s="${i}" d="${barkOf[i]}"/>`).join("")}<path class="tv-trunkbark" d="${bark.join("")}"/><path d="${ground.join("")}"/></g>
      <g class="tv-leaves" style="--lw:${Math.min(1.5 / scale, LEAF * .08).toFixed(2)}">${leaves}</g>
    </g>
    <g class="tv-labels">${labelInfo.map(l => { const [la, en] = names(l.d);   // the formal Latin name, with a short English description under it
      return `<text class="tv-label" data-node="${esc(l.key)}" data-x="${f1(l.x)}" data-y="${f1(l.y - 6)}" data-len="${Math.max(la.length, en.length * .62).toFixed(1)}" x="${f1(l.x)}" y="${f1(l.y - 6)}" text-anchor="${l.side}"><tspan${l.d.rank === "genus" ? ` font-style="italic"` : ""}>${esc(la)}</tspan>${en ? `<tspan class="tv-sub" x="${f1(l.x)}" dy="1.1em" font-size="0.66em" font-weight="600" fill-opacity=".8">${esc(en)}</tspan>` : ""}</text>`; }).join("")}</g>
    <style>.tv-svg .tv-hv:not(.tv-dim){opacity:.14}</style></svg>`;
  if (trunkAt) {   // where the whole tree starts (e.g. Eukaryota, the domain): a small, messy field-journal note underground, just under the trunk
    if (!document.querySelector("link[data-hand]")) document.head.insertAdjacentHTML("beforeend",
      `<link rel="stylesheet" data-hand href="https://fonts.googleapis.com/css2?family=Caveat:wght@500;600&display=swap">`);
    const [la, en] = names(root), fs = 14 / scale, foot = trunkAt(0), tx = foot.x + 14 / scale, ty = base + 1.5 + 17 / scale;
    host.querySelector("svg > g").insertAdjacentHTML("beforeend", `<g class="tv-domain" style="pointer-events:none" transform="rotate(-3 ${f1(tx)} ${f1(ty)})">
      <title>The whole tree starts here: ${esc(la)}${en ? " (" + esc(en.toLowerCase()) + ")" : ""}</title>
      <text x="${f1(tx)}" y="${f1(ty)}" text-anchor="middle" font-size="${f1(fs)}" fill="var(--tree-ink)" fill-opacity=".85" style="font-family:Caveat,'Segoe Print','Bradley Hand',cursive;font-weight:600">${esc(la)}</text>
      ${en ? `<text x="${f1(tx + fs * .3)}" y="${f1(ty + fs * .85)}" text-anchor="middle" font-size="${f1(fs * .7)}" fill="var(--tree-ink)" fill-opacity=".65" style="font-family:Caveat,'Segoe Print','Bradley Hand',cursive;font-weight:500">${esc(en.toLowerCase())}</text>` : ""}</g>`); }
  const svg = host.querySelector("svg"), crumbs = host.querySelector(".tv-crumbs");
  [...svg.querySelectorAll(".tv-leaf animateTransform")].forEach((a, i) => setTimeout(() => {   // new leaves grow in one after another
    try { a.beginElement(); } catch(e) { a.parentNode.removeAttribute("transform"); } }, 600 + Math.min(i, 40) * 140));
  const outEls = [...svg.querySelectorAll(".tv-out path")], fillEls = [...svg.querySelectorAll(".tv-fill path")], leafDom = [...svg.querySelectorAll(".tv-leaf")];
  const barkEls = new Map([...svg.querySelectorAll(".tv-barkline path[data-s]")].map(e => [+e.dataset.s, e])), labelEls = [...svg.querySelectorAll(".tv-label")];
  const strokeIdx = new Map(strokes.map((st, i) => [st, i]));
  // 4) zoom & pan by animating the viewBox
  let vb = [0, 0, W, H], anim = 0;
  const setVB = b => { vb = b; svg.setAttribute("viewBox", b.map(v => v.toFixed(1)).join(" "));
    const z = W / b[2]; svg.style.setProperty("--zs", (1 / Math.max(1, z * .85)).toFixed(3)); svg.dataset.z = z > 2.4 ? 3 : z > 1.35 ? 2 : 1; };
  const fit = b => { const ar = W / H; let [x0, y0, x1, y1] = b; const pad = Math.max(40, (x1 - x0) * .12);
    x0 -= pad; y0 -= pad; x1 += pad; y1 += pad; let w = x1 - x0, h = y1 - y0;
    if (w / h < ar) { const nw = h * ar; x0 -= (nw - w)/2; w = nw; } else { const nh = w / ar; y0 -= (nh - h)/2; h = nh; }
    w = Math.max(w, W / 8); h = w / ar; return [x0, y0, w, h]; };
  const animateTo = t => { cancelAnimationFrame(anim); const from = vb.slice(), t0 = performance.now();
    const step = now => { const k = Math.min(1, (now - t0) / 450), e = k < .5 ? 2*k*k : 1 - Math.pow(-2*k + 2, 2)/2;
      setVB(from.map((v, i) => v + (t[i] - v) * e)); if (k < 1) anim = requestAnimationFrame(step); };
    anim = requestAnimationFrame(step); };
  const zoomBy = (f, px, py) => { const [x, y, w, h] = vb, nw = Math.min(W * 1.2, Math.max(W / 10, w / f)), nh = nw * H / W;
    const ux = px == null ? .5 : px, uy = py == null ? .5 : py; animateTo([x + (w - nw) * ux, y + (h - nh) * uy, nw, nh]); };
  // focus: one group at a time. The rest of the tree fades back, and the group's own subgroups get their labels
  let focus = rootKey;
  // a group's own wood and leaves, plus the branches that lead down to it from the trunk
  const groupSets = (k, own) => { const onS = new Set(), onL = new Set();
    const up = ch => { if (own) return; for (let c = ch; c && c.stroke; c = c.parent) { const i = strokeIdx.get(c.stroke); if (onS.has(i) && c !== ch) break; onS.add(i); } };
    strokes.forEach((st, i) => { if (st.path.includes(k)) { onS.add(i); if (st.chain) up(st.chain); } });
    leafEls.forEach((l, i) => { if (l.path.includes(k)) { onL.add(i); if (l.chain) up(l.chain); } });
    return {onS, onL}; };
  // pointing at a label: everything but that group's own branches and leaves fades back (trunk too; the ground stays), until the pointer leaves
  let hvOff = [];
  const hoverOff = () => { hvOff.forEach(el => el.classList.remove("tv-hv")); hvOff = []; };
  const hoverOn = k => { hoverOff(); const {onS, onL} = groupSets(k, true);
    strokes.forEach((st, i) => { if (!onS.has(i)) { hvOff.push(outEls[i], fillEls[i]); const b = barkEls.get(i); if (b) hvOff.push(b); } });   // trunk and roots too
    const tb = svg.querySelector(".tv-trunkbark"), dm = svg.querySelector(".tv-domain"); if (tb) hvOff.push(tb); if (dm) hvOff.push(dm);
    leafDom.forEach((el, i) => { if (!onL.has(i)) hvOff.push(el); });
    hvOff.forEach(el => el.classList.add("tv-hv")); };
  labelEls.forEach(el => { el.addEventListener("pointerenter", e => { if (e.pointerType !== "touch") hoverOn(el.dataset.node); }); el.addEventListener("pointerleave", hoverOff); });
  const focusOn = key => {
    const d = nodeByKey.get(String(key)); if (!d) return false;
    const k = String(d.key); focus = k; hoverOff();
    const all = d === root, {onS, onL} = all ? {onS: new Set(), onL: new Set()} : groupSets(k);
    strokes.forEach((st, i) => { const dim = !all && st.cls === "br-path" && !onS.has(i); outEls[i].classList.toggle("tv-dim", dim); fillEls[i].classList.toggle("tv-dim", dim); const b = barkEls.get(i); if (b) b.classList.toggle("tv-dim", dim); });
    leafDom.forEach((el, i) => el.classList.toggle("tv-dim", !all && !onL.has(i)));
    const target = all ? [0, 0, W, H] : fit(boxes.get(k) || [0, 0, W, H]);
    // labels for the next level down; ones that would overlap a bigger group's label are left out (zoom in to see them)
    const show = new Set(namedKids(d).map(x => String(x.key))), zs = 1 / Math.max(1, (W / target[2]) * .85), fs = 21 * zs, placed = [];
    labelEls.filter(el => show.has(el.dataset.node)).map(el => ({el, n: nodeByKey.get(el.dataset.node).count || 0})).sort((a, b) => b.n - a.n).forEach(({el}) => {
      const x = +el.dataset.x, y = +el.dataset.y, w = +el.dataset.len * fs * .56, an = el.getAttribute("text-anchor"), two = !!el.querySelector(".tv-sub");
      const x0 = an === "start" ? x : an === "end" ? x - w : x - w / 2, box = [x0 - 3 * zs, y - fs, x0 + w + 3 * zs, y + (two ? fs * .85 : 4 * zs)];
      const hit = bx => placed.some(q => q[0] < bx[2] && bx[0] < q[2] && q[1] < bx[3] && bx[1] < q[3]);
      let ok = false; for (const dy of [0, 1.9, -1.9, 3.8, -3.8]) { const bx = [box[0], box[1] + dy * fs, box[2], box[3] + dy * fs];   // nudge it up or down to make room
        if (!hit(bx)) { ok = true; placed.push(bx); el.setAttribute("y", f1(+el.dataset.y + dy * fs)); break; } }
      el.classList.toggle("on", ok); });
    labelEls.forEach(el => { if (!show.has(el.dataset.node)) el.classList.remove("on"); });
    // where you are: Whole tree > Animals & fungi > Animals
    const trail = []; for (let x = d; x; x = parentN.get(x)) trail.unshift(x); if (trail[0] !== root) trail.unshift(root);
    const cn = x => names(x)[0] || "Whole tree", ct = x => ` title="${esc(x === root ? "The whole tree" + (names(x)[1] ? ": " + names(x)[1] : "") : names(x)[1])}"`;
    // each step names its level of the tree of life (Domain, Kingdom, Phylum, ...), and the end says which level the labels now show
    const rk = x => { const r = rankOf(x); return r ? `<small class="tv-rank">${esc(r)}</small>` : ""; };
    const kidRanks = [...new Set([...show].map(k => rankOf(nodeByKey.get(k))))], nextLvl = !show.size ? "" : kidRanks.every(Boolean) && kidRanks.length <= 2 ? kidRanks.map(r => RANKS_PL[r] || r + "s").join(" & ") : "Groups";
    crumbs.innerHTML = trail.map((x, i) => i === trail.length - 1 ? `<span class="tv-step"${ct(x)}>${rk(x)}<b>${esc(cn(x))}</b></span>`
      : `<button type="button" class="tv-crumb tv-step" data-k="${esc(String(x.key))}"${ct(x)}>${rk(x)}<span>${esc(cn(x))}</span></button>`).join(`<span class="tv-sep" aria-hidden="true">›</span>`)
      + (nextLvl ? `<span class="tv-next">Showing <b>${esc(nextLvl.toLowerCase())}</b></span>` : "");
    animateTo(target); return true;
  };
  crumbs.addEventListener("click", e => { const b = e.target.closest("[data-k]"); if (b) focusOn(b.dataset.k); });
  const zoomTo = id => { if (!focusOn(id)) { const b = boxes.get(String(id)); if (b) animateTo(fit(b)); } };
  setVB(vb); focusOn(rootKey);
  // pointer: drag to pan, pinch / wheel to zoom, tap a label or branch to focus on that group, tap a leaf to open it
  const pts = new Map(); let moved = 0, pinch0 = null, downEl = null;
  const toUnits = (dx, dy) => [dx * vb[2] / svg.clientWidth, dy * vb[3] / svg.clientHeight];
  svg.addEventListener("pointerdown", e => { pts.set(e.pointerId, [e.clientX, e.clientY]); moved = 0; downEl = e.target; svg.setPointerCapture(e.pointerId);
    if (pts.size === 2) { const [a, b] = [...pts.values()]; pinch0 = {d: Math.hypot(a[0]-b[0], a[1]-b[1]), vb: vb.slice()}; } });
  svg.addEventListener("pointermove", e => { const p = pts.get(e.pointerId); if (!p) return;
    const dx = e.clientX - p[0], dy = e.clientY - p[1]; pts.set(e.pointerId, [e.clientX, e.clientY]);
    if (pts.size === 1) { moved += Math.abs(dx) + Math.abs(dy); if (moved > 6) { const [ux, uy] = toUnits(dx, dy); cancelAnimationFrame(anim); setVB([vb[0] - ux, vb[1] - uy, vb[2], vb[3]]); } }
    else if (pts.size === 2 && pinch0) { moved = 99; const [a, b] = [...pts.values()], d = Math.hypot(a[0]-b[0], a[1]-b[1]), f = d / pinch0.d;
      const [x, y, w, h] = pinch0.vb, nw = Math.min(W * 1.2, Math.max(W / 10, w / f)), nh = nw * H / W; setVB([x + (w - nw)/2, y + (h - nh)/2, nw, nh]); } });
  const up = e => { pts.delete(e.pointerId); if (pts.size < 2) pinch0 = null; };
  svg.addEventListener("pointerup", up); svg.addEventListener("pointercancel", up);
  svg.addEventListener("wheel", e => { e.preventDefault(); const r = svg.getBoundingClientRect();
    zoomBy(e.deltaY < 0 ? 1.35 : 1/1.35, (e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height); }, {passive:false});
  svg.addEventListener("click", e => { if (moved > 6) return;
    const t = downEl && downEl.closest ? downEl : e.target;   // pointer capture retargets the click to the svg
    const leaf = t.closest(".tv-leaf"); if (leaf) { if (!leaf.classList.contains("tv-dim")) opt.onLeaf(leafEls[+leaf.dataset.i].spc, leaf.getBoundingClientRect()); return; }
    const lab = t.closest(".tv-label"); if (lab) { focusOn(lab.dataset.node); return; }
    const br = t.closest("[data-s]"); if (!br) return;
    // a branch: focus on the group one step below the current one that this branch belongs to
    const path = strokes[+br.dataset.s].path || [], from = path.indexOf(focus);
    for (const k of path.slice(from + 1)) { const d = nodeByKey.get(k); if (d && d !== nodeByKey.get(focus) && parentN.get(d) === nodeByKey.get(focus)) { focusOn(k); return; } }
    for (const k of path.slice(from + 1)) { const d = nodeByKey.get(k); if (d && d !== nodeByKey.get(focus)) { focusOn(k); return; } } });
  // one species' leaf: zoom to it and let it glow for a moment
  const showLeaf = id => { const i = leafEls.findIndex(l => l.spc.id === id); if (i < 0) return false;
    const el = leafDom[i], sr = svg.getBoundingClientRect(), lr = el.getBoundingClientRect(); if (!el || !sr.width) return false;
    const cx = vb[0] + ((lr.left + lr.right) / 2 - sr.left) / sr.width * vb[2], cy = vb[1] + ((lr.top + lr.bottom) / 2 - sr.top) / sr.height * vb[3], r = LEAF * 3;   // where the leaf is drawn, in tree units
    animateTo(fit([cx - r, cy - r, cx + r, cy + r])); el.classList.remove("tv-hi"); void el.getBoundingClientRect(); el.classList.add("tv-hi"); setTimeout(() => el.classList.remove("tv-hi"), 3200); return true; };
  return {zoomTo, reset: () => focusOn(rootKey), zoomBy: f => zoomBy(f), showLeaf};
}

// The player's own observation photos: one per species (research grade first, then most-faved).
async function playerPhotos(login, research, ids, onProgress){
  const key = "fd.myph.v1:" + login.toLowerCase() + (research ? ":rg" : ""), hit = store.get(key);
  if (hit && Date.now() - hit.t < 6*36e5) return hit.m;
  const want = new Set(ids.map(String)), m = {}; let page = 1, total = Infinity;
  while ((page-1)*200 < total && page <= 10) {
    const q = new URLSearchParams({user_login:login, photos:"true", per_page:"200", page:String(page), order_by:"votes",
      fields:"id,quality_grade,taxon.id,taxon.ancestor_ids,photos.url,photos.attribution"});
    if (research) q.set("quality_grade", "research");
    const r = await fetch("https://api.inaturalist.org/v2/observations?" + q, {headers:{Accept:"application/json"}});
    if (!r.ok) break;
    const j = await r.json(); total = j.total_results || 0;
    for (const o of j.results || []) {
      const ph = (o.photos || [])[0]; if (!ph || !ph.url) continue;
      for (const a of (o.taxon?.ancestor_ids || [o.taxon?.id])) {
        const k = String(a); if (!want.has(k)) continue;
        if (!m[k] || (o.quality_grade === "research" && m[k].q !== "research"))
          m[k] = {u: ph.url.replace("/square.", "/medium."), o: o.id, q: o.quality_grade, by: String(ph.attribution || "").replace(/^\(c\)\s*/i, "").split(",")[0]};
      }
    }
    onProgress && onProgress(Object.keys(m).length);
    page++; if ((page-1)*200 < total) await sleep(1000);
  }
  store.set(key, {t: Date.now(), m});
  return m;
}

// Tapping a leaf: it grows into a big leaf (the player's own photo inside it) with the facts of that sighting and links to iNaturalist.
// Tap the big leaf to see the whole photo.
// a species' full line of descent, Domain down to species, for the leaf card
function lineageOf(s, anc){
  anc = anc || []; const k = anc.find(a => a.rank === "kingdom"), out = [];
  if (k && ["Bacteria", "Archaea"].includes(k.name)) out.push({rank: "Domain", name: k.name, common: k.common});
  else if (k && k.name !== "Viruses") out.push({rank: "Domain", name: "Eukaryota", common: "Complex life"});
  anc.forEach(a => { if (a.rank === "kingdom" && out[0] && out[0].name === a.name) return; out.push({rank: cap(a.rank), name: a.name, common: a.common}); });
  const sci = String(s.sci || ""), sp = sci.includes(" ");
  if (sp) out.push({rank: "Genus", name: sci.split(" ")[0], italic: true});
  out.push({rank: sp ? "Species" : "Taxon", name: sci, common: s.common, italic: sp});
  return out;
}
// (openEntry: straight to a species' journal entry. Tapping a leaf now opens its leaf page, openLeaf below, which links there.)
async function openEntry(login, s, p, research){
  if (p && p.o) { location.hash = "#/post/" + p.o; return; }
  try { const q = {user_login: login, taxon_id: s.id, per_page: 1, order_by: "observed_on", order: "desc"}; if (research) q.quality_grade = "research"; else q.verifiable = "true";
    const o = (await inat("/observations", q)).results?.[0]; if (o) { location.hash = "#/post/" + o.id; return; } } catch(e) {}
  toast("Couldn't find that sighting. Opening iNaturalist instead."); window.open("https://www.inaturalist.org/observations?user_id=" + encodeURIComponent(login) + "&taxon_id=" + s.id, "_blank", "noopener");
}
function openLeaf(s, from, p, color, login, research, anc){
  document.querySelector(".leafbox")?.remove();
  const lin = lineageOf(s, anc);
  // its whole line of descent, Domain down to species, as one wrapped chain: each step's rank small above its name
  // (the English name where iNaturalist has one, else the Latin; the Latin is in the tooltip)
  const path = lin.map(x => ({rank: x.rank, latin: x.name, it: !!x.italic, name: x.rank !== "Species" && x.rank !== "Genus" && x.common && x.common.toLowerCase() !== x.name.toLowerCase() ? cap(x.common) : x.name}));
  const LP = "M0 0 C50 -20 45 -80 0 -100 C-45 -80 -50 -20 0 0Z", name = cap(s.common || s.sci);
  const big = p ? p.u.replace("/medium.", "/large.") : null;
  const box = document.createElement("div"); box.className = "leafbox"; box.setAttribute("role", "dialog"); box.setAttribute("aria-label", name);
  box.innerHTML = `<div class="lb-card">
    <button class="btn small lb-close" type="button" aria-label="Close">×</button>
    <div class="lb-top"><div class="lb-leafwrap">
      <svg class="lb-leaf" viewBox="-46 -104 92 124" role="img" aria-label="${esc(name)}"><defs><clipPath id="lb-clip"><path d="${LP}"/></clipPath></defs>
        <path d="M0 -2 Q3 8 -2 17" class="lb-stem"/><path d="${LP}" fill="${esc(color)}"/>
        ${big ? `<image href="${esc(big)}" x="-50" y="-100" width="100" height="100" preserveAspectRatio="xMidYMid slice" clip-path="url(#lb-clip)"/>` : `<path d="M0 -3 L0 -88" class="lb-vein"/>`}
        <path d="${LP}" class="lb-edge"/></svg>
    </div>
      ${path.length ? `<ol class="lb-tax" aria-label="Line of descent">${path.map(x => `<li title="${esc(x.rank + ": " + x.latin)}"><small>${esc(x.rank)}</small><b${x.it && x.name === x.latin ? ` class="it"` : ""}>${esc(x.name)}</b></li>`).join("")}</ol>` : ""}
    </div>
    <div class="lb-info">
      <div class="lb-name">${esc(name)}</div><div class="lb-sci">${esc(s.sci)}</div>
      <div class="lb-links"><a class="btn primary lb-entry" data-f="post" href="#/post/${p ? +p.o : 0}"${p ? "" : " hidden"}>Open Journal Entry ›</a></div>
      <dl class="lb-facts"><dt>Seen</dt><dd data-f="date">…</dd><dt>Where</dt><dd data-f="place">…</dd></dl>
    </div></div>`;
  document.body.appendChild(box);
  const close = () => { box.classList.remove("on"); document.removeEventListener("keydown", onKey); setTimeout(() => box.remove(), 250); };
  const onKey = e => { if (e.key === "Escape") close(); };
  document.addEventListener("keydown", onKey);
  box.addEventListener("click", e => { if (e.target === box) close(); });
  box.querySelector(".lb-close").onclick = close;
  window.addEventListener("hashchange", close, {once: true});   // e.g. Journal Entry: the card closes as the page changes
  const leafSvg = box.querySelector(".lb-leaf");
  // the little leaf grows into the big one
  requestAnimationFrame(() => { box.classList.add("on");
    if (from && from.width) { const to = leafSvg.getBoundingClientRect(), k = Math.max(.05, from.height / (to.height || 1));
      leafSvg.style.transition = "none"; leafSvg.style.transform = `translate(${from.left + from.width / 2 - (to.left + to.width / 2)}px, ${from.top + from.height / 2 - (to.top + to.height / 2)}px) scale(${k})`;
      leafSvg.getBoundingClientRect(); leafSvg.style.transition = ""; leafSvg.style.transform = ""; } });
  // the facts of the sighting (the one whose photo is shown, else the latest) and the first time it was seen
  const set = (f, v) => { const el = box.querySelector(`[data-f="${f}"]`); if (el) el.innerHTML = v; };
  const when = o => o && o.observed_on ? esc(fmtDate(o.observed_on)) : "Unknown";
  const grade = q => q === "research" ? `<span class="lb-rg">✓ Research grade</span>` : q === "needs_id" ? "Needs ID" : q === "casual" ? "Casual" : "Unknown";
  const base = {user_login: login, taxon_id: s.id, per_page: 1, order_by: "observed_on"};
  if (research) base.quality_grade = "research"; else base.verifiable = "true";
  (async () => {
    try {
      const o = p ? (await inat("/observations/" + p.o, {})).results?.[0] : (await inat("/observations", {...base, order: "desc"})).results?.[0];
      set("date", when(o) + (o && o.quality_grade === "research" ? ` <span class="lb-rg" title="Research grade">✓</span>` : ""));
      set("place", o ? (o.place_guess ? (mapLink(o) ? `<a class="e-where" href="${mapLink(o)}" title="See it on your map">${esc(townState(where(o.place_guess)) || o.place_guess)}</a>` : esc(townState(where(o.place_guess)) || o.place_guess)) : o.obscured || o.geoprivacy ? "Location hidden" : "Not given") : "Unknown");   // (Where opens your map, zoomed to this sighting)
      if (o) { const pj = box.querySelector('[data-f="post"]'); pj.href = "#/post/" + o.id; pj.hidden = false; }
    } catch(e) { ["date", "place"].forEach(k => { const el = box.querySelector(`[data-f="${k}"]`); if (el && el.textContent === "…") el.textContent = "Couldn't load"; }); }
  })();
}

// Grow Your Tree (your own tree page): common species near your latest sighting that you haven't found yet, and where each one would
// grow on your tree (a new leaf, or new branches). A nudge to go find something new, kept off the tree itself.
async function growCard(u, species, details){
  const box = $("#t-grow"); if (!box) return;
  try {
    const last = ((await inat("/observations", {user_id: u.id, per_page: 5, order_by: "observed_on", order: "desc", verifiable: "true"})).results || []).find(o => o.location);
    if (!last) return; const [lat, lng] = String(last.location).split(",").map(Number); if (!isFinite(lat) || !isFinite(lng)) return;
    const d = await inat("/observations/species_counts", {unobserved_by_user_id: u.id, lat, lng, radius: 15, verifiable: "true", per_page: 30});
    const cands = (d.results || []).filter(r => r.taxon && r.taxon.rank === "species"); if (!cands.length) return;
    const genus = n => String(n || "").split(" ")[0], have = new Set();
    species.forEach(s => { ((details[s.id] || {}).anc || []).forEach(a => have.add(a.id)); have.add("g:" + genus(s.sci)); });
    const cd = await taxonDetails(cands.map(r => r.taxon.id));
    const opts = cands.map(r => { const t = r.taxon, anc = (cd[t.id] || {}).anc || [], g = genus(t.name);
      const miss = anc.filter(a => !have.has(a.id)).map(a => ({rank: a.rank, name: cap(a.common || a.name)}));
      if (!have.has("g:" + g)) miss.push({rank: "genus", name: g});
      const on = anc.slice().reverse().find(a => have.has(a.id));
      return {t, n: r.count, miss, on: on ? cap(on.common || on.name) : ""}; });
    const pick = opts.slice(0, 5); opts.filter(x => x.miss.length > 1 && !pick.includes(x)).sort((a, b) => b.miss.length - a.miss.length || b.n - a.n).slice(0, 3).forEach(x => pick.push(x));
    if (!document.body.contains(box)) return;
    box.innerHTML = `<div class="grow-h"><h2>Grow Your Tree</h2><p class="muted">Seen near your latest sighting, but not by you yet. Each one would grow a new leaf; some would grow a whole new branch.</p></div>
      <div class="grow-list">${pick.map(x => { const nm = cap(x.t.preferred_common_name || x.t.name), ph = x.t.default_photo && (x.t.default_photo.medium_url || x.t.default_photo.square_url), top = x.miss.find(m => m.rank !== "genus") || null;
        const lbl = top ? `New ${top.rank}: ${esc(top.name)}` : x.miss.length ? `New genus on ${esc(x.on || "your tree")}` : `+1 leaf on ${esc(x.on || "your tree")}`;
        return `<a class="grow-i" href="https://www.inaturalist.org/taxa/${x.t.id}" target="_blank" rel="noopener" title="About ${esc(nm)} on iNaturalist">${ph ? `<img alt="" loading="lazy" src="${esc(ph)}">` : `<span class="ph"></span>`}
          <span class="grow-t"><b>${esc(nm)}</b><i>${esc(x.t.name)}</i><small class="gl${top ? " big" : ""}">${lbl}</small><small>${x.n.toLocaleString()} sighting${x.n === 1 ? "" : "s"} nearby</small></span></a>`; }).join("")}</div>`;
    box.hidden = false;
  } catch(e) {}
}

async function viewTree(login, params){
  if (!login) {
    if (!session) return viewExplain("tree");
    view.innerHTML = `<div class="card"><h2>Your Tree of Life</h2><p class="muted" style="margin:0">Link your iNaturalist username to grow your tree.</p><div><a class="btn primary" href="#/me?next=tree">Link iNaturalist</a></div></div>`;
    return;
  }
  const research = params.get("rg") === "1";
  const mine = profile?.inat_login && profile.inat_login.toLowerCase() === login.toLowerCase();
  view.innerHTML = `<section class="lhead">${mine ? "" : `<div class="eyebrow">Tree of life</div><h1>@${esc(login)}'s Tree</h1>`}
    </section><section class="card t-load" aria-live="polite">${leafIcon}<p id="t-status">Opening the tree…</p><div class="t-bar"><i id="t-bar"></i></div></section>`;
  const prog = (text, f) => { const st = $("#t-status"), b = $("#t-bar"); if (st) st.textContent = text; if (b) b.style.width = Math.round(Math.min(1, f) * 100) + "%"; };   // the loading card: what's happening, and how far along
  let data, here = location.hash;
  const lk = "life:" + login.toLowerCase() + (research ? ":rg" : ""), canKeep = !!(await txDB()), cached = canKeep ? (await txGet([lk]))[lk] : null;
  try {
    if (cached && cached.user && Array.isArray(cached.species)) { data = {user: cached.user, species: cached.species}; var photos = cached.photos || {}; prog("Drawing the tree…", .6); }
    else {
    data = await lifeList(login, research, (n, total) => { prog(`Reading your sightings… ${n.toLocaleString()} of ${total.toLocaleString()} species`, .05 + .35 * n / Math.max(1, total)); });
    if (!data) { view.innerHTML = `<div class="card"><h2>No iNaturalist User Named @${esc(login)}</h2><p class="muted" style="margin:0">Check the username on their iNaturalist profile.</p></div>`; return; }
    var photos = {};
    try { photos = await playerPhotos(login, research, data.species.map(s => s.id), n => { prog(`Gathering your photos… ${n.toLocaleString()} species`, .82 + .13 * Math.min(1, n / Math.max(1, data.species.length))); }); } catch(e) {}
    if (canKeep) { const sig = await lifeSig(data.user.id, research).catch(() => ""); await txPut({[lk]: {t: Date.now(), sig, user: data.user, species: data.species, photos}}); }
    }
    var details = await taxonDetails(data.species.map(s => s.id), (n, total) => { prog(`Placing species on the tree… ${n.toLocaleString()} of ${total.toLocaleString()}`, .4 + .4 * n / Math.max(1, total)); });
  } catch(e) {
    view.innerHTML = `<div class="card"><h2>Couldn't Reach iNaturalist</h2><p class="err">${esc(errMsg(e))}</p><div><button class="btn" type="button" onclick="location.reload()">Try Again</button></div></div>`; return;
  }
  prog("Drawing the tree…", .98); await sleep(30);   // let the card paint before the (synchronous) drawing starts
  const u = data.user, tree = buildTree(data.species, details);
  const nodes = new Map(), counts = {kingdom:0, phylum:0, class:0, order:0, family:0}, classes = [];
  (function walk(n, depth, path){ for (const k of n.kids.values()) { nodes.set(String(k.id), {node:k, depth, path:[...path, k.id]}); counts[k.rank]++; if (k.rank === "class") classes.push(k); walk(k, depth+1, [...path, k.id]); } })(tree, 0, []);
  classes.sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  await loadArtRows([...data.species.map(s => s.id), ...nodes.keys()]);
  const artMode = "photo", viewMode = "tree";   // always open on the tree (List is one tap away)
  // the list: a plain alphabetical register of every species (tap a name for its card)
  const groupOf = s => { const anc = details[s.id]?.anc || [];
    const a = anc.find(x => x.rank === "class") || anc.find(x => x.rank === "phylum") || anc.find(x => x.rank === "kingdom"); return a ? up1(a.common || a.name) : ""; };
  const up1 = t => String(t || "").replace(/^./, c => c.toUpperCase());   // keep iNaturalist's own casing ("Frogs and toads", not "Frogs And Toads")
  const nameOf = s => s.common ? up1(s.common) : String(s.sci || "");
  const reg = data.species.slice().sort((a, b) => nameOf(a).localeCompare(nameOf(b), undefined, {sensitivity: "base"}) || String(a.sci).localeCompare(String(b.sci)));
  const letterOf = s => { const c = nameOf(s).normalize("NFD")[0] || "#"; return /[a-z]/i.test(c) ? c.toUpperCase() : "#"; };
  const registerHTML = () => { let html = `<input class="reg-q" id="reg-q" type="search" placeholder="Search ${reg.length.toLocaleString()} species" aria-label="Search species" autocomplete="off">`, last = null;
    reg.forEach((s, i) => { const L = letterOf(s); if (L !== last) { if (last !== null) html += `</ul></div>`; html += `<div class="reg-sec"><h3 class="reg-l">${L}</h3><ul class="reg-list">`; last = L; }
      const g = groupOf(s), q = [nameOf(s), s.sci, g].join(" ").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
      html += `<li data-q="${esc(q)}"><button type="button" class="reg-row" data-i="${i}"><span class="reg-n">${s.common ? esc(nameOf(s)) : `<i>${esc(nameOf(s))}</i>`}</span>${s.common && s.common.toLowerCase() !== String(s.sci).toLowerCase() ? `<i>${esc(s.sci)}</i>` : ""}<span class="reg-g" title="${esc(g)}">${esc(g)}</span></button></li>`; });
    return html + (last !== null ? `</ul></div>` : "") + `<p class="muted reg-none" hidden>No species match.</p>`; };
  const shareUrl = location.origin + "/t/" + encodeURIComponent(u.login);   // /t/LOGIN: a link with a picture of the tree in its preview
  // the tree sits on a page the size of a journal page, with its owner's photo and name at the top left
  const whoNm = mine ? (profile.display_name || profile.inat_login) : (u.name || "@" + u.login), whoAv = mine ? (profile.avatar_url || u.icon_url) : u.icon_url;
  const treeBox = tree.count ? `<section class="card treeviz tvp" id="tv-card"${viewMode === "tree" ? "" : " hidden"}>
      <div class="tv-tools"><span class="tv-who" id="tv-who">${avatarHTML(whoAv || null, mine ? whoNm : u.login, "avatar")}<b class="tv-nm" id="tv-nm">${esc(whoNm)}</b></span>
        <span class="row-wrap"><button class="btn small" type="button" id="tv-out" aria-label="Zoom out">−</button><button class="btn small" type="button" id="tv-in" aria-label="Zoom in">+</button><button class="btn small" type="button" id="tv-all" aria-label="Whole tree" title="Whole tree">⤢</button></span></div>
      <div id="tv"></div><div id="tv-pop"></div>
      <button class="tv-rg" type="button" id="t-rg" aria-pressed="${research}" title="${research ? "Showing research-grade sightings only. Tap to show all." : "Show only research-grade sightings"}">✓ Research Grade</button></section>` : "";
  // (the List page is gone: the journal's Index finds any sighting by name)
  const regBox = tree.count ? "" : `<section class="card register" id="tree"><div class="empty">No ${research ? "research-grade " : "verifiable "}sightings yet. Time to get outside.</div></section>`;
  const credit = `<p class="muted" style="font-size:12px;text-align:center">Sightings and photos from <a href="https://www.inaturalist.org/people/${esc(u.login)}" target="_blank" rel="noopener">iNaturalist</a> (their own sightings).</p>`;
  // Tree | Map: on your Tree tab, and at the top of someone else's tree page (their map shows just their sightings)
  const tabs = tree.count || mine ? `<div class="tabs" id="t-mode" role="tablist" aria-label="Tree or map"><button class="tab" type="button" data-m="tree" aria-pressed="true">Tree</button><button class="tab" type="button" data-m="map" aria-pressed="false">Map</button></div>` : "";
  const mapBox = `<section class="pm t-mapbox" id="t-map" hidden><div class="pm-map" id="tm-map" aria-label="Map of ${mine ? "your" : "their"} sightings"></div></section>`;
  view.innerHTML = mine ? `
    <section class="lhead">
      <div class="row-wrap" style="justify-content:space-between">${tabs}<button class="btn small" id="t-share" type="button">Share Tree</button></div>
    </section>${treeBox}${regBox}<section class="card grow" id="t-grow" hidden></section>${mapBox}${credit}`
    // someone else's profile: a narrow card (photo on top, then name, bio, counts, Follow) with their tree beside it.
    // The tree there is a preview; tap it (if their profile is public, or you follow them) to open it big, with the
    // research-grade switch, zoom and their List.
    : `${backLink("#/review", "Back", true)}<section class="card prof">
      <aside class="prof-side">
        <div class="ps-photo" id="t-av">${avatarHTML(u.icon_url, u.login, "avatar ps-av")}</div>
        <h2 class="ps-name" id="t-name">@${esc(u.login)}</h2><div class="ps-at">@${esc(u.login)} on iNaturalist</div>
        <p class="ps-bio" id="t-bio" hidden></p>
        <p class="t-counts ps-counts" id="t-counts"></p>
        <div class="ps-btns"><span id="t-friend"></span><span id="t-dm"></span><button class="btn small" id="t-share" type="button">Share Tree</button><button class="linkish" type="button" id="t-mod" hidden>Report or Block</button></div>
        <p class="ps-meta">${data.species.length.toLocaleString()} species on their tree</p>
      </aside>
      <div class="prof-tree${tree.count ? "" : " none"}" id="pt">
        <div class="pt-in" role="dialog" aria-label="@${esc(u.login)}'s tree">
          <div class="pt-head">${tabs}<button class="btn small pt-close" type="button" aria-label="Close">×</button></div>
          ${treeBox}${tree.count ? mapBox : ""}${regBox}${credit}
          ${tree.count ? `<button class="pt-cover" type="button" disabled><span>Loading…</span></button>` : ""}
        </div>
      </div>
    </section>
    <section class="lhead me-j"><h2>Journal</h2></section><section class="jbook" id="t-journal"><div class="empty">Loading…</div></section>`;
  const treeEl = $("#tree");
  if ($("#t-rg")) $("#t-rg").onclick = () => { const q = [research ? "" : "rg=1", mine ? "" : "open=1"].filter(Boolean).join("&"); location.hash = "#/tree/" + encodeURIComponent(u.login) + (q ? "?" + q : ""); };
  $("#t-share").onclick = () => copy(shareUrl, "Tree link copied", mine ? "My tree of life on kwero" : `@${u.login}'s tree of life on kwero`);
  // Tree | Map (?view=map opens on the map)
  let setMode = null;
  if ($("#t-mode")) { let lm = null, growWas = null;
    setMode = m => { $("#t-mode").querySelectorAll("[data-m]").forEach(b => b.setAttribute("aria-pressed", b.dataset.m === m));
      const tv = $("#tv-card"), reg = $("#tree"), gr = $("#t-grow"), mp = $("#t-map"); if (growWas === null && gr) growWas = gr.hidden;
      [tv, reg].forEach(x => { if (x) x.hidden = m === "map"; }); if (gr) gr.hidden = m === "map" ? true : growWas; mp.hidden = m !== "map";
      const sh = $("#t-share"); if (sh && mine) sh.hidden = m === "map";
      const q = [mine ? "" : "open=1", m === "map" ? "view=map" : "", research ? "rg=1" : ""].filter(Boolean).join("&");
      history.replaceState(null, "", (mine ? "#/tree" : "#/tree/" + encodeURIComponent(u.login)) + (q ? "?" + q : ""));
      if (m !== "map") setTimeout(fitPage, 0);
      if (m === "map") { if (!lm && LF) lm = mountSightingsMap($("#tm-map"), {who: u.login, obs: +params.get("obs") || 0, rg: research, height: mine ? null : pageH, onLeaf: (id, l) => { if (l !== u.login.toLowerCase()) { location.hash = "#/tree/" + encodeURIComponent(l) + "?leaf=" + id; return; }
          const s = data.species.find(x => x.id === id); if (!s) return toast("That species isn't on " + (mine ? "your" : "this") + " tree" + (research ? " (research grade only)" : "")); openLeaf(s, null, photos[s.id], leafColor(s), u.login, research, details[s.id]?.anc); }});
        else if (lm) lm.fit(); } };
    $("#t-mode").onclick = e => { const b = e.target.closest("[data-m]"); if (b) setMode(b.dataset.m); };
    if (mine && params.get("view") === "map") setTimeout(() => setMode("map"), 0); }
  if (!mine) {   // the preview opens big only if their profile is public or you follow them
    const pt = $("#pt"), cover = pt.querySelector(".pt-cover");
    // their journal: closed on its cover (their three photos) until tapped; a private profile's opens only for people who follow them
    let book = null;
    const showTheirs = (p, ok) => { const j = $("#t-journal"); if (!j) return;
      const locked = ok ? "" : `Private journal. ${session ? "Follow" : "Sign in and follow"} @${u.login} to open it.`;
      if (book) { book.set({locked, cover: p && p.cover, avatar: p && p.avatar_url}); return; }
      book = mountBook(j, {login: u.login, cover: p && p.cover, avatar: p && p.avatar_url, title: (p && p.display_name) || "@" + u.login, sub: p && p.display_name && p.display_name.toLowerCase() !== u.login.toLowerCase() ? "@" + u.login : "", locked,
        names: new Map([[u.login.toLowerCase(), {login: u.login, name: (p && p.display_name) || u.login, avatar: (p && p.avatar_url) || u.icon_url}]])}); };
    const close = () => { if (setMode && $("#t-map") && !$("#t-map").hidden) setMode("tree"); pt.classList.remove("open"); document.body.classList.remove("pt-lock"); unfitPage(); const t = pt.querySelector('[data-view="tree"]'); if (t && t.getAttribute("aria-pressed") !== "true") t.click(); viz && viz.reset(); };
    const open = () => { pt.classList.add("open"); document.body.classList.add("pt-lock"); pt.querySelector(".pt-close").focus({preventScroll: true}); fitPage(); };
    pt.querySelector(".pt-close").onclick = close;
    pt.addEventListener("click", e => { if (e.target === pt) close(); });
    document.addEventListener("keydown", function esc(e){ if (!document.body.contains(pt)) return document.removeEventListener("keydown", esc); if (e.key === "Escape" && pt.classList.contains("open") && !document.querySelector(".leafbox")) close(); });
    if (cover) cover.onclick = open;
    friendButton(u, st => { if (st.p?.inat_verified && !document.querySelector(".ps-at .verified")) $(".ps-at")?.insertAdjacentHTML("beforeend", verifiedMark); { const mb = $("#t-mod"); if (mb && session && st.p && st.p.id !== session.user.id) { mb.hidden = false; mb.onclick = () => moderate({id: st.p.id, name: st.p.display_name || u.login, kind: "profile", ref: u.login}); } }
      showTheirs(st.p, !st.private || st.following); const dmb = $("#t-dm"); if (dmb) dmb.innerHTML = session && st.p && st.p.id !== session.user.id ? `<a class="btn small" href="#/dm/${encodeURIComponent(u.login)}">Message</a>` : ""; if (!cover) return; const ok = !st.private || st.following;
      cover.disabled = !ok; cover.classList.toggle("locked", !ok); pt.classList.toggle("locked", !ok);
      cover.innerHTML = ok ? `<span>Tap to explore the tree</span>` : `<span>Private profile</span><small>${session ? "Follow" : "Sign in and follow"} @${esc(u.login)} to explore their tree</small>`;
      if (ok && (params.get("open") === "1" || params.get("leaf")) && !pt.dataset.opened) { pt.dataset.opened = 1; open(); if (setMode && params.get("view") === "map") setTimeout(() => setMode("map"), 0); }
      if (ok) showLeaf();
      if (!ok && pt.classList.contains("open")) close(); });
  }
  // illustrated tree
  const leafColor = s => { const r = artDB.get(String(s.id));
    if (r && r.mode === "feat" && Array.isArray(r.palette)) { const c = r.palette[Number(String(r.grid || "0")[66] || 0)] || r.palette[0]; return `rgb(${c.join(",")})`; }
    if (r && r.mode === "flat" && r.col) return r.col.mid; return s.plant ? "#6f9a4a" : "#8a7458"; };
  // leaves for species found since this browser last showed this tree grow in (the first visit just remembers them)
  const seenKey = "fd.seen.v1:" + u.login.toLowerCase() + (research ? ":rg" : ""), seenPrev = store.get(seenKey), seen = Array.isArray(seenPrev) ? new Set(seenPrev) : null;
  const newOnes = seen ? data.species.filter(s => !seen.has(s.id)) : [];
  const viz = $("#tv") ? treeViz($("#tv"), tree, {
    isNew: s => !!seen && !seen.has(s.id),
    photoOf: s => artMode === "photo" && photos[s.id] ? photos[s.id].u.replace("/medium.", "/small.") : null,
    colorOf: leafColor,
    onLeaf: (s, from) => openLeaf(s, from, photos[s.id], leafColor(s), u.login, research, details[s.id]?.anc)
  }) : null;
  store.set(seenKey, data.species.map(s => s.id));
  // the page is the journal page's size (remembered when a journal opens; else estimated), and the picture of the tree is fitted inside it
  function pageH(){ const box = $("#tv-card") && !$("#tv-card").hidden ? $("#tv-card") : $("#t-map"), W = Math.round(box ? box.getBoundingClientRect().width : 0), m = store.get("fd.jbpage.v2") || {};
    return W ? (m[W] || Math.round(0.703 * W + 302)) : 480; }
  function fitPage(){ const card = $("#tv-card"), tvEl = $("#tv"); if (!card || !tvEl || card.hidden || (!mine && !$("#pt.open"))) return;
    if (!Math.round(card.getBoundingClientRect().width)) return;
    card.style.height = pageH() + "px";
    const svg = tvEl.querySelector(".tv-svg"); if (!svg) return; const ar = String(svg.style.aspectRatio || "").split("/").map(Number), a = ar[0] && ar[1] ? ar[0] / ar[1] : 1;
    const cr = tvEl.querySelector(".tv-crumbs"), avail = tvEl.clientHeight - (cr ? cr.offsetHeight : 0) - 4;
    svg.style.width = Math.max(120, Math.min(tvEl.clientWidth, avail * a)).toFixed(1) + "px"; }
  function unfitPage(){ const card = $("#tv-card"), svg = $("#tv .tv-svg"); if (card) card.style.height = ""; if (svg) svg.style.width = ""; }
  if (mine) setTimeout(fitPage, 0);
  window.addEventListener("resize", function rf(){ if (!document.body.contains($("#tv-card") || document.createElement("i"))) return window.removeEventListener("resize", rf); fitPage(); });
  // ?leaf=ID (from a post's leaf button or a New Leaf stamp): zoom to that leaf on the tree and make it glow
  function showLeaf(){ const id = +params.get("leaf"); if (!id || showLeaf.done || !viz) return; showLeaf.done = 1;
    setTimeout(() => { if (!viz.showLeaf(id)) return toast("That species isn't on this tree" + (research ? " (research grade only)" : ""));
      // after the zoom and glow, the leaf's page opens (from a post's leaf button or a New Leaf stamp)
      const s = data.species.find(x => x.id === id); if (s) setTimeout(() => { if (location.hash.includes("leaf=" + id)) openLeaf(s, null, photos[s.id], leafColor(s), u.login, research, details[s.id]?.anc); }, 1300); }, 400); }
  if (mine) { showLeaf(); if (data.species.length) growCard(u, data.species, details); }
  if (newOnes.length && viz && viewMode === "tree") toast(newOnes.length === 1 ? `A new leaf: ${cap(newOnes[0].common || newOnes[0].sci)}` : `${newOnes.length} new leaves since you last looked`);
  if (viz) { $("#tv-all").onclick = () => viz.reset(); $("#tv-in").onclick = () => viz.zoomBy(1.6); $("#tv-out").onclick = () => viz.zoomBy(1/1.6); }
  if ($("#t-view")) $("#t-view").onclick = e => { const b = e.target.closest(".tab"); if (!b) return; const m = b.dataset.view; store.set("fd.treeView", m);
    $("#t-view").querySelectorAll(".tab").forEach(t => t.setAttribute("aria-pressed", t === b));
    if ($("#tv-card")) $("#tv-card").hidden = m !== "tree"; treeEl.hidden = m === "tree" && !!$("#tv-card"); };
  if (treeEl) treeEl.addEventListener("click", e => { const b = e.target.closest(".reg-row"); if (!b) return; const s = reg[+b.dataset.i];
    openLeaf(s, null, photos[s.id], leafColor(s), u.login, research, details[s.id]?.anc); });
  // search the list as you type (name, scientific name or group; accents ignored)
  const rq = $("#reg-q"); if (rq) rq.oninput = () => { const q = rq.value.trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, ""); let any = false;
    treeEl.querySelectorAll(".reg-sec").forEach(sec => { let n = 0; sec.querySelectorAll("li").forEach(li => { const on = !q || li.dataset.q.includes(q); li.hidden = !on; if (on) n++; });
      sec.hidden = !n; if (n) any = true; });
    treeEl.querySelector(".reg-none").hidden = any; };
  // drawn from what this browser remembered: check (one quick request) whether their sightings changed; if so, fetch them again
  // in the background and redraw. Checked at most every 2 minutes.
  if (cached && Date.now() - cached.t > 12e4) (async () => { try {
    const sig = await lifeSig(data.user.id, research);
    if (sig && sig === cached.sig) { await txPut({[lk]: {...cached, t: Date.now()}}); return; }
    cache.clear(); try { localStorage.removeItem("fd.myph.v1:" + login.toLowerCase() + (research ? ":rg" : "")); } catch(e) {}
    const fresh = await lifeList(login, research); if (!fresh) return;
    let ph = {}; try { ph = await playerPhotos(login, research, fresh.species.map(s => s.id)); } catch(e) {}
    await txPut({[lk]: {t: Date.now(), sig, user: fresh.user, species: fresh.species, photos: ph}});
    if (location.hash === here) viewTree(login, params);
  } catch(e) {} })();
  // the picture used when this tree's link is shared (only the owner can save it; redone when their species change)
  if (session && !research && viz) saveTreeCard($("#tv svg"), u, tree.count, counts, data.species, mine);
}

// On someone else's tree: their trackers count and a Track button (one-way; they don't have to track you back)
async function friendButton(u, onState){
  const box = $("#t-friend"); if (!box) return;
  const p = sb ? await profileByLogin(u.login) : null;
  if (p && p.display_name && $("#t-name")) $("#t-name").textContent = p.display_name;
  if (p && p.avatar_url && $("#t-av")) $("#t-av").innerHTML = avatarHTML(p.avatar_url, p.display_name, "avatar me-av");   // the photo they chose on kwero
  if (p && p.display_name && $("#tv-nm")) $("#tv-nm").textContent = p.display_name;
  if (p && p.avatar_url && $("#tv-who .avatar")) $("#tv-who .avatar").outerHTML = avatarHTML(p.avatar_url, p.display_name || u.login, "avatar");
  if (p && p.bio && $("#t-bio")) { $("#t-bio").textContent = p.bio; $("#t-bio").hidden = false; }
  const counts = async () => { try { const c = await trackCounts(u.login, p && p.id), el = $("#t-counts"); if (!el) return;
      el.innerHTML = `<b>${c.trackers.toLocaleString()}</b> follower${c.trackers === 1 ? "" : "s"}` + (c.tracking != null ? ` · <b>${c.tracking.toLocaleString()}</b> following` : ""); } catch(e) {} };
  counts();
  const priv = !!(p && p.private), tell = following => onState && onState({private: priv, following, p});
  if (!session) { box.innerHTML = `<a class="btn small primary" href="#/login?next=${encodeURIComponent("tree/" + u.login)}">Follow</a>`; tell(false); return; }
  const draw = async () => { const on = await isTracking(u.login); tell(on);
    box.innerHTML = `<button class="btn small${on ? "" : " primary"}" type="button" title="${on ? "Tap to unfollow" : "Their sightings will show up in Peer Review"}">${on ? "Following ✓" : "Follow"}</button>`;
    const b = box.querySelector("button"); b.onclick = async () => { b.disabled = true;
      const { error } = on ? await untrack(u.login) : await track(u.login);
      if (error) toast(error.message); else if (!on) toast("Following @" + u.login + ". Their sightings will show up in Peer Review.");
      draw(); counts(); };
  };
  draw();
}

// ---- Share picture: a 600x315 card of the tree (as it looks right now) for link previews in iMessage, WhatsApp, Slack... ----
// Drawn in this browser from the tree on screen, then saved to Supabase Storage as trees/<login>.jpg (public); the /t/LOGIN
// link (api/tree.js) points previews at it.
const CARD_VERSION = 2;
async function saveTreeCard(svgEl, u, count, counts, species, mine){
  if (!svgEl || !sb) return;
  const key = "fd.card.v1:" + u.login.toLowerCase(), sig = CARD_VERSION + ":" + species.map(x => x.id).sort((a, b) => a - b).join(",");
  const hit = store.get(key); if (hit && hit.sig === sig && Date.now() - hit.t < 7 * 864e5) return;
  // someone else's tree: only draw its picture if there isn't one yet or it's over a week old (their own visits keep it fresh)
  if (!mine) { try { const r = await fetch(sb.storage.from("trees").getPublicUrl(u.login.toLowerCase() + ".jpg").data.publicUrl + "?x=" + Date.now(), {method: "HEAD", cache: "no-store"});
      const lm = Date.parse(r.headers.get("last-modified") || ""); if (r.ok && lm && Date.now() - lm < 7 * 864e5) { store.set(key, {sig, t: Date.now()}); return; } } catch(e) {} }
  // copy the tree now (before anyone zooms it) with every element's look written in, in the light "paper" theme
  const root = document.documentElement, prev = root.getAttribute("data-theme"), clone = svgEl.cloneNode(true);
  const PROPS = ["fill", "fill-opacity", "stroke", "stroke-width", "stroke-opacity", "stroke-linecap", "stroke-linejoin", "opacity", "font-family", "font-size", "font-weight", "font-style", "display", "visibility"];
  let pal;
  root.setAttribute("data-theme", "light");
  try { const src = [svgEl, ...svgEl.querySelectorAll("*")], dst = [clone, ...clone.querySelectorAll("*")];
    src.forEach((el, i) => { const d = dst[i]; if (!d || !d.style || el.tagName === "style") return; const cs = getComputedStyle(el); PROPS.forEach(k => d.style.setProperty(k, cs.getPropertyValue(k))); });
    const rs = getComputedStyle(root), v = n => rs.getPropertyValue(n).trim();
    pal = {bg: v("--surface"), ink: v("--ink"), muted: v("--muted"), rust: v("--forest"), line: v("--line"), display: v("--display"), body: v("--body")};
  } finally { if (prev == null) root.removeAttribute("data-theme"); else root.setAttribute("data-theme", prev); }
  setTimeout(async () => { try {
    const [W, H] = (svgEl.style.aspectRatio.match(/[\d.]+/g) || [1000, 1000]).map(Number);
    clone.setAttribute("viewBox", `0 0 ${W} ${H}`); clone.setAttribute("width", W); clone.setAttribute("height", H); clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
    clone.removeAttribute("style");
    clone.querySelectorAll("animateTransform").forEach(a => { a.parentNode.removeAttribute("transform"); a.remove(); });
    clone.querySelectorAll("title, style, .tv-labels, .tv-domain").forEach(t => t.remove());   // labels would be too small to read in a preview
    // photos inside leaves have to be embedded (an SVG drawn as a picture can't load anything); leaves whose photo can't be fetched keep their color
    const imgs = [...clone.querySelectorAll("image")];
    if (imgs.length > 500) imgs.forEach(im => im.remove());
    else for (let i = 0; i < imgs.length; i += 8) await Promise.all(imgs.slice(i, i + 8).map(async im => {
      try { const b = await (await fetch(im.getAttribute("href"), {mode: "cors", cache: "no-store"})).blob();   // (the cached copy has no CORS headers)
        im.setAttribute("href", await new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = no; r.readAsDataURL(b); })); }
      catch(e) { im.remove(); } }));
    const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(clone)], {type: "image/svg+xml"}));
    const treeImg = await loadImg(url, false); URL.revokeObjectURL(url);
    // a small card: the tree, and the username in small type
    const CW = 600, CH = 315, c = document.createElement("canvas"); c.width = CW; c.height = CH; const x = c.getContext("2d");
    x.fillStyle = pal.bg; x.fillRect(0, 0, CW, CH);
    const bw = CW - 40, bh = CH - 18, k = Math.min(bw / W, bh / H), tw = W * k, th = H * k;
    x.drawImage(treeImg, (CW - tw) / 2, CH - 6 - th, tw, th);
    await document.fonts.load(`600 15px ${pal.body}`).catch(() => {});
    x.font = `600 15px ${pal.body}`; x.fillStyle = pal.muted; x.textBaseline = "top"; x.fillText("@" + u.login, 16, 14);
    const blob = await new Promise(ok => c.toBlob(ok, "image/jpeg", .88));
    const { error } = await sb.storage.from("trees").upload(u.login.toLowerCase() + ".jpg", blob, {upsert: true, contentType: "image/jpeg", cacheControl: "300"});
    if (!error) store.set(key, {sig, t: Date.now()});
  } catch(e) { /* the link still works, just without a fresh picture */ } }, 50);
}

// ---------- Messages (DMs) ----------
// Table messages (sender, recipient → profiles, body, obs_id = the sighting it's about, read_at). Only the two people in a conversation
// can read it. Anyone on kwero can message anyone else on kwero, from their profile or from one of their posts. The inbox is the speech-bubble
// Messages tab of the bell in the top bar (its red number counts unread messages too); #/dm is the full inbox. Checked every 6 s while open.
let dmUnread = 0, dmNew = 0;   // unread messages; those that arrived since you last opened the bell (only these light the bell)
const dmSeenKey = () => "fd.dmSeen.v1:" + (session ? session.user.id : "");
function dmMissing(e){ return !!e && /messages|schema cache|relation/i.test(e.message || ""); }
async function loadDMCount(){ if (!session || !sb) return 0;
  const unread = () => sb.from("messages").select("id", {count: "exact", head: true}).eq("recipient", session.user.id).is("read_at", null);
  const [a, b] = await Promise.all([unread(), unread().gt("created_at", new Date(store.get(dmSeenKey()) || 0).toISOString())]);
  dmUnread = a.error ? 0 : a.count || 0; dmNew = b.error ? 0 : Math.min(b.count || 0, dmUnread); paintDM(); return dmUnread; }
function paintDM(){ paintBell(); }   // (unread messages show on the bell)
// a sighting's details for message cards (photo, names, date, place, who posted it); fetched once per sighting
async function needObs(ids){ const need = [...new Set(ids.map(Number))].filter(id => id && !obsInfo.get(id)?.full); if (!need.length) return;
  try { const d = await inat("/observations", {id: need.join(","), per_page: 200}); need.forEach(id => obsInfo.set(id, {login: "", full: true}));
    (d.results || []).forEach(o => obsInfo.set(o.id, {full: true, login: String(o.user?.login || "").toLowerCase(), by: o.user?.login || "", byName: o.user?.name || "", sp: cap(o.taxon?.preferred_common_name || o.taxon?.name || "sighting"),
      sci: o.taxon?.preferred_common_name ? o.taxon?.name || "" : "", ph: o.photos?.[0]?.url ? String(o.photos[0].url).replace("/square.", "/small.") : null,
      big: o.photos?.[0]?.url ? String(o.photos[0].url).replace("/square.", "/medium.") : null, day: String(o.observed_on || "").slice(0, 10),
      place: o.place_guess ? townState(where(o.place_guess)) : "", rg: o.quality_grade === "research"})); } catch(e) {} }
// a shared sighting, drawn like a small journal entry: who posted it, the species in handwriting, when · where, the photo taped on a ruled page
const obsCard = (id, link = true) => { const o = obsInfo.get(+id) || {}, tag = link ? "a" : "div";
  const day = o.day ? new Date(o.day + "T12:00:00").toLocaleDateString(undefined, {weekday: "short", month: "short", day: "numeric"}) : "";
  return `<${tag} class="dm-card"${link ? ` href="#/post/${+id}"` : ""}>${o.by ? `<span class="dmc-by">${esc(o.byName || o.by)}</span>` : ""}
    <b class="dmc-sp">${esc(o.sp || "A sighting")}</b>${o.sci ? `<i class="dmc-sci">${esc(o.sci)}</i>` : ""}
    ${day || o.place ? `<span class="dmc-meta">${esc([day, o.place].filter(Boolean).join(" · "))}</span>` : ""}
    ${o.big ? `<span class="dmc-print"><i class="tape" aria-hidden="true"></i><img alt="" src="${esc(o.big)}">${o.rg ? `<span class="dmc-rg">Research grade</span>` : ""}</span>` : ""}</${tag}>`; };

// Send a sighting to anyone on kwero (the paper-plane button on posts): pick one or more people, add a message if you like
async function shareObs(obsId){
  if (!session) { location.hash = "#/login"; return; }
  const me = session.user.id; document.querySelector(".sh-modal")?.remove();
  const box = document.createElement("div"); box.className = "cv-modal sh-modal";
  box.innerHTML = `<div class="cv-card sh-card" role="dialog" aria-modal="true" aria-label="Send this sighting">
      <button class="btn small cv-close" type="button" data-x aria-label="Close">×</button><h2>Send</h2>
      <div class="sh-prev" id="sh-prev"></div>
      <input class="sh-q" id="sh-q" type="search" placeholder="Search people on kwero" autocomplete="off" autocapitalize="off" aria-label="Search people">
      <div class="sh-list" id="sh-list"><div class="empty">Loading…</div></div>
      <form class="sh-send" id="sh-send"><input id="sh-msg" maxlength="2000" placeholder="Add a message…" autocomplete="off" aria-label="Message"><button class="btn primary" type="submit" disabled>Send</button></form></div>`;
  document.body.appendChild(box); document.body.classList.add("pt-lock");
  const onKey = e => { if (e.key === "Escape") close(); };
  const close = () => { box.remove(); document.body.classList.remove("pt-lock"); removeEventListener("hashchange", close); removeEventListener("keydown", onKey); };
  addEventListener("hashchange", close); addEventListener("keydown", onKey);
  box.addEventListener("click", e => { if (e.target === box || e.target.closest("[data-x]")) close(); });
  needObs([obsId]).then(() => { const pv = box.querySelector("#sh-prev"); if (pv) pv.innerHTML = obsCard(obsId, false); });
  const pick = new Map(), people = new Map(), list = box.querySelector("#sh-list"), btn = box.querySelector("#sh-send button");
  const cols = "id, display_name, inat_login, avatar_url";
  const row = p => { const nm = p.display_name || p.inat_login || "Someone";
    return `<button type="button" class="sh-p${pick.has(p.id) ? " on" : ""}" data-id="${esc(p.id)}" aria-pressed="${pick.has(p.id)}">${avatarHTML(p.avatar_url, nm, "avatar")}<span><b>${esc(nm)}</b>${p.inat_login ? `<small>@${esc(p.inat_login)}</small>` : ""}</span><i class="sh-tick" aria-hidden="true"></i></button>`; };
  const paint = arr => { arr = arr.filter(p => p && p.id !== me && !blocked.has(p.id)); list.innerHTML = arr.length ? arr.map(row).join("") : `<div class="empty">No one found on kwero.</div>`; };
  const paintBtn = () => { btn.disabled = !pick.size; btn.textContent = pick.size > 1 ? `Send to ${pick.size}` : "Send"; };
  // suggestions: people you've messaged lately, then people you follow who are on kwero, then the poster
  let sugg = [];
  try { const [M, F] = await Promise.all([sb.from("messages").select("sender, recipient").or(`sender.eq.${me},recipient.eq.${me}`).order("created_at", {ascending: false}).limit(300),
      sb.from("friends").select("inat_login").eq("owner", me).limit(200)]);
    const ids = []; (M.data || []).forEach(m => { const o = m.sender === me ? m.recipient : m.sender; if (!ids.includes(o)) ids.push(o); });
    const logins = [...new Set((F.data || []).map(r => String(r.inat_login || "").toLowerCase()).filter(l => /^[a-z0-9_-]+$/.test(l)))].slice(0, 150);
    await needObs([obsId]); const poster = obsInfo.get(+obsId)?.login;
    if (poster && /^[a-z0-9_-]+$/.test(poster) && !logins.includes(poster)) logins.push(poster);
    const [A, B] = await Promise.all([ids.length ? sb.from("profiles").select(cols).in("id", ids.slice(0, 60)) : {data: []},
      logins.length ? sb.from("profiles").select(cols).or(logins.map(l => `inat_login.ilike.${l}`).join(",")).limit(200) : {data: []}]);
    (A.data || []).concat(B.data || []).forEach(p => people.set(p.id, p));
    const seen = new Set(); sugg = ids.map(id => people.get(id)).concat((B.data || []).sort((a, b) => (a.display_name || a.inat_login || "").localeCompare(b.display_name || b.inat_login || "")))
      .filter(p => p && !seen.has(p.id) && seen.add(p.id));
  } catch(e) {}
  if (!document.body.contains(box)) return;
  paint(sugg); if (!sugg.length) list.innerHTML = `<div class="empty">Search for someone on kwero by name or username.</div>`;
  let qT = 0; box.querySelector("#sh-q").addEventListener("input", e => { clearTimeout(qT); const q = e.target.value.trim().replace(/^@/, "").replace(/[%,()*]/g, "");
    if (!q) return paint(sugg);
    qT = setTimeout(async () => { const { data } = await sb.from("profiles").select(cols).or(`display_name.ilike.%${q}%,inat_login.ilike.%${q}%`).limit(25);
      if (!document.body.contains(box) || e.target.value.trim().replace(/^@/, "").replace(/[%,()*]/g, "") !== q) return;
      (data || []).forEach(p => people.set(p.id, p)); paint(data || []); }, 250); });
  list.addEventListener("click", e => { const b = e.target.closest(".sh-p"); if (!b) return; const id = b.dataset.id;
    if (pick.has(id)) pick.delete(id); else pick.set(id, people.get(id)); b.classList.toggle("on", pick.has(id)); b.setAttribute("aria-pressed", pick.has(id)); paintBtn(); });
  box.querySelector("#sh-send").onsubmit = async e => { e.preventDefault(); if (!pick.size) return; btn.disabled = true; btn.textContent = "Sending…";
    const text = box.querySelector("#sh-msg").value.trim(); let ok = 0, last = null;
    for (const [id, p] of pick) { let r = await sb.from("messages").insert({recipient: id, obs_id: +obsId, body: text}).select().single();
      if (r.error && !text && /check/i.test(r.error.message)) r = await sb.from("messages").insert({recipient: id, obs_id: +obsId, body: "Shared a sighting"}).select().single();   // (before dm_extras.sql: a message needs words)
      if (!r.error) { ok++; last = p; dmPing(id); } }
    close();
    toast(!ok ? "Couldn't send it." : ok === 1 ? `Sent to ${(last && (last.display_name || last.inat_login)) || "1 person"}` : `Sent to ${ok} people`); };
}
document.addEventListener("click", e => { const b = e.target.closest("[data-share]"); if (!b) return; e.preventDefault(); shareObs(+b.dataset.share); });

// Realtime (Supabase broadcast, no data stored): "is typing…" and an instant nudge to fetch a new message
const dmPair = (a, b) => "dm-" + [a, b].sort().join("-");
function dmPing(other){ try { if (!session) return; const ch = sb.channel(dmPair(session.user.id, other)); ch.subscribe(s => { if (s === "SUBSCRIBED") { ch.send({type: "broadcast", event: "msg", payload: {}}); setTimeout(() => sb.removeChannel(ch), 1500); } }); } catch(e) {} }
let dmExtras = null;   // dm_extras.sql run? (replies, emoji reactions, sending a sighting with no words)
const DM_REACT = ["❤️", "😂", "😮", "😢", "👏", "👍"];
const DM_EMOJI = ["😀", "😂", "😍", "🥰", "😮", "😢", "😡", "👍", "👏", "🙌", "🙏", "🔥", "✨", "❤️", "💚", "🌿", "🍃", "🌸", "🌻", "🍄", "🌲", "🦋", "🐝", "🐞", "🐦", "🦉", "🦆", "🐸", "🐢", "🐟", "🦊", "🦌", "🐿️", "🌊", "⛰️", "☀️", "🌧️", "📷", "🔍", "🎉"];

async function viewInbox(){
  if (!requireAuth("dm")) return;
  view.innerHTML = `<section class="lhead"><h1>Messages</h1></section>
    <section class="card" style="gap:8px"><form id="dm-new" class="f-add"><label for="dm-to">New message<input id="dm-to" placeholder="Their iNaturalist username" autocomplete="off" autocapitalize="off"></label><button class="btn primary" type="submit">Message</button></form></section>
    <section class="list dm-list" id="dm-list"><div class="empty">Loading…</div></section>`;
  $("#dm-new").onsubmit = e => { e.preventDefault(); const l = $("#dm-to").value.trim().replace(/^@/, ""); if (l) location.hash = "#/dm/" + encodeURIComponent(l); };
  dmList($("#dm-list"), false);
}
async function dmList(box, compact){
  const me = session.user.id;
  const { data, error } = await sb.from("messages").select("*").or(`sender.eq.${me},recipient.eq.${me}`).order("created_at", {ascending: false}).limit(500);
  if (!document.body.contains(box)) return;
  if (error) { box.innerHTML = `<div class="empty">${dmMissing(error) ? "Messages aren't switched on yet (run messages.sql in Supabase)." : esc(error.message)}</div>`; return; }
  const convo = new Map(); (data || []).forEach(m => { const other = m.sender === me ? m.recipient : m.sender; let c = convo.get(other);
    if (!c) convo.set(other, c = {other, last: m, unread: 0}); if (m.recipient === me && !m.read_at) c.unread++; });
  blocked.forEach(id => convo.delete(id));   // conversations with people you blocked are hidden
  if (!convo.size) { box.innerHTML = `<div class="empty">No messages yet. Message someone from their profile, or send a sighting with the paper plane on any post.</div>`; return; }
  const { data: P } = await sb.from("profiles").select("*").in("id", [...convo.keys()]); const pm = new Map((P || []).map(p => [p.id, p]));
  if (!document.body.contains(box)) return;
  box.innerHTML = [...convo.values()].slice(0, compact ? 8 : 500).map(c => { const p = pm.get(c.other) || {}, nm = p.display_name || p.inat_login || "Someone", mine = c.last.sender === me;
    const b = String(c.last.body || "").trim() && !(c.last.obs_id && c.last.body === "Shared a sighting") ? String(c.last.body) : c.last.obs_id ? (mine ? "Sent a sighting" : "Sent you a sighting") : "";
    const href = "#/dm/" + encodeURIComponent(p.inat_login || c.other), snip = esc(b.length > 90 ? b.slice(0, 88) + "…" : b), dot = c.unread ? `<span class="dm-dot">${c.unread}</span>` : "";
    const you = mine && !/^Sent a sighting$/.test(b) ? "You: " : "";
    return compact ? `<a class="note dm-note${c.unread ? " new" : ""}" href="${href}"><span class="note-av">${avatarHTML(p.avatar_url, nm, "mini-av")}</span><span class="note-t"><b>${esc(nm)}</b><span class="dm-snip">${you}${snip}</span><small>${ago(c.last.created_at)}</small></span>${dot}</a>`
      : `<a class="item dm-row${c.unread ? " new" : ""}" href="${href}">${avatarHTML(p.avatar_url, nm, "avatar")}
      <div class="dm-t"><div class="dm-h"><b>${esc(nm)}</b><small>${ago(c.last.created_at)}</small></div><p>${you}${snip}</p></div>${dot}</a>`; }).join("");
}

// A conversation: messages grouped by day and by sender, shared sightings as little journal entries, "Seen", "typing…",
// tap a message to react with an emoji, Reply, Copy or Unsend (double-tap = ❤️); an emoji button beside the text box. Reactions and replies need dm_extras.sql.
async function viewThread(who, params){
  if (!requireAuth("dm/" + encodeURIComponent(who))) return;
  const head = `<section class="lhead">${backLink("#/dm", "Messages")}</section>`;
  view.innerHTML = head + `<div class="empty">Loading…</div>`;
  const isId = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(who);
  const p = isId ? (await sb.from("profiles").select("*").eq("id", who).maybeSingle()).data : await profileByLogin(who);
  if (!p) { view.innerHTML = head + `<div class="card dm-thread"><p style="margin:0">@${esc(who)} isn't on kwero yet, so you can't message them here. You can still follow them and comment on their sightings.</p></div>`; return; }
  const me = session.user.id; if (p.id === me) { location.hash = "#/dm"; return; }
  if (!blocked.size) await loadProfile();   // (fresh list of who you blocked)
  const nm = p.display_name || p.inat_login || "Someone", first1 = nm.split(" ")[0]; let about = +params.get("obs") || null, replyTo = null;
  view.innerHTML = head + `<section class="card dm-thread">
      <a class="dm-who" href="${p.inat_login ? "#/tree/" + encodeURIComponent(p.inat_login) : "#/dm"}">${avatarHTML(p.avatar_url, nm, "avatar")}<span><b>${esc(nm)}</b>${p.inat_login ? `<small>@${esc(p.inat_login)}</small>` : ""}</span></a>
      <button class="btn small dm-mod" type="button" id="dm-mod">Report or Block</button>
      <ol class="dm-msgs" id="dm-msgs"><li class="empty">Loading…</li></ol>
      <div class="dm-typing" id="dm-typing" aria-live="polite"></div>
      <div class="dm-about" id="dm-about" hidden></div>
      <div class="dm-reply" id="dm-reply" hidden></div>
      <div class="dm-picker" id="dm-picker" hidden>${DM_EMOJI.map(e => `<button type="button" data-emo="${e}">${e}</button>`).join("")}</div>
      <form class="dm-form" id="dm-form"><button type="button" class="dm-emo-btn" id="dm-emo" aria-label="Emoji" title="Emoji">🙂</button><textarea id="dm-in" rows="1" maxlength="2000" placeholder="Message ${esc(nm)}…" aria-label="Message"></textarea><button class="btn primary" type="submit">Send</button></form></section>`;
  const list = $("#dm-msgs"), form = $("#dm-form"), inp = $("#dm-in"), msgs = new Map();
  $("#dm-mod").onclick = () => moderate({id: p.id, name: nm, kind: "message", ref: p.inat_login || p.id, after: () => viewThread(who, params)});
  if (blocked.has(p.id)) form.outerHTML = `<p class="muted dm-blocked">You blocked ${esc(nm)}. To message them again, unblock them under Report or Block.</p>`;
  const pair = `and(sender.eq.${me},recipient.eq.${p.id}),and(sender.eq.${p.id},recipient.eq.${me})`;
  const linkify = s => esc(s).replace(/\bhttps?:\/\/[^\s<]+[^\s<.,;:!?)'"]/g, u => `<a href="${u}" target="_blank" rel="noopener">${u}</a>`);
  const words = m => { const b = String(m.body || ""); return m.obs_id && b === "Shared a sighting" ? "" : b.trim() ? b : ""; };
  const dayOf = t => { const d = new Date(t); d.setHours(12, 0, 0, 0); return d; };
  const dayName = t => { const d = dayOf(t), n = dayOf(Date.now()), k = Math.round((n - d) / 864e5);
    return k === 0 ? "Today" : k === 1 ? "Yesterday" : k < 7 ? d.toLocaleDateString(undefined, {weekday: "long"}) : d.toLocaleDateString(undefined, {weekday: "short", month: "short", day: "numeric", year: d.getFullYear() === n.getFullYear() ? undefined : "numeric"}); };
  const clock = t => new Date(t).toLocaleTimeString(undefined, {hour: "numeric", minute: "2-digit"});
  const reacts = m => [m.react_sender, m.react_recipient].filter(Boolean), myReact = m => (m.sender === me ? m.react_sender : m.react_recipient) || "";
  const render = () => { if (!document.body.contains(list)) return; const atEnd = list.scrollHeight - list.scrollTop - list.clientHeight < 80, open = list.querySelector(".dm-m.act")?.dataset.id;
    const arr = [...msgs.values()].sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at));
    if (!arr.length) { list.innerHTML = `<li class="empty">No messages yet. Say hi!</li>`; return; }
    const lastMine = [...arr].reverse().find(m => m.sender === me); let out = "", prevDay = "";
    arr.forEach((m, i) => { const dn = dayName(m.created_at); if (dn !== prevDay) { out += `<li class="dm-day">${esc(dn)}</li>`; prevDay = dn; }
      const prev = arr[i - 1], next = arr[i + 1], gap = (a, b) => Math.abs(Date.parse(a.created_at) - Date.parse(b.created_at)) > 6e5;
      const startRun = !prev || prev.sender !== m.sender || gap(prev, m) || dayName(prev.created_at) !== dn, endRun = !next || next.sender !== m.sender || gap(m, next) || dayName(next.created_at) !== dn;
      const w = words(m), rt = m.reply_to ? msgs.get(m.reply_to) : null, rs = reacts(m);
      const quote = m.reply_to ? `<span class="dm-q">${rt ? `<b>${rt.sender === me ? "You" : esc(first1)}</b> ${esc((words(rt) || (rt.obs_id ? "a sighting" : "")).slice(0, 90))}` : "Original message unsent"}</span>` : "";
      out += `<li class="dm-m${m.sender === me ? " me" : ""}${startRun ? " start" : ""}${endRun ? " end" : ""}${m.id === open ? " act" : ""}" data-id="${esc(m.id)}">${quote}
        ${m.obs_id ? obsCard(m.obs_id) : ""}${w ? `<p title="${esc(clock(m.created_at))}">${linkify(w)}</p>` : ""}${rs.length ? `<span class="dm-heart" aria-label="Reactions: ${esc(rs.join(" "))}">${rs.length === 2 && rs[0] === rs[1] ? `${rs[0]} 2` : rs.join("")}</span>` : ""}
        ${dmExtras ? `<span class="dm-emo">${DM_REACT.map(e => `<button type="button" data-a="react" data-e="${e}"${myReact(m) === e ? ` class="on" aria-pressed="true"` : ""} aria-label="React ${e}">${e}</button>`).join("")}</span>` : ""}
        <span class="dm-acts"><button type="button" data-a="reply"${dmExtras ? "" : " hidden"}>Reply</button>${w ? `<button type="button" data-a="copy">Copy</button>` : ""}${m.sender === me ? `<button type="button" data-a="unsend">Unsend</button>` : `<button type="button" data-a="report">Report</button>`}</span>
        ${endRun ? `<small>${esc(clock(m.created_at))}${m === lastMine ? (m.read_at ? ` · Seen` : ` · Sent`) : ""}</small>` : m === lastMine ? `<small>${m.read_at ? "Seen" : "Sent"}</small>` : ""}</li>`; });
    list.innerHTML = out; if (atEnd) list.scrollTop = list.scrollHeight; };
  const markRead = async () => { const { error } = await sb.from("messages").update({read_at: new Date().toISOString()}).eq("recipient", me).eq("sender", p.id).is("read_at", null); if (!error) loadDMCount(); };
  let first = true;
  // each check re-reads the newest messages: picks up new ones, "Seen", likes, and ones the other person unsent
  const load = async () => { const { data, error } = await sb.from("messages").select("*").or(pair).order("created_at", {ascending: false}).limit(first ? 300 : 60);
    if (error) { if (first) list.innerHTML = `<li class="empty">${dmMissing(error) ? "Messages aren't switched on yet (run messages.sql in Supabase)." : esc(error.message)}</li>`; first = false; return; }
    const rows = data || [], wasFirst = first; first = false;
    if (dmExtras === null) { if (rows.length) dmExtras = "react_sender" in rows[0]; else { const t = await sb.from("messages").select("react_sender").limit(1); dmExtras = !t.error; } }
    const oldest = rows.length ? Date.parse(rows[rows.length - 1].created_at) : Infinity, ids = new Set(rows.map(r => r.id));
    let changed = wasFirst; [...msgs.keys()].forEach(id => { const m = msgs.get(id); if (Date.parse(m.created_at) >= oldest && !ids.has(id)) { msgs.delete(id); changed = true; } });   // (unsent by the other person)
    rows.forEach(r => { const o = msgs.get(r.id); if (!o || o.read_at !== r.read_at || o.react_sender !== r.react_sender || o.react_recipient !== r.react_recipient) changed = true; msgs.set(r.id, r); });
    await needObs(rows.map(m => m.obs_id).filter(Boolean)); if (changed || wasFirst) render();
    if (wasFirst) list.scrollTop = list.scrollHeight;
    if (rows.some(m => m.recipient === me && !m.read_at)) markRead(); };
  const paintAbout = async () => { const el = $("#dm-about"); if (!el) return; if (!about) { el.hidden = true; el.innerHTML = ""; return; }
    await needObs([about]); el.hidden = false; el.innerHTML = `<span>Sending</span>${obsCard(about, false)}<button type="button" aria-label="Don't attach this sighting" title="Don't attach this sighting">×</button>`;
    el.querySelector("button").onclick = () => { about = null; paintAbout(); }; };
  const paintReply = () => { const el = $("#dm-reply"); if (!el) return; const r = replyTo && msgs.get(replyTo); if (!r) { replyTo = null; el.hidden = true; el.innerHTML = ""; return; }
    el.hidden = false; el.innerHTML = `<span>Replying to <b>${r.sender === me ? "yourself" : esc(first1)}</b>: ${esc((words(r) || "a sighting").slice(0, 80))}</span><button type="button" aria-label="Cancel reply">×</button>`;
    el.querySelector("button").onclick = () => { replyTo = null; paintReply(); }; };
  // realtime: typing… and instant delivery (nothing stored; the 6-second check still runs as a fallback)
  let ch = null, typT = 0, lastTyp = 0;
  try { ch = sb.channel(dmPair(me, p.id), {config: {broadcast: {self: false}}});
    ch.on("broadcast", {event: "typing"}, () => { const t = $("#dm-typing"); if (!t) return; t.textContent = `${first1} is typing…`; clearTimeout(typT); typT = setTimeout(() => { t.textContent = ""; }, 4000); })
      .on("broadcast", {event: "msg"}, () => { const t = $("#dm-typing"); if (t) t.textContent = ""; load(); }).subscribe(); } catch(e) { ch = null; }
  const leave = () => { if (ch) try { sb.removeChannel(ch); } catch(e) {} removeEventListener("hashchange", leave); };
  addEventListener("hashchange", leave);
  const send = async row => { let r = await sb.from("messages").insert(row).select().single();
    if (r.error && /reply_to/i.test(r.error.message)) { delete row.reply_to; r = await sb.from("messages").insert(row).select().single(); }
    if (r.error && !row.body && row.obs_id && /check/i.test(r.error.message)) { row.body = "Shared a sighting"; r = await sb.from("messages").insert(row).select().single(); }
    return r; };
  form.onsubmit = async e => { e.preventDefault(); const text = inp.value.trim(); if (!text && !about) return; const btn = form.querySelector("button"); btn.disabled = true;
    const row = {recipient: p.id, body: text}; if (about) row.obs_id = about; if (replyTo && dmExtras) row.reply_to = replyTo;
    const { data, error } = await send(row); btn.disabled = false;
    if (error) return toast(dmMissing(error) ? "Messages aren't switched on yet (run messages.sql in Supabase)." : /row-level security/i.test(error.message) ? "This message couldn't be sent." : error.message);
    inp.value = ""; inp.style.height = ""; about = null; replyTo = null; paintAbout(); paintReply(); if (picker) picker.hidden = true; msgs.set(data.id, data); render(); list.scrollTop = list.scrollHeight;
    if (ch) try { ch.send({type: "broadcast", event: "msg", payload: {}}); } catch(e) {} inp.focus(); };
  inp.addEventListener("keydown", e => { if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); form.requestSubmit(); } });
  inp.addEventListener("input", () => { inp.style.height = "auto"; inp.style.height = Math.min(160, inp.scrollHeight) + "px";
    if (ch && Date.now() - lastTyp > 2000 && inp.value.trim()) { lastTyp = Date.now(); try { ch.send({type: "broadcast", event: "typing", payload: {}}); } catch(e) {} } });
  // emoji picker for the text box (phones also have their own emoji keyboard)
  const picker = $("#dm-picker"), emoBtn = $("#dm-emo");
  if (emoBtn && picker) { emoBtn.onclick = () => { picker.hidden = !picker.hidden; };
    picker.addEventListener("click", e => { const b = e.target.closest("[data-emo]"); if (!b) return; const s = inp.selectionStart ?? inp.value.length, t = inp.selectionEnd ?? s;
      inp.value = inp.value.slice(0, s) + b.dataset.emo + inp.value.slice(t); const c = s + b.dataset.emo.length; inp.focus(); inp.setSelectionRange(c, c); inp.dispatchEvent(new Event("input")); }); }
  // tap a message for its actions; double-tap to react with ❤️ (the same emoji again takes it back)
  const react = async (id, emo) => { const m = msgs.get(id); if (!m || !dmExtras) return; const col = m.sender === me ? "react_sender" : "react_recipient", was = m[col] || null, val = was === emo ? null : emo;
    m[col] = val; render(); const { error } = await sb.from("messages").update({[col]: val}).eq("id", id); if (error) { m[col] = was; render(); toast("Couldn't react to it."); } else if (ch) try { ch.send({type: "broadcast", event: "msg", payload: {}}); } catch(e) {} };
  list.addEventListener("click", async e => { if (e.target.closest("a")) return; const li = e.target.closest(".dm-m"); if (!li) return; const id = li.dataset.id, m = msgs.get(id), a = e.target.closest("[data-a]")?.dataset.a;
    if (!a) { const on = li.classList.contains("act"); list.querySelectorAll(".dm-m.act").forEach(x => x.classList.remove("act")); if (!on) li.classList.add("act"); return; }
    li.classList.remove("act");
    if (a === "reply") { replyTo = id; paintReply(); inp.focus(); }
    else if (a === "react") react(id, e.target.closest("[data-e]").dataset.e);
    else if (a === "copy") { try { await navigator.clipboard.writeText(words(m)); toast("Copied"); } catch(x) {} }
    else if (a === "report") moderate({id: p.id, name: nm, kind: "message", ref: id, after: () => viewThread(who, params)});
    else if (a === "unsend") { const { error } = await sb.from("messages").delete().eq("id", id).eq("sender", me); if (error) return toast("Couldn't unsend it.");
      msgs.delete(id); render(); toast("Unsent"); if (ch) try { ch.send({type: "broadcast", event: "msg", payload: {}}); } catch(x) {} } });
  list.addEventListener("dblclick", e => { const li = e.target.closest(".dm-m"); if (!li || e.target.closest("a, button")) return; e.preventDefault(); window.getSelection()?.removeAllRanges(); li.classList.remove("act"); react(li.dataset.id, "❤️"); });
  await load(); paintAbout(); if (about) inp.focus();
  const tick = setInterval(() => { if (!document.body.contains(list)) return clearInterval(tick); if (!document.hidden) load(); }, 6000);
}

// ---------- Router ----------
async function route(){
  renderNav();
  if (!configured) return viewSetup();
  const [path, qs] = (location.hash.slice(1) || "/").split("?");
  const params = new URLSearchParams(qs || "");
  const parts = path.split("/").filter(Boolean);
  window.scrollTo(0,0); document.body.classList.remove("pt-lock"); $("#notes-pop")?.remove();
  try {
    if (!parts.length) { if (session) { location.replace(TABS[tabOrder()[0]].href()); return; } viewHome(); }
    else if (parts[0]==="login") viewLogin(params);
    else if (parts[0]==="me") await (parts[1] === "following" ? viewTracking() : viewMe(params));
    else if (parts[0]==="explore" || (parts[0]==="join" && parts[1] !== "private")) await viewExplore();
    else if (parts[0]==="join") viewJoinPrivate();
    else if (parts[0]==="leagues") await (session ? viewLeagues(parts[1] === "past") : viewExplore());
    else if (parts[0]==="review" || parts[0]==="feed" || parts[0]==="stream" || parts[0]==="friends") await (parts[1] === "tracking" || parts[1] === "people" ? viewTracking() : viewStream());
    else if (parts[0]==="privacy" || parts[0]==="terms") viewLegal(parts[0]);
    else if (parts[0]==="new") viewNew();
    else if (parts[0]==="welcome") await viewWelcome(params);
    else if (parts[0]==="log") await viewLog();
    else if (parts[0]==="daily") await viewDaily();
    else if (parts[0]==="admin") await viewAdmin(params);
    else if (parts[0]==="dm") await (parts[1] ? viewThread(decodeURIComponent(parts[1]), params) : viewInbox());
    else if (parts[0]==="post" && parts[1]) await viewPost(+parts[1]);
    else if (parts[0]==="tree") {
      const who = parts[1] ? decodeURIComponent(parts[1]) : "", mineT = who && profile?.inat_login && who.toLowerCase() === profile.inat_login.toLowerCase();
      if (who && !mineT && !params.get("leaf") && params.get("open") !== "1" && params.get("rg") !== "1") await viewProfile(who, params);   // someone's profile = their journal
      else await viewTree(who || profile?.inat_login, params); }
    else if (parts[0]==="l" && parts[1] && parts[2]==="edit") await viewEdit(parts[1].toLowerCase());
    else if (parts[0]==="l" && parts[1]) await viewLeague(parts[1].toLowerCase());
    else if (session) { location.replace(TABS[tabOrder()[0]].href()); return; }
    else viewHome();
  } catch(e){ view.innerHTML = `<div class="card"><h2>Something Went Wrong</h2><p class="err">${esc(errMsg(e))}</p></div>`; }
}
// Real league URLs (/l/CODE) exist for link previews; inside the app we use hash routes.
{ const m = location.pathname.match(/^\/l\/([a-z0-9]+)\/?$/i); if (m) history.replaceState(null, "", "/#/l/" + m[1].toLowerCase() + (location.search || "")); }   // ?go=chat survives (widget taps)
{ const m = location.pathname.match(/^\/t\/([A-Za-z0-9_-]+)\/?$/); if (m) history.replaceState(null, "", "/#/tree/" + m[1]); }
// back from iNaturalist's sign-in page (/auth/inaturalist?code=…&state=…): finished once we know who's signed in
const inatReturn = location.pathname.replace(/\/$/, "") === "/auth/inaturalist" ? new URLSearchParams(location.search) : null;
if (inatReturn) history.replaceState(null, "", "/#/me");
let navDepth = 0;   // how many pages deep you've gone inside kwero this visit (so "Back" can go back)
window.addEventListener("hashchange", () => { navDepth++; route(); });
// app errors go to the admin's Errors list (client_errors; only the page and the message, at most 5 per visit)
{ let sent = 0; const report = m => { if (!sb || sent >= 5) return; sent++; const page = (location.hash.split("?")[0] || "#/").replace(/\/\d{3,}/g, "/…").slice(0, 80);
    sb.from("client_errors").insert({page, msg: String(m || "error").slice(0, 300)}).then(() => {}, () => {}); };
  window.addEventListener("error", e => { if (!e.message) return; report(e.message + (e.filename ? " @" + String(e.filename).split("/").pop().split("?")[0] + ":" + e.lineno : "")); });
  window.addEventListener("unhandledrejection", e => { const r = e.reason; report("promise: " + (r && (r.message || r)) ); }); }
document.addEventListener("click", e => { const a = e.target.closest("a[data-back]"); if (a && navDepth > 0 && !e.metaKey && !e.ctrlKey) { e.preventDefault(); navDepth -= 2; history.back(); } });
(async () => {
  if (sb) {
    const { data } = await sb.auth.getSession();
    session = data.session; await loadProfile();
    sb.auth.onAuthStateChange((_e, s) => { const had = !!session; session = s; if (had !== !!s) { notes = {items: [], t: 0, busy: null}; loadProfile().then(() => { renderNav(); loadNotes(true); }); } });
  }
  route(); if (session) { loadNotes(true); loadDMCount(); }
  if (inatReturn) finishInat(inatReturn);
})();
// installable app: the service worker shows a friendly offline page when there's no connection (see sw.js)
if ("serviceWorker" in navigator) addEventListener("load", () => navigator.serviceWorker.register("/sw.js").catch(() => {}));
{ const offBar = () => { const b = document.getElementById("offline"); if (navigator.onLine) { if (b) b.remove(); return; }
    if (!b) document.body.insertAdjacentHTML("afterbegin", `<div id="offline" class="offline" role="status">You're offline. kwero will catch up when you're back online.</div>`); };
  addEventListener("online", offBar); addEventListener("offline", offBar); offBar(); }
// phones: a post's description (when it has no photo) shows two lines; tap it to read the rest (and tap again to fold it)
document.addEventListener("click", e => { const d = e.target.closest(".e-split .d-text"); if (!d) return; d.classList.toggle("open"); window.dispatchEvent(new Event("resize")); });
window.__fieldDay = { score, rarityPoints, obsParams };
})();
