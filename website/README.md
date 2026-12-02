# Draynova website

Files: index.html (site) and api/data.js (live YouTube and Spotify data).

1. YouTube key: console.cloud.google.com, enable "YouTube Data API v3", create an API key.
2. Spotify keys: developer.spotify.com/dashboard, create an app, copy Client ID and Client Secret.
3. Upload this folder to a GitHub repo, then import it on vercel.com.
4. In Vercel, Project Settings, Environment Variables, add:
   YOUTUBE_API_KEY, SPOTIFY_CLIENT_ID, SPOTIFY_CLIENT_SECRET
5. Deploy. Test the data at your-site.vercel.app/api/data
