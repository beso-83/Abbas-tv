# Abbas TV

A lightweight, bilingual (Arabic/English) browser player for user-provided live streams and playlists. Run it from a local web server or static HTTPS host; opening `index.html` directly may limit playlist and media features.

## Features

- M3U/M3U8 import from a file, pasted text, or a URL. Entries support `#EXTINF` metadata, channel logos/groups, HTTP(S) URLs, and URLs with query tokens.
- HLS playback using hls.js when the browser needs it, with native HLS playback available in Safari. Other media works only when the browser supports its codec/container.
- Xtream live-channel import via the provider's `player_api.php`, with credentials sent directly to that provider and not stored by the app.
- Channel context menu for playback, programme-guide information, settings, and timed background recording; a local scheduler accepts durations up to 24 hours.
- Browser MediaRecorder-based recording, process counters, snapshots, HLS quality selection, and embedded subtitle-track controls.
- Retro TV interface, responsive layout, Abbas TV branding, and Arabic/English UI.

## Browser and server limitations

This is a static browser app, not a Windows desktop service. Keep the page open while recording or a scheduled task is running; closing the tab or browser stops it. Browser support determines available recording containers: MP4 or WebM may be available, while real MPEG-TS and MKV output need a native/server-side muxer and are intentionally unavailable here. MediaRecorder capture also depends on the browser, codec, stream CORS policy, and exposed audio/video tracks; it cannot guarantee audio or an undamaged recording for every source.

A browser cannot bypass HTTPS mixed-content rules, CORS, provider authentication, geo/access restrictions, or unsupported codecs. HLS.js and playlist/Xtream API requests require the source server to permit cross-origin access. No open proxy is included: a public proxy would expose users to server-side request forgery and could not safely make arbitrary protected streams playable. Use a trusted, access-controlled backend only for sources you are authorized to access. The app does not bundle channels, credentials, or an EPG feed; a TV guide requires an XMLTV/EPG source.

## Local development

Serve the repository directory with any static web server, for example:

```sh
python3 -m http.server 8000
```

Then open `http://localhost:8000`. HLS playback is vendored locally with the app.

## Windows desktop application

The Electron desktop shell keeps the player in a system tray when the window is closed. Use **Exit** from the tray menu to quit completely. Active page recordings stop only when the application exits.

On Windows x64, build a portable executable:

```sh
npm install
npm run build:win
```

The output is written to `dist/Abbas TV 1.0.0.exe` (name may include architecture or build suffixes). No Node.js installation is required to run the generated executable.

© 2026 Abbas Alzubaidi — Baghdad, Iraq.
