// node --test tests/trains.test.js – fixtures follow the Google Routes API v2 computeRoutes response format.
const test = require('node:test');
const assert = require('node:assert');
const Trains = require('../trains.js');

const walk = (sec, m, a, b) => ({travelMode: 'WALK', staticDuration: sec + 's', distanceMeters: m,
  startLocation: {latLng: {latitude: a[1], longitude: a[0]}}, endLocation: {latLng: {latitude: b[1], longitude: b[0]}}});
const ride = (type, name, short, from, to, dep, arr, extra = {}) => ({
  travelMode: 'TRANSIT', staticDuration: ((new Date(arr) - new Date(dep)) / 1000) + 's', distanceMeters: 3000,
  transitDetails: {
    stopDetails: {departureStop: {name: from, location: {latLng: {latitude: 35.6, longitude: 139.7}}}, departureTime: dep,
                  arrivalStop: {name: to, location: {latLng: {latitude: 35.67, longitude: 139.76}}}, arrivalTime: arr},
    localizedValues: {departureTime: {time: {text: new Date(dep).toLocaleTimeString('en-GB', {hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Tokyo'})}, timeZone: 'Asia/Tokyo'},
                      arrivalTime: {time: {text: new Date(arr).toLocaleTimeString('en-GB', {hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Tokyo'})}, timeZone: 'Asia/Tokyo'}},
    headsign: 'Asakusa', stopCount: 7, headway: '180s',
    transitLine: {name, nameShort: short, color: '#ff9500', textColor: '#000000', agencies: [{name: 'Tokyo Metro'}],
                  vehicle: {name: {text: 'Subway'}, type}}, ...extra}
});
const P = [[139.70, 35.658], [139.701, 35.659], [139.763, 35.671], [139.764, 35.672], [139.767, 35.681], [139.768, 35.682]];

const trainRoute = {duration: '1500s', distanceMeters: 8000, polyline: {encodedPolyline: 'abc'}, legs: [{steps: [
  walk(120, 150, P[0], P[1]), walk(60, 60, P[1], P[1]),
  ride('SUBWAY', 'Ginza Line', 'G', 'Shibuya', 'Ginza', '2026-12-21T00:05:00Z', '2026-12-21T00:21:00Z'),
  walk(240, 300, P[2], P[3]),
  ride('HEAVY_RAIL', 'Yamanote Line', 'JY', 'Yurakucho', 'Tokyo', '2026-12-21T00:28:00Z', '2026-12-21T00:31:00Z'),
  walk(180, 200, P[4], P[5])]}]};
const busRoute = {duration: '1300s', legs: [{steps: [walk(60, 50, P[0], P[1]),
  ride('BUS', 'Toei Bus 01', '都01', 'Shibuya Sta.', 'Shimbashi', '2026-12-21T00:03:00Z', '2026-12-21T00:20:00Z'),
  ride('SUBWAY', 'Ginza Line', 'G', 'Shimbashi', 'Ginza', '2026-12-21T00:24:00Z', '2026-12-21T00:26:00Z')]}]};
const ferryRoute = {legs: [{steps: [ride('FERRY', 'Water bus', '', 'Hinode', 'Asakusa', '2026-12-21T00:10:00Z', '2026-12-21T00:50:00Z')]}]};
const walkRoute = {legs: [{steps: [walk(900, 1100, P[0], P[5])]}]};

function fakeFetch(status, body, seen) {
  return async (url, init) => { if (seen) seen.push({url, init}); return {ok: status >= 200 && status < 300, status, json: async () => body}; };
}

test('needs a key', () => {
  assert.throws(() => Trains.create({}), e => e.kind === 'nokey');
});

test('request asks Google for trains, subways and light rail only, with a field mask and the key header', async () => {
  const seen = [];
  await Trains.create({key: 'K', fetch: fakeFetch(200, {routes: []}, seen)}).plan([139.70, 35.658], [139.767, 35.681]);
  const {url, init} = seen[0], body = JSON.parse(init.body);
  assert.strictEqual(url, 'https://routes.googleapis.com/directions/v2:computeRoutes');
  assert.strictEqual(init.method, 'POST');
  assert.strictEqual(init.headers['X-Goog-Api-Key'], 'K');
  assert.match(init.headers['X-Goog-FieldMask'], /routes\.legs\.steps\.transitDetails/);
  assert.strictEqual(body.travelMode, 'TRANSIT');
  assert.deepStrictEqual(body.transitPreferences.allowedTravelModes, ['TRAIN', 'SUBWAY', 'LIGHT_RAIL']);
  assert.strictEqual(body.computeAlternativeRoutes, true);
  assert.deepStrictEqual(body.origin.location.latLng, {latitude: 35.658, longitude: 139.70});
  assert.ok(!('departureTime' in body) && !('arrivalTime' in body), 'leave now = no time sent');
});

test('depart-at and arrive-by send RFC3339 times', async () => {
  const seen = [], t = new Date('2026-12-21T09:00:00+09:00');
  const c = Trains.create({key: 'K', fetch: fakeFetch(200, {}, seen)});
  await c.plan(P[0], P[5], {departAt: t}); await c.plan(P[0], P[5], {arriveBy: t, lessWalking: true});
  assert.strictEqual(JSON.parse(seen[0].init.body).departureTime, '2026-12-21T00:00:00.000Z');
  const b = JSON.parse(seen[1].init.body);
  assert.strictEqual(b.arrivalTime, '2026-12-21T00:00:00.000Z');
  assert.strictEqual(b.transitPreferences.routingPreference, 'LESS_WALKING');
});

test('train journey: departure, transfers, walking transfer and arrival times', async () => {
  const r = await Trains.create({key: 'K', fetch: fakeFetch(200, {routes: [trainRoute]})}).plan(P[0], P[5]);
  assert.strictEqual(r.journeys.length, 1);
  const j = r.journeys[0];
  assert.strictEqual(j.trains, 2); assert.strictEqual(j.transfers, 1);
  assert.deepStrictEqual(j.segments.map(s => s.kind + (s.role ? ':' + s.role : '')), ['walk:start', 'train', 'walk:transfer', 'train', 'walk:end']);
  assert.strictEqual(j.segments[0].sec, 180, 'consecutive walking steps merged');
  assert.strictEqual(j.segments[2].fromName, 'Ginza'); assert.strictEqual(j.segments[2].toName, 'Yurakucho');
  const [g, y] = j.segments.filter(s => s.kind === 'train');
  assert.strictEqual(g.depText, '09:05'); assert.strictEqual(g.arrText, '09:21');
  assert.strictEqual(g.line, 'Ginza Line'); assert.strictEqual(g.short, 'G'); assert.strictEqual(g.stops, 7); assert.strictEqual(g.headwaySec, 180);
  assert.strictEqual(y.waitSec, 7 * 60, 'transfer wait from Google times');
  assert.strictEqual(j.timeZone, 'Asia/Tokyo');
  assert.strictEqual(j.leave.toISOString(), '2026-12-21T00:02:00.000Z', 'first train minus 3 min walk');
  assert.strictEqual(j.arrive.toISOString(), '2026-12-21T00:34:00.000Z', 'last train plus 3 min walk');
  assert.strictEqual(j.walkMeters, 710);
});

test('routes with a bus are rejected, as are ferries and walk-only routes', async () => {
  const r = await Trains.create({key: 'K', fetch: fakeFetch(200, {routes: [busRoute, trainRoute, ferryRoute, walkRoute]})}).plan(P[0], P[5]);
  assert.strictEqual(r.returned, 4);
  assert.strictEqual(r.journeys.length, 1);
  assert.ok(r.journeys[0].segments.every(s => s.kind === 'walk' || Trains.RAIL.has(s.vehicle)));
  assert.deepStrictEqual(r.rejected.map(x => x.reason), ['bus', 'not-rail', 'walk-only']);
  assert.strictEqual(r.rejected[0].line, '都01');
});

test('every bus vehicle type is rejected', () => {
  for (const type of ['BUS', 'INTERCITY_BUS', 'TROLLEYBUS', 'SHARE_TAXI']) {
    const j = Trains.parseRoute({legs: [{steps: [ride(type, 'X', 'X', 'a', 'b', '2026-12-21T00:00:00Z', '2026-12-21T00:10:00Z'),
      ride('SUBWAY', 'G', 'G', 'b', 'c', '2026-12-21T00:12:00Z', '2026-12-21T00:20:00Z')]}]});
    assert.strictEqual(j.rejected && j.rejected.reason, 'bus', type);
  }
});

test('missing times stay missing (no guessing)', () => {
  const s = ride('SUBWAY', 'Ginza Line', 'G', 'Shibuya', 'Ginza', null, null);
  delete s.transitDetails.localizedValues;
  const j = Trains.parseRoute({legs: [{steps: [s]}]});
  const t = j.segments[0];
  assert.strictEqual(t.dep, null); assert.strictEqual(t.depText, null); assert.strictEqual(t.arrText, null);
  assert.strictEqual(j.leave, null); assert.strictEqual(j.arrive, null);
});

test('no route: Google answers {} → zero journeys', async () => {
  const r = await Trains.create({key: 'K', fetch: fakeFetch(200, {})}).plan(P[0], P[5]);
  assert.strictEqual(r.returned, 0); assert.strictEqual(r.journeys.length, 0);
});

test('errors are classified', async () => {
  const bad = {error: {code: 400, message: 'API key not valid. Please pass a valid API key.', status: 'INVALID_ARGUMENT',
    details: [{'@type': 'type.googleapis.com/google.rpc.ErrorInfo', reason: 'API_KEY_INVALID'}]}};
  const plan = f => Trains.create({key: 'K', fetch: f}).plan(P[0], P[5]);
  await assert.rejects(plan(fakeFetch(400, bad)), e => e.kind === 'auth' && /not valid/.test(e.message));
  await assert.rejects(plan(fakeFetch(403, {error: {code: 403, message: 'Routes API has not been used in project', status: 'PERMISSION_DENIED'}})), e => e.kind === 'denied');
  await assert.rejects(plan(fakeFetch(429, {})), e => e.kind === 'rate');
  await assert.rejects(plan(fakeFetch(500, {})), e => e.kind === 'http');
  await assert.rejects(plan(async () => { throw new TypeError('Failed to fetch'); }), e => e.kind === 'network');
});
