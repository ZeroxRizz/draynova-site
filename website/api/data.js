// Vercel serverless function: live YouTube + Spotify data for the Draynova site.
// Keys stay on the server (Vercel Environment Variables), never in index.html.
//
// Open  your-site.vercel.app/api/data  to debug: "errors" says what failed, "debug" shows counts.
module.exports = async (req, res) => {
  const { YOUTUBE_API_KEY, SPOTIFY_CLIENT_ID, SPOTIFY_CLIENT_SECRET } = process.env;
  const ARTIST = process.env.SPOTIFY_ARTIST_ID || "36DstD61RzrUwXjMgFJlAy";
  const HANDLE = process.env.YOUTUBE_HANDLE || "draynova";
  const MARKET = process.env.SPOTIFY_MARKET || ""; // optional, e.g. "US". Empty = no market filter
  const out = { updated: new Date().toISOString(), youtube: null, spotify: null, errors: {}, debug: {} };

  /* ---------------- YouTube ---------------- */
  try {
    if (!YOUTUBE_API_KEY) throw new Error("YOUTUBE_API_KEY is missing in Vercel env vars");
    const r = await fetch(`https://www.googleapis.com/youtube/v3/channels?part=statistics&forHandle=${encodeURIComponent(HANDLE)}&key=${YOUTUBE_API_KEY}`);
    const j = await r.json();
    if (!r.ok) throw new Error(`YouTube HTTP ${r.status}: ${j?.error?.message || "unknown"}`);
    const s = j.items?.[0]?.statistics;
    if (!s) throw new Error(`No channel found for handle "${HANDLE}"`);
    out.youtube = { subscribers: +s.subscriberCount, videos: +s.videoCount };
  } catch (e) { out.errors.youtube = String(e.message || e); }

  /* ---------------- Spotify ---------------- */
  try {
    if (!SPOTIFY_CLIENT_ID || !SPOTIFY_CLIENT_SECRET) throw new Error("SPOTIFY_CLIENT_ID / SPOTIFY_CLIENT_SECRET missing in Vercel env vars");

    const tr = await fetch("https://accounts.spotify.com/api/token", {
      method: "POST",
      headers: { Authorization: "Basic " + Buffer.from(`${SPOTIFY_CLIENT_ID}:${SPOTIFY_CLIENT_SECRET}`).toString("base64"), "Content-Type": "application/x-www-form-urlencoded" },
      body: "grant_type=client_credentials"
    });
    const tok = await tr.json();
    if (!tr.ok || !tok.access_token) throw new Error(`Spotify token HTTP ${tr.status}: ${tok.error_description || tok.error || "no token"} (check Client ID/Secret; redeploy after changing env vars)`);

    // Up to 3 pages (150 releases)
    const items = [];
    for (let offset = 0; offset < 150; offset += 50) {
      const q = `artists/${ARTIST}/albums?include_groups=album,single,appears_on&limit=50&offset=${offset}` + (MARKET ? `&market=${MARKET}` : "");
      const r = await fetch("https://api.spotify.com/v1/" + q, { headers: { Authorization: "Bearer " + tok.access_token } });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(`Spotify albums HTTP ${r.status}: ${j?.error?.message || "unknown"} (artist id ${ARTIST})`);
      const page = j.items || [];
      items.push(...page);
      if (page.length < 50) break;
    }
    out.debug.spotifyItemsFromApi = items.length;

    const seen = new Set();
    const releases = items
      .filter(a => a.album_type !== "compilation")
      .filter(a => !seen.has(a.id) && seen.add(a.id))
      .map(a => ({
        title: a.name,
        year: +(a.release_date || "0").slice(0, 4),
        date: a.release_date || "",
        url: a.external_urls?.spotify,
        cover: a.images?.[0]?.url,
        others: (a.artists || []).filter(x => x.id !== ARTIST && x.name !== "Various Artists")
      }))
      .sort((a, b) => b.date.localeCompare(a.date));

    // Collaborators = names straight from the release's artist credits. No extra API call, no photos.
    const byId = new Map();
    releases.forEach(r => r.others.forEach(o => {
      if (!byId.has(o.id)) byId.set(o.id, { artist: o.name, url: o.external_urls?.spotify, title: r.title });
    }));
    const collabs = [...byId.values()];

    out.debug.spotifyReleases = releases.length;
    out.debug.spotifyCollabs = collabs.length;
    out.spotify = {
      releases: releases.map(r => ({ title: r.title, year: r.year, url: r.url, cover: r.cover, with: r.others.map(x => x.name) })),
      collabs
    };
  } catch (e) { out.errors.spotify = String(e.message || e); }

  // Never cache a broken response
  const failed = !out.youtube || !out.spotify || Object.keys(out.errors).length > 0;
  res.setHeader("Cache-Control", failed ? "no-store" : "s-maxage=300, stale-while-revalidate=600");
  res.status(200).json(out);
};
