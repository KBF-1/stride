// Unit tests for odpt.js. Run: node --test tests/
// Fixtures follow the ODPT API v4 field names; they are test inputs, not data the app ships or shows.
const test = require('node:test');
const assert = require('node:assert');
const ODPT = require('../odpt.js');

const SRV = 'https://api.example';
const ST = 'odpt.Station:TokyoMetro.Ginza.Shibuya', RW = 'odpt.Railway:TokyoMetro.Ginza';
const fixtures = {
  'places/odpt:Station': [{'owl:sameAs': ST, 'dc:title': '渋谷', 'odpt:stationTitle': {ja: '渋谷', en: 'Shibuya'}, 'odpt:stationCode': 'G01',
    'odpt:railway': RW, 'odpt:operator': 'odpt.Operator:TokyoMetro', 'geo:lat': 35.6590, 'geo:long': 139.7016}],
  'odpt:Railway': [{'owl:sameAs': RW, 'dc:title': '銀座線', 'odpt:railwayTitle': {ja: '銀座線', en: 'Ginza Line'}, 'odpt:lineCode': 'G', 'odpt:color': '#FF9500',
    'odpt:stationOrder': [{'odpt:index': 1, 'odpt:station': ST, 'odpt:stationTitle': {ja: '渋谷', en: 'Shibuya'}},
      {'odpt:index': 19, 'odpt:station': 'odpt.Station:TokyoMetro.Ginza.Asakusa', 'odpt:stationTitle': {ja: '浅草', en: 'Asakusa'}}]}],
  'odpt:TrainType': [{'owl:sameAs': 'odpt.TrainType:TokyoMetro.Local', 'dc:title': '各停', 'odpt:trainTypeTitle': {ja: '各停', en: 'Local'}}],
  'odpt:RailDirection': [{'owl:sameAs': 'odpt.RailDirection:TokyoMetro.Asakusa', 'dc:title': '浅草方面', 'odpt:railDirectionTitle': {ja: '浅草方面', en: 'for Asakusa'}}],
  'odpt:StationTimetable': [
    {'owl:sameAs': 'x.Weekday', 'odpt:station': ST, 'odpt:railway': RW, 'odpt:railDirection': 'odpt.RailDirection:TokyoMetro.Asakusa', 'odpt:calendar': 'odpt.Calendar:Weekday',
      'odpt:stationTimetableObject': [
        {'odpt:departureTime': '10:00', 'odpt:trainType': 'odpt.TrainType:TokyoMetro.Local', 'odpt:destinationStation': ['odpt.Station:TokyoMetro.Ginza.Asakusa'], 'odpt:trainNumber': 'A1001', 'odpt:platformNumber': '1'},
        {'odpt:departureTime': '10:03', 'odpt:trainType': 'odpt.TrainType:TokyoMetro.Local', 'odpt:destinationStation': ['odpt.Station:TokyoMetro.Ginza.Asakusa'], 'odpt:trainNumber': 'A1003'},
        {'odpt:departureTime': '00:05', 'odpt:destinationStation': ['odpt.Station:TokyoMetro.Ginza.Asakusa'], 'odpt:isLast': true}]},
    {'owl:sameAs': 'x.Holiday', 'odpt:station': ST, 'odpt:railway': RW, 'odpt:railDirection': 'odpt.RailDirection:TokyoMetro.Asakusa', 'odpt:calendar': 'odpt.Calendar:SaturdayHoliday',
      'odpt:stationTimetableObject': [{'odpt:departureTime': '10:05', 'odpt:destinationStation': ['odpt.Station:TokyoMetro.Ginza.Asakusa']}]}],
  'odpt:Train': [{'odpt:trainNumber': 'A1001', 'odpt:railway': RW, 'odpt:delay': 120, 'odpt:fromStation': 'odpt.Station:TokyoMetro.Ginza.Asakusa', 'dc:date': '2026-12-21T09:58:30+09:00'}],
  'odpt:TrainInformation': [{'odpt:railway': RW, 'odpt:operator': 'odpt.Operator:TokyoMetro', 'odpt:trainInformationText': {ja: '平常どおり運転しています。', en: 'Service is operating normally.'}, 'dc:date': '2026-12-21T09:55:00+09:00'}]
};
function mockFetch(log, overrides = {}) {
  return async url => {
    log.push(url);
    const type = decodeURIComponent(url.split('/odpt/')[1].split('?')[0]);
    if (overrides[type]) return overrides[type]();
    return {ok: true, status: 200, json: async () => fixtures[type] || []};
  };
}
const memStore = () => { const m = new Map(); return {getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, v)}; };
// 2026-12-21 is a Monday; 09:59 JST
const MON_0959 = new Date('2026-12-21T09:59:00+09:00');

test('requires the Footpath server', () => {
  assert.throws(() => ODPT.create({}), e => e.kind === 'noserver');
});

test('asks the Footpath server without any key and parses nearby stations', async () => {
  const log = [];
  const c = ODPT.create({server: SRV, fetch: mockFetch(log), now: () => MON_0959});
  const s = await c.nearbyStations(35.659, 139.7016, 500);
  assert.strictEqual(log[0], SRV + '/odpt/places/odpt:Station?lat=35.659000&lon=139.701600&radius=500');
  assert.deepStrictEqual(s[0].title, {ja: '渋谷', en: 'Shibuya'});
  assert.strictEqual(s[0].code, 'G01');
  assert.strictEqual(s[0].operator, 'odpt.Operator:TokyoMetro');
});

test('challenge base is used when chosen', async () => {
  const log = [];
  const c = ODPT.create({server: SRV, base: 'challenge', fetch: mockFetch(log)});
  await c.query('odpt:Operator');
  assert.strictEqual(log[0], SRV + '/odpt/odpt:Operator?base=challenge');
});

test('weekday departures, platforms, train types, live delay matched by train number', async () => {
  const c = ODPT.create({server: SRV, fetch: mockFetch([]), storage: memStore(), now: () => MON_0959});
  const st = (await c.nearbyStations(35.659, 139.7016))[0];
  const d = await c.departures(st);
  assert.strictEqual(d.calendar.label, 'Weekday');
  assert.strictEqual(d.railway.color, '#FF9500');
  const dir = d.directions[0];
  assert.deepStrictEqual(dir.title, {ja: '浅草方面', en: 'for Asakusa'});
  assert.deepStrictEqual(dir.next.map(n => [n.time, n.inMin]), [['10:00', 1], ['10:03', 4], ['00:05', 846]]);
  assert.strictEqual(dir.next[0].platform, '1');
  assert.strictEqual(dir.next[1].platform, null);                 // not in the data -> null, never guessed
  assert.deepStrictEqual(dir.next[0].type, {ja: '各停', en: 'Local'});
  assert.deepStrictEqual(dir.next[0].destination[0], {ja: '浅草', en: 'Asakusa'});
  assert.strictEqual(dir.next[0].live.delaySec, 120);
  assert.strictEqual(dir.next[1].live, null);                     // no live record -> no live claim
  assert.strictEqual(dir.lastTrain, '00:05');
  assert.strictEqual(dir.next[2].isLast, true);
  assert.strictEqual(d.live.available, true);
  assert.strictEqual(d.live.providerDate, '2026-12-21T09:58:30+09:00');   // ODPT requires showing it
  assert.strictEqual(d.timetable.fromCache, false);
});

test('holiday timetable when the user says today is a holiday, and on Sundays', async () => {
  const c = ODPT.create({server: SRV, fetch: mockFetch([]), now: () => MON_0959});
  const st = (await c.nearbyStations(1, 1))[0];
  const d = await c.departures(st, {holiday: true});
  assert.strictEqual(d.calendar.label, 'Sunday/holiday');
  assert.deepStrictEqual(d.directions[0].next.map(n => n.time), ['10:05']);
  assert.strictEqual(ODPT.calendarsFor(new Date('2026-12-20T12:00:00+09:00')).label, 'Sunday/holiday');
  assert.strictEqual(ODPT.calendarsFor(new Date('2026-12-19T12:00:00+09:00')).label, 'Saturday');
});

test('after midnight counts as the previous service day', () => {
  // Tuesday 00:30 JST belongs to Monday's timetable, 24*60+30 minutes in
  const sd = ODPT.serviceDay(new Date('2026-12-22T00:30:00+09:00'));
  assert.strictEqual(sd.weekday, 'Mon');
  assert.strictEqual(sd.minutes, 24 * 60 + 30);
  assert.strictEqual(ODPT.timeToMin('00:05'), 24 * 60 + 5);
  assert.strictEqual(ODPT.timeToMin('23:59'), 23 * 60 + 59);
});

test('live feed failure is reported, timetable still shown and marked scheduled', async () => {
  const c = ODPT.create({server: SRV, storage: memStore(), now: () => MON_0959,
    fetch: mockFetch([], {'odpt:Train': () => ({ok: false, status: 503})})});
  const st = (await c.nearbyStations(1, 1))[0];
  const d = await c.departures(st);
  assert.strictEqual(d.live.available, false);
  assert.strictEqual(d.live.error.kind, 'http');
  assert.ok(d.directions[0].next.every(n => n.live === null));
});

test('offline: saved timetable is returned and flagged stale', async () => {
  const store = memStore(); let offline = false;
  const base = mockFetch([]);
  const f = async url => { if (offline) throw new TypeError('Failed to fetch'); return base(url); };
  let now = MON_0959;
  const c = ODPT.create({server: SRV, storage: store, fetch: f, now: () => now});
  const st = (await c.nearbyStations(1, 1))[0];
  await c.departures(st);
  offline = true; now = new Date(+MON_0959 + 2 * 864e5);           // cache expired and no network
  const d = await c.departures(st, {live: true});
  assert.strictEqual(d.timetable.stale, true);
  assert.strictEqual(d.timetable.fromCache, true);
  assert.strictEqual(d.live.available, false);
  assert.strictEqual(d.live.error.kind, 'network');
});

test('server errors are distinguished', async () => {
  const q = (status, error) => ODPT.create({server: SRV, fetch: async () => ({ok: false, status, json: async () => ({error})})}).query('odpt:Operator');
  await assert.rejects(q(503, 'not_configured'), e => e.kind === 'nokey');
  await assert.rejects(q(502, 'upstream_auth'), e => e.kind === 'auth');
  await assert.rejects(q(403, 'origin_not_allowed'), e => e.kind === 'origin');
  await assert.rejects(q(429, 'rate_limited'), e => e.kind === 'rate');
  await assert.rejects(q(502, 'upstream_error'), e => e.kind === 'http');
});

const withTrain = (train, now = MON_0959) => ODPT.create({server: SRV, now: () => now,
  fetch: mockFetch([], {'odpt:Train': () => ({ok: true, status: 200, json: async () => train ? [{...fixtures['odpt:Train'][0], ...train}] : []})})});
const REF = {railway: RW, number: 'A1001', station: ST, depText: '10:00'};

test('planned train: exact live match with platform from the timetable', async () => {
  const r = await withTrain({'odpt:fromStation': ST, 'odpt:toStation': 'odpt.Station:TokyoMetro.Ginza.Asakusa'}).trainStatus(REF);
  assert.strictEqual(r.state, 'live'); assert.strictEqual(r.delaySec, 120); assert.strictEqual(r.platform, '1');
  assert.strictEqual(r.from.en, 'Shibuya'); assert.strictEqual(r.to.en, 'Asakusa');
});
test('planned train: the operator’s service alert is passed on, normal service is not an alert', async () => {
  assert.strictEqual((await withTrain(null).trainStatus(REF)).alert, null);
  const c = ODPT.create({server: SRV, now: () => MON_0959, fetch: mockFetch([], {'odpt:TrainInformation': () => ({ok: true, status: 200, json: async () => [{...fixtures['odpt:TrainInformation'][0], 'odpt:trainInformationStatus': {ja: 'ダイヤ乱れ'}}]})})});
  assert.strictEqual((await c.trainStatus(REF)).alert.status.ja, 'ダイヤ乱れ');
});
test('planned train: positions are those of the reported stations, and absent when ODPT publishes none', async () => {
  const at = geo => { const o = {'odpt:Train': () => ({ok: true, status: 200, json: async () => [{...fixtures['odpt:Train'][0], 'dct:valid': '2026-12-21T10:03:00+09:00', 'odpt:fromStation': ST, 'odpt:toStation': 'odpt.Station:TokyoMetro.Ginza.Asakusa'}]}),
    'odpt:Station': () => ({ok: true, status: 200, json: async () => [{'owl:sameAs': ST, ...geo}]})}; return ODPT.create({server: SRV, now: () => MON_0959, fetch: mockFetch([], o)}).trainStatus(REF); };
  const r = await at({'geo:lat': 35.659, 'geo:long': 139.7016});
  assert.deepStrictEqual([r.state, r.fromLL, r.toLL], ['live', [139.7016, 35.659], null]);
  assert.strictEqual((await at({'geo:lat': null, 'geo:long': null})).fromLL, null);
});
test('planned train: nothing is claimed without an exact, fresh match', async () => {
  assert.strictEqual((await withTrain({'odpt:trainNumber': 'OTHER'}).trainStatus(REF)).state, 'not-running');
  assert.strictEqual((await withTrain(null).trainStatus(REF)).state, 'unpublished');
  assert.strictEqual((await withTrain({'dct:valid': '2026-12-21T09:58:45+09:00'}).trainStatus(REF)).state, 'stale');
  assert.strictEqual((await withTrain({'dc:date': '2026-12-21T09:40:00+09:00'}).trainStatus(REF)).state, 'stale');
  assert.strictEqual((await withTrain({}).trainStatus({...REF, number: 'A1003', depText: '10:03'})).platform, null);
  assert.strictEqual((await withTrain({'odpt:delay': undefined}).trainStatus(REF)).delaySec, null);
});
test('departures: expired live data is dropped, a delayed train past its time stays listed', async () => {
  let c = withTrain({'dct:valid': '2026-12-21T09:58:45+09:00'}), st = (await c.nearbyStations(1, 1))[0], d = await c.departures(st);
  assert.strictEqual(d.live.available, false); assert.strictEqual(d.live.stale, true); assert.strictEqual(d.directions[0].next[0].live, null);
  c = withTrain({'dc:date': '2026-12-21T10:01:00+09:00'}, new Date('2026-12-21T10:01:00+09:00'));
  d = await c.departures(st); assert.deepStrictEqual([d.directions[0].next[0].time, d.directions[0].next[0].inMin], ['10:00', -1]);
  c = withTrain({'dc:date': '2026-12-21T10:03:00+09:00'}, new Date('2026-12-21T10:03:00+09:00'));
  d = await c.departures(st); assert.strictEqual(d.directions[0].next[0].time, '10:03');
});

test('service information keeps the provider text and timestamp', async () => {
  const c = ODPT.create({server: SRV, fetch: mockFetch([])});
  const info = await c.trainInformation('odpt.Operator:TokyoMetro');
  assert.strictEqual(info[0].status, null);                       // ODPT omits status when service is normal
  assert.strictEqual(info[0].text.en, 'Service is operating normally.');
  assert.strictEqual(info[0].date, '2026-12-21T09:55:00+09:00');
});

test('titles fall back to Japanese dc:title, then the id', () => {
  assert.deepStrictEqual(ODPT.title({'dc:title': '渋谷'}, 'odpt:stationTitle'), {ja: '渋谷', en: null});
  assert.deepStrictEqual(ODPT.title({'owl:sameAs': 'odpt.Station:Toei.Oedo.Roppongi'}, 'odpt:stationTitle'), {ja: 'Roppongi', en: null});
  assert.strictEqual(ODPT.operatorOf('odpt.Station:Toei.Oedo.Roppongi'), 'odpt.Operator:Toei');
});
