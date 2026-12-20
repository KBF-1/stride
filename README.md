# Footpath: walking navigation for iPhone

Live web app: https://kbf-1.github.io/stride/

Footpath comes in two forms that share the same code:

1. **Web app (PWA)**: open the link in Safari, then Share → Add to Home Screen. This works today with no setup.
2. **Native iPhone app** in [`ios/`](ios/README.md): the same web app inside a native shell. It adds the
   Lock Screen Live Activity, Dynamic Island, Apple Watch, haptics and turn alerts while the phone is locked.
   It has to be built with Xcode on a Mac. See [ios/README.md](ios/README.md).

## Services and keys

| What | Service | Key needed? |
|---|---|---|
| Map tiles, 3D buildings, light/dark/minimal styles | OpenFreeMap (OpenStreetMap data) + MapLibre GL (bundled) | No |
| Satellite imagery | Esri World Imagery | No |
| Walking routes, turn instructions, elevation | Valhalla `pedestrian` (FOSSGIS server); fallback OSRM foot | No |
| Search | Photon (Komoot) | No |
| Nearby places, shade/trees, fountains, station exits | Overpass API (OpenStreetMap) | No |
| Weather and heat warnings | Open-Meteo | No |
| **Japan train timetables, platforms, live delays, service status** | **ODPT (Open Data for Public Transportation)** | **Yes, your own free key** |

The community servers are free and have fair-use limits, so they can sometimes be slow or busy.

## Japan transit data (ODPT): setup

Footpath shows Japanese train data only from ODPT. Without a key it shows **no** train times, so nothing is ever guessed.

1. Register as a developer at **https://developer.odpt.org/**. It's free, but approval can take a few days.
2. Once approved, copy your **consumer key** (`acl:consumerKey`) from the developer site.
3. In Footpath, open **map layers → 🚆 Japan transit data (ODPT)**, paste the key, choose the API, and tap **Test & save**.
   - **Standard** (`api.odpt.org`): Tokyo Metro, Toei and the other operators in the public ODPT API.
   - **Challenge** (`api-challenge.odpt.org`): extra operators published for the ODPT Challenge. It needs that
     programme's own key.
4. On the home screen, tap **🚆 Departures**, or say "next train" to the voice assistant.

The key is stored only in this browser or app (localStorage) and sent only to ODPT. **Never commit it to this
repository.** The repository is public. Remove the key in the same screen with **Remove key**.

**What you get, where the operator publishes it in ODPT:**
- Stations within 1 km, with English and Japanese names, station numbers and official line colours
- Next departures per direction from the published timetable: train type, destination, platform and car count
  (if present), and the last train
- Live delay per train and its current position, matched by train number, from `odpt:Train`
- Service status text from the operator, from `odpt:TrainInformation`
- A countdown that refreshes every 60 s, and a "Walk to station" button

**How the data is labelled:**
- Timetable times are always labelled *Scheduled*, with the timetable used (Weekday / Saturday / Sunday-holiday).
- Live values say *(live)* and show the provider's timestamp. All times are Japan time (JST).
- ODPT has no public-holiday calendar. On a Japanese national holiday, turn on **"Today is a Japanese public
  holiday"** to switch to the holiday timetable.
- Offline, Footpath shows the last saved timetable marked **"Offline – saved … timetable. Not live."** It shows no
  delays or status in that case.
- A missing value shows as "Platform not in data" or "This operator publishes no live train positions…". It is never
  filled in.

**Not covered:**
- **Most JR lines and Osaka/Kyoto railways:** not in the standard ODPT API.
- **Crowding, closures and indoor station maps:** ODPT doesn't provide these.
- **Journey planning** (which train to take, transfers): this needs a journey-planner API (paid key). It isn't built.

## Permissions

| Permission | Why | Web app | Native app |
|---|---|---|---|
| Location (While Using) | Your position and turn-by-turn guidance | Safari asks | iOS asks; navigation continues with the screen locked (blue location indicator) |
| Motion & Orientation | Compass and heading | Tap the compass button once | Not needed (Core Location heading) |
| Camera | AR arrow view | Safari asks | iOS asks |
| Notifications | Turn alerts while locked | Not available | Asked when you start the first walk |
| Live Activities | Lock Screen and Dynamic Island | Not available | On by default (Settings › Footpath) |

## Tests

- `node --test tests/odpt.test.js` runs the ODPT client unit tests (sample responses in ODPT's documented format).
- `cd ios/FootpathKit && swift test` runs the native navigation engine tests (macOS with Xcode).
- GitHub Actions (`.github/workflows/ios.yml`) runs both on every change to the native or transit code. It also
  builds the iPhone app, the Live Activity widget and the Watch app for the simulator.

## Run the web app on a computer
Run `python3 -m http.server 8000` in this folder, then open http://localhost:8000. GPS works on localhost.

## Known limits of the web app
- iOS pauses web apps when the screen locks, so GPS and voice stop until you come back. The native app fixes this.
- Safari web apps can't vibrate or show Live Activities.
- Route quality depends on OpenStreetMap data.
