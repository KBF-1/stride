// Unit tests for odpt.js. Run: node --test tests/
// Fixtures follow the ODPT API v4 field names; they are test inputs, not data the app ships or shows.
const test = require('node:test');
const assert = require('node:assert');
const ODPT = require('../odpt.js');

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
    const type = decodeURIComponent(url.split('/api/v4/')[1].split('?')[0]);
    if (overrides[type]) return overrides[type]();
    return {ok: true, status: 200, json: async () => fixtures[type] || []};
  };
}
const memStore = () => { const m = new Map(); return {getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, v)}; };
// 2026-12-21 is a Monday; 09:59 JST
const MON_0959 = new Date('2026-12-21T09:59:00+09:00');

test('requires a key', () => {
  assert.throws(() => ODPT.create({}), e => e.kind === 'nokey');
});

test('sends the consumer key and parses nearby stations', async () => {
  const log = [];
  const c = ODPT.create({key: 'abc 123', fetch: mockFetch(log), now: () => MON_0959});
  const s = await c.nearbyStations(35.659, 139.7016, 500);
  assert.match(log[0], /^https:\/\/api\.odpt\.org\/api\/v4\/places\/odpt:Station\?lat=35\.659000&lon=139\.701600&radius=500&acl:consumerKey=abc%20123$/);
  assert.deepStrictEqual(s[0].title, {ja: '渋谷', en: 'Shibuya'});
  assert.strictEqual(s[0].code, 'G01');
  assert.strictEqual(s[0].operator, 'odpt.Operator:TokyoMetro');
});

test('challenge base is used when chosen', async () => {
  const log = [];
  const c = ODPT.create({key: 'k', base: 'challenge', fetch: mockFetch(log)});
  await c.query('odpt:Operator');
  assert.match(log[0], /^https:\/\/api-challenge\.odpt\.org\/api\/v4\/odpt:Operator\?acl:consumerKey=k$/);
});

test('weekday departures, platforms, train types, live delay matched by train number', async () => {
  const c = ODPT.create({key: 'k', fetch: mockFetch([]), storage: memStore(), now: () => MON_0959});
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
  assert.strictEqual(d.timetable.fromCache, false);
});

test('holiday timetable when the user says today is a holiday, and on Sundays', async () => {
  const c = ODPT.create({key: 'k', fetch: mockFetch([]), now: () => MON_0959});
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
  const c = ODPT.create({key: 'k', storage: memStore(), now: () => MON_0959,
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
  const c = ODPT.create({key: 'k', storage: store, fetch: f, now: () => now});
  const st = (await c.nearbyStations(1, 1))[0];
  await c.departures(st);
  offline = true; now = new Date(+MON_0959 + 2 * 864e5);           // cache expired and no network
  const d = await c.departures(st, {live: true});
  assert.strictEqual(d.timetable.stale, true);
  assert.strictEqual(d.timetable.fromCache, true);
  assert.strictEqual(d.live.available, false);
  assert.strictEqual(d.live.error.kind, 'network');
});

test('auth and rate-limit errors are distinguished', async () => {
  const c = ODPT.create({key: 'bad', fetch: async () => ({ok: false, status: 401})});
  await assert.rejects(c.query('odpt:Operator'), e => e.kind === 'auth');
  const c2 = ODPT.create({key: 'k', fetch: async () => ({ok: false, status: 429})});
  await assert.rejects(c2.query('odpt:Operator'), e => e.kind === 'rate');
});

test('service information keeps the provider text and timestamp', async () => {
  const c = ODPT.create({key: 'k', fetch: mockFetch([])});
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
