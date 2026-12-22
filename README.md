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
| **Japan train timetables, platforms, live delays, service status** | **ODPT (Open Data for Public Transportation)** | **Yes, your own free key** (optional) |
| **Train journey planning (trains, subways, transfers)** | **Google Routes API** (`computeRoutes`, transit) | **Yes, your own Google Cloud key with billing** (optional) |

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
- **Journey planning:** not from ODPT. See "Train journeys (Google Routes API)" below.

## Train journeys (Google Routes API): setup

Footpath plans journeys **by train, subway and tram only**, with walking to, between and from stations. Without a
Google key there is no journey planning at all; walking routes and ODPT departures work without it.

1. Go to **https://console.cloud.google.com/** and create a project (or use one you have).
2. Add a **billing account** to the project. Google requires this for the Routes API, even within the free monthly
   usage. Transit requests are billed per request after that; check Google's current pricing page.
3. Under **APIs & Services → Library**, enable **Routes API**.
4. Under **APIs & Services → Credentials**, create an **API key**, then restrict it:
   - **Application restriction → Websites:** `https://kbf-1.github.io/*` (the iPhone app loads the same site, so one
     key works for both).
   - **API restriction:** Routes API only.
5. In Footpath, open **map layers → 🚆 Train journeys (Google Routes API)**, paste the key, and tap **Test & save**.
   Footpath sends one real transit request to check it.
6. Open any place and tap **🚆 By train**.

The key is stored only on your device (localStorage) and sent only to `routes.googleapis.com`. **Never commit it to
this public repository.** The website restriction stops other sites from using it if it leaks.

**How routes are checked:**
- Footpath asks Google for `TRAIN`, `SUBWAY` and `LIGHT_RAIL`. Google treats that only as a preference and can
  still return buses, so every step of every returned route is checked as well.
- A route is **rejected** if any step uses a bus (`BUS`, `INTERCITY_BUS`, `TROLLEYBUS`, `SHARE_TAXI`) or any other
  non-rail vehicle (ferry, cable car, gondola, unknown). Accepted vehicles: rail, heavy rail, commuter,
  high-speed and long-distance trains, subway, metro, monorail, tram, funicular.
- The list says how many routes were hidden and why. If every route Google returned used a bus, Footpath shows that
  instead of a route.

**What you see:** leave and arrive times, the number of transfers, and walking distance. Each train shows line,
direction, departure and arrival stations and times, number of stops, roughly how often it runs, and the operator.
Each transfer shows its walk and the wait until the next train. "Walk to the station" starts a Footpath walking route
to the first station.

**Labels and limits:**
- Times are Google's **scheduled** times, shown in the station's local time zone. Live delays aren't included. If a
  time is missing, it shows "time not given". "Leave" and "arrive" add Google's own walking time to the first and
  last train.
- Platforms are **not** in the Routes API, so each train says "Platform: not provided by Google". In Tokyo, ODPT can
  show platforms on the station departures screen.
- **Japan coverage is not confirmed.** Developers have reported that Google's older Directions API returns no transit
  routes in Japan, even when the Google Maps app shows them. It hasn't been checked with a real key whether the Routes
  API behaves the same. If Google returns nothing, Footpath says so plainly ("Google found no public transport
  route…") and invents no alternative.
- ODPT stays optional and separate. If an ODPT key is saved, the train list also offers "Live departures near me
  (ODPT)".

## Experimental: Transit API (api.transit.ls8h.com)

On **By train**, set **Source** to "Transit API (experimental, Japan)". It needs no key.

- **What it is:** an unofficial, free, read-only journey planner for Japan. Docs: https://api.transit.ls8h.com/
  (OpenAPI: `/api/openapi.json`). Footpath only uses `GET /api/v1/plan`.
- **Terms** (https://transit.ls8h.com/terms):
  - Free, no login.
  - No excessive requests.
  - Don't present it as official.
  - Apps should say it's unofficial and unguaranteed.
  - The service can change or stop without notice.

  Footpath shows that warning on every result.
- **Data:** 1,095 timetable feeds, including Tokyo Metro, Toei, JR East/Central/West, Osaka Metro, Hankyu, Hanshin,
  Keihan, Kintetsu, Nankai, Kyoto Subway, Randen and Eizan. Its JR data comes from public timetables that the
  operator converts itself, not from JR. Its own statement says the legal position may be disputed.
- **What it doesn't give:** live data, delays, platforms or station coordinates. Footpath labels all times as
  scheduled. "Walk to the station" is unavailable for this source.
- **Trains only:**
  - Footpath requests `avoidModes=bus,ferry,air`. It doesn't use `allowModes=rail`, because that also removes
    subways.
  - Every leg is checked as well. A bus or any other non-rail leg rejects the whole journey.
- **Status:** experimental until reliability and permission for public use are confirmed. ODPT stays a separate
  provider.

## Permissions

| Permission | Why | Web app | Native app |
|---|---|---|---|
| Location (While Using) | Your position and turn-by-turn guidance | Safari asks | iOS asks; navigation continues with the screen locked (blue location indicator) |
| Motion & Orientation | Compass and heading | Tap the compass button once | Not needed (Core Location heading) |
| Camera | AR arrow view | Safari asks | iOS asks |
| Notifications | Turn alerts while locked | Not available | Asked when you start the first walk |
| Live Activities | Lock Screen and Dynamic Island | Not available | On by default (Settings › Footpath) |

## Tests

- `node --test tests/odpt.test.js tests/trains.test.js` runs the ODPT client and train journey planner unit tests,
  using sample responses in ODPT's and Google's documented formats. The train tests include bus, ferry and
  walk-only rejection, missing times, and error handling.
- `cd ios/FootpathKit && swift test` runs the native navigation engine tests (macOS with Xcode).
- GitHub Actions (`.github/workflows/ios.yml`) runs both on every change to the native or transit code. It also
  builds the iPhone app, the Live Activity widget and the Watch app for the simulator.

## Run the web app on a computer
Run `python3 -m http.server 8000` in this folder, then open http://localhost:8000. GPS works on localhost.

## Known limits of the web app
- iOS pauses web apps when the screen locks, so GPS and voice stop until you come back. The native app fixes this.
- Safari web apps can't vibrate or show Live Activities.
- Route quality depends on OpenStreetMap data.
