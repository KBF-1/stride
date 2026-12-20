# Footpath: walking-only navigation (iPhone web app)

Live: https://kbf-1.github.io/stride/

An installable Safari web app (PWA). It uses real, free, keyless services:

| What | Service |
|---|---|
| Map tiles, 3D buildings, light/dark | OpenFreeMap (OpenStreetMap data) + MapLibre GL (bundled) |
| Walking routes + voice instruction text | Valhalla `pedestrian` profile (FOSSGIS server), fallback: OSRM foot profile |
| Search + reverse geocoding | Photon (Komoot) |
| Nearby places | Overpass API (OpenStreetMap) |
| Voice | iOS built-in speech (Web Speech API) |

## Put it on your iPhone (about 5 minutes, phone only)
Safari only allows GPS on **https** sites, so the files need free hosting. GitHub Pages works from Safari:

1. Save the zip to the Files app and tap it to unzip.
2. In Safari, go to github.com (create a free account if needed) → **+** → **New repository** → name it (e.g. `footpath`) → **Public** → Create.
3. **Add file → Upload files** → choose files → select all 8 unzipped files → **Commit changes**.
4. **Settings → Pages** → Source: *Deploy from a branch* → `main` / `(root)` → Save. Wait about 1 minute.
5. Open `https://YOUR-NAME.github.io/REPO-NAME/` in Safari → Share → **Add to Home Screen**.
6. Open it from the home screen → allow Location. Tap the compass button once and allow Motion & Orientation.

If you see "Location access denied": Settings → Privacy & Security → Location Services → Safari Websites → *While Using*.

## Run on a computer (optional)
`python3 -m http.server 8000` in this folder → http://localhost:8000 (GPS works on localhost).

## How to use
- **Search** at the bottom, tap a chip for **nearby places**, or **long-press the map** to drop a pin.
- **Walk** → route preview (time, distance, arrival) → **Start**.
- During navigation: turn banner, voice prompts (~70 m before and at each turn), live ETA, auto-reroute when you're off route for about 3 GPS fixes, End button. Speaker button mutes voice.
- Compass button: north-up ↔ heading-up (map turns with you). The pill at top-left shows the live compass heading and GPS accuracy.
- Appearance button: Auto / Light / Dark.
- ☆ Save keeps places on this phone (stored locally).

## Known limits
- **Keep the screen on while navigating.** iOS pauses web apps when the screen locks or you switch apps, so GPS and voice stop until you return. The app asks iOS to keep the screen awake, which works on recent iOS versions.
- Turn on the ring/silent switch (or turn off Silent Mode), or voice may be quiet.
- Route quality depends on OpenStreetMap data. Sidewalks and footpaths are preferred where mapped, and the pedestrian profile never uses motorways. The routing, search and Overpass servers are free community servers with fair-use limits, so they can occasionally be slow or busy.
- No offline maps: tiles need a data connection.
