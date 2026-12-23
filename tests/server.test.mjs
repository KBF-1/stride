// The API server: keys stay inside it, only rail data gets through, buses are never requested.
import test from 'node:test';
import assert from 'node:assert';
import {createRequire} from 'node:module';
import {handle, clearMemory} from '../server/worker.js';
const Ls8h = createRequire(import.meta.url)('../ls8h.js');
const SITE = 'https://kbf-1.github.io', KEY = 'test-odpt-value', GKEY = 'test-google-value';
const env = {ODPT_KEY: KEY, GOOGLE_ROUTES_KEY: GKEY};
const run = async (path, {status = 200, body = '[]', e = env, method = 'GET', data, origin = SITE, seen = []} = {}) => {
  clearMemory();
  const r = await handle(new Request('https://api.example' + path, {method, body: data && JSON.stringify(data), headers: origin ? {Origin: origin} : {}}), e,
    async (url, init) => { seen.push({url, init}); return new Response(body, {status}); });
  const text = await r.text(); assert.ok(!text.includes(KEY) && !text.includes(GKEY), 'no key in any answer');
  assert.ok(![...r.headers].flat().join().includes(KEY));
  return {status: r.status, text, headers: r.headers, seen};
};
test('adds the ODPT key on the server only', async () => {
  const r = await run('/odpt/odpt:Train?odpt:railway=odpt.Railway:Toei.Oedo');
  assert.strictEqual(r.status, 200); assert.strictEqual(r.headers.get('access-control-allow-origin'), SITE);
  assert.strictEqual(r.seen[0].url, 'https://api.odpt.org/api/v4/odpt:Train?odpt:railway=odpt.Railway%3AToei.Oedo&acl:consumerKey=' + KEY);
});
test('station positions are given for one line at a time, never the whole dataset', async () => {
  const r = await run('/odpt/odpt:Station?odpt:railway=odpt.Railway:Toei.Oedo');
  assert.strictEqual(r.status, 200); assert.match(r.seen[0].url, /odpt:Station\?odpt:railway=odpt\.Railway%3AToei\.Oedo&/);
  assert.strictEqual((await run('/odpt/odpt:Station')).status, 400);
});
test('upstream errors are reduced to a code, even if they echo the key', async () => {
  const r = await run('/odpt/odpt:Operator', {status: 403, body: 'Invalid ' + KEY});
  assert.deepStrictEqual([r.status, r.text], [502, '{"error":"upstream_auth"}']);
  assert.strictEqual((await run('/odpt/odpt:Operator', {status: 500, body: KEY})).text, '{"error":"upstream_error"}');
});
test('buses, unknown types, missing or odd parameters are refused before ODPT is called', async () => {
  for (const [p, s] of [['/odpt/odpt:Bus', 404], ['/odpt/odpt:BusTimetable', 404], ['/odpt/constructor', 404], ['/odpt/..%2F..%2Fx', 404], ['/odpt/%', 400], ['/odpt/odpt:Train', 400],
    ['/odpt/odpt:Train?odpt:railway=a%26acl:consumerKey=x', 400], ['/odpt/places/odpt:Station?lat=35&lon=139&radius=99999', 400]]) {
    const r = await run(p); assert.strictEqual(r.status, s, p); assert.strictEqual(r.seen.length, 0, p);
  }
});
test('other sites are refused; health shows only which keys exist', async () => {
  for (const origin of ['https://evil.example', null]) assert.strictEqual((await run('/odpt/odpt:Operator', {origin})).status, 403);
  assert.deepStrictEqual(JSON.parse((await run('/health')).text), {service: 'footpath', odpt: true, odptChallenge: false, google: true});
});
test('missing keys and rate limits', async () => {
  assert.strictEqual((await run('/odpt/odpt:Operator', {e: {}})).text, '{"error":"not_configured"}');
  assert.strictEqual((await run('/odpt/odpt:Operator?base=challenge')).text, '{"error":"not_configured"}');
  assert.strictEqual((await run('/odpt/odpt:Operator', {e: {...env, LIMITER: {limit: async () => ({success: false})}}})).status, 429);
});
test('Google request is built on the server and never asks for buses', async () => {
  const r = await run('/google/transit', {method: 'POST', body: '{}', data: {from: [139.7, 35.6], to: [139.8, 35.7], arriveBy: '2026-12-21T00:00:00Z', transitPreferences: {allowedTravelModes: ['BUS']}}});
  const {url, init} = r.seen[0], b = JSON.parse(init.body);
  assert.strictEqual(url, 'https://routes.googleapis.com/directions/v2:computeRoutes'); assert.strictEqual(init.headers['X-Goog-Api-Key'], GKEY);
  assert.deepStrictEqual(b.transitPreferences.allowedTravelModes, ['TRAIN', 'SUBWAY', 'LIGHT_RAIL']); assert.strictEqual(b.arrivalTime, '2026-12-21T00:00:00.000Z');
  assert.strictEqual((await run('/google/transit', {method: 'POST', data: {from: ['x', 1], to: [1, 2]}})).status, 400);
  assert.strictEqual((await run('/google/transit', {method: 'POST', data: {from: [1, 1], to: [1, 2]}, status: 400, body: 'API_KEY_INVALID'})).text, '{"error":"upstream_auth"}');
});
const leg = (mode, tripId) => ({kind: 'transit', mode, routeName: 'X', tripId, from: {id: 'odpt-toei-part-01:odpt.Station:Toei.Asakusa.Asakusabashi', name: 'a'}, to: {id: 'z', name: 'b'}, departureSecs: 37800, arrivalSecs: 38000});
const parse = l => Ls8h.parseJourney({departureSecs: 37800, arrivalSecs: 38000, legs: l}, {date: '20261223', timezone: 'Asia/Tokyo'});
test('Transit API: exact ODPT ids are used, scraped ids are not, buses reject the journey', () => {
  const t = parse([leg('subway', 'odpt-toei-part-01:odpt.TrainTimetable:Toei.Asakusa.939N.Weekday')]).segments[0];
  assert.deepStrictEqual(t.odpt, {railway: 'odpt.Railway:Toei.Asakusa', number: '939N', station: 'odpt.Station:Toei.Asakusa.Asakusabashi'});
  assert.strictEqual(t.dep.toISOString(), '2026-12-23T01:30:00.000Z');
  assert.strictEqual(parse([leg('rail', 'scrape-jreast-chuo-rapid:chuo-rapid-weekday-980T-34200')]).segments[0].odpt, null);
  assert.strictEqual(parse([leg('subway', 'x'), leg('bus', 'y')]).rejected.reason, 'bus');
});
