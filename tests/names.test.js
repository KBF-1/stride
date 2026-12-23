// Unit tests for names.js: published English names only, never a guess. Run: node --test tests/
const test = require('node:test');
const assert = require('node:assert');
const Names = require('../names.js');
const DATA = {stations: {'大崎': 'Osaki', '東京': 'Tokyo', '京都': 'Kyoto', '小田原': 'Odawara', '南栗橋': 'Minami-Kurihashi', '日本橋': [['Nihombashi', 35.68, 139.77], ['Nippombashi', 34.67, 135.51]]},
  lines: {}};
const n = Names.create(DATA), TOKYO = [139.76, 35.68], OSAKA = [135.5, 34.7];

test('stations: published names, names already in the timetable, and Japanese kept when nothing is published', () => {
  assert.strictEqual(n.station('大崎'), 'Osaki');
  assert.strictEqual(n.station('渋谷 Shibuya'), 'Shibuya');
  assert.strictEqual(n.station('MinamiKurihashi'), 'Minami-Kurihashi');
  assert.strictEqual(n.station('架空駅前'), null);
});
test('one kanji name with two readings is decided by place or id, and left alone if unclear', () => {
  assert.strictEqual(n.station('日本橋', {near: [TOKYO]}), 'Nihombashi');
  assert.strictEqual(n.station('日本橋', {near: [OSAKA]}), 'Nippombashi');
  assert.strictEqual(n.station('日本橋', {near: [TOKYO, OSAKA]}), null);
  assert.strictEqual(n.station('日本橋', {near: [TOKYO, OSAKA], tail: 'Nihombashi'}), 'Nihombashi');
  assert.strictEqual(n.station('日本橋'), null);
});
test('destinations: train type, train number and 行 are separated from the station', () => {
  assert.deepStrictEqual(n.headsign('のぞみ254号 東京'), {train: 'Nozomi 254', kind: null, to: 'Tokyo', ja: '東京'});
  assert.deepStrictEqual(n.headsign('特急 はるか22号 京都'), {train: 'Haruka 22', kind: 'Limited Express', to: 'Kyoto', ja: '京都'});
  assert.strictEqual(n.headsign('特別快速 小田原').to, 'Odawara');
  assert.strictEqual(n.headsign('Kuki行').to, 'Kuki');
  assert.strictEqual(n.headsign('(Fライナー F-Liner) 元町・中華街 Motomachi-Chūkagai').to, 'Motomachi-Chukagai');
  assert.deepStrictEqual(n.headsign('普通 架空'), {train: null, kind: 'Local', to: null, ja: '架空'});
  assert.deepStrictEqual(n.headsign('みやこ路快速 京都'), {train: null, kind: 'Miyakoji Rapid', to: 'Kyoto', ja: '京都'});
});
test('lines: all parts need a published name', () => {
  assert.strictEqual(n.line('御堂筋線'), 'Midosuji Line');
  assert.strictEqual(n.line('難波線・奈良線'), 'Namba Line / Nara Line');
  assert.strictEqual(n.line('難波線・架空線'), null);
  assert.strictEqual(n.line('東海道本線（JR京都線・神戸線・琵琶湖線）'), 'JR Kyoto Line / JR Kobe Line / Biwako Line');
  assert.strictEqual(n.line('空港線'), null);
});
const seg = o => ({kind: 'train', line: '山手線（内回り）', short: '普通', headsign: '普通 大崎', from: '渋谷', to: '大崎', fromId: 'scrape-jreast-yamanote:odpt.Station:JR-East.Yamanote.Shibuya', toId: 'scrape-jreast-yamanote:odpt.Station:JR-East.Yamanote.Osaki', ...o});
test('the published names file covers stations and lines all over Japan', () => {
  const n = Names.create(JSON.parse(require('node:fs').readFileSync(require('node:path').join(__dirname, '../names-en.json'), 'utf8')));
  for (const [ja, en] of Object.entries({'博多': 'Hakata', '名古屋': 'Nagoya', '広島': 'Hiroshima', '札幌': 'Sapporo', '那覇空港': 'Naha Airport', '松山': 'Matsuyama', '金沢': 'Kanazawa', '吉良吉田': 'Kira Yoshida', '三国ヶ丘': 'Mikunigaoka'})) assert.strictEqual(n.station(ja), en);
  assert.strictEqual(n.station('日本橋', {near: [[135.50, 34.66]]}), 'Nippombashi'); assert.strictEqual(n.station('日本橋'), null);
  for (const [ja, en] of Object.entries({'犬山線': 'Inuyama Line', '天神大牟田線・太宰府線': 'Tenjin Omuta Line / Dazaifu Line', '函館本線・室蘭本線（函館〜長万部〜東室蘭）': 'Hakodate Main Line / Muroran Main Line', '奥羽本線（大曲方面）・奥羽本線（福島〜秋田）（上り）': 'Ou Main Line', '仙石線（下り）': 'Senseki Line'})) assert.strictEqual(n.line(ja), en);
});
test('ODPT titles come first; the Japanese fields are not changed', async () => {
  const s = seg(), w = {kind: 'walk'}, odpt = {railways: async () => ({data: [{id: 'odpt.Railway:JR-East.Yamanote', title: {en: 'Yamanote Line'}, code: 'JY'}]}),
    lineStations: async () => ({data: [{id: 'odpt.Station:JR-East.Yamanote.Shibuya', title: {ja: '渋谷', en: 'Shibuya'}}]})};
  await Names.enrich([{segments: [w, s]}], {names: n, odpt});
  assert.deepStrictEqual(s.en, {line: 'Yamanote Line (Inner Loop)', code: 'JY', type: 'Local', train: null, from: 'Shibuya', to: 'Osaki', dest: 'Osaki', destJa: '大崎', odpt: true});
  assert.strictEqual(w.enTo, 'Shibuya'); assert.strictEqual(s.from, '渋谷');
});
test('works without ODPT, and does not wait for a slow one', async () => {
  const s = seg(), slow = () => new Promise(() => {}), t = Date.now();
  await Names.enrich([{segments: [s]}], {names: n, odpt: {railways: slow, lineStations: slow}, waitMs: 30});
  assert.ok(Date.now() - t < 1000); assert.strictEqual(s.en.to, 'Osaki'); assert.strictEqual(s.en.line, null);
  assert.strictEqual(s.en.from, 'Shibuya');      // from the id, which is "…Yamanote.Shibuya"
});
