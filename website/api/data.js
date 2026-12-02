// Vercel serverless function: live YouTube + Spotify data for the Draynova site.
// Keys stay here on the server (set them as Environment Variables, never in index.html).
module.exports = async (req, res) => {
  const { YOUTUBE_API_KEY, SPOTIFY_CLIENT_ID, SPOTIFY_CLIENT_SECRET } = process.env;
  const ARTIST = process.env.SPOTIFY_ARTIST_ID || "36DstD61RzrUwXjMgFJlAy";
  const HANDLE = process.env.YOUTUBE_HANDLE || "draynova";
  const out = { updated: new Date().toISOString(), youtube: null, spotify: null };

  try {
    const r = await fetch(`https://www.googleapis.com/youtube/v3/channels?part=statistics&forHandle=${encodeURIComponent(HANDLE)}&key=${YOUTUBE_API_KEY}`);
    const s = (await r.json()).items?.[0]?.statistics;
    if (s) out.youtube = { subscribers: +s.subscriberCount, videos: +s.videoCount };
  } catch (e) {}

  try {
    const tok = await (await fetch("https://accounts.spotify.com/api/token", {
      method: "POST",
      headers: { Authorization: "Basic " + Buffer.from(`${SPOTIFY_CLIENT_ID}:${SPOTIFY_CLIENT_SECRET}`).toString("base64"), "Content-Type": "application/x-www-form-urlencoded" },
      body: "grant_type=client_credentials"
    })).json();
    const api = p => fetch("https://api.spotify.com/v1/" + p, { headers: { Authorization: "Bearer " + tok.access_token } }).then(r => r.json());

    const albums = (await api(`artists/${ARTIST}/albums?include_groups=album,single,appears_on&market=US&limit=50`)).items || [];
    const releases = albums.map(a => ({
      title: a.name,
      year: +a.release_date.slice(0, 4),
      date: a.release_date,
      url: a.external_urls?.spotify,
      cover: a.images?.[0]?.url,
      with: a.artists.filter(x => x.id !== ARTIST && x.name !== "Various Artists").map(x => x.name),
      withIds: a.artists.filter(x => x.id !== ARTIST && x.name !== "Various Artists").map(x => x.id)
    })).sort((a, b) => b.date.localeCompare(a.date));

    const ids = [...new Set(releases.flatMap(r => r.withIds))].slice(0, 50);
    const people = ids.length ? (await api("artists?ids=" + ids.join(","))).artists || [] : [];
    const collabs = people.filter(Boolean).map(p => {
      const rel = releases.find(r => r.withIds.includes(p.id));
      return { artist: p.name, photo: p.images?.[0]?.url, url: p.external_urls?.spotify, title: rel?.title };
    });
    out.spotify = { releases: releases.map(({ withIds, date, ...r }) => r), collabs };
  } catch (e) {}

  res.setHeader("Cache-Control", "s-maxage=600, stale-while-revalidate=3600");
  res.status(200).json(out);
};
