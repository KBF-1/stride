// Writes stations.tsv for build-names.py: every station along every railway line in Japan, read from the OpenStreetMap vector tiles
// that the app's map uses (openfreemap.org, © OpenStreetMap contributors, ODbL). Takes about a minute.
//   npm i --no-save @mapbox/vector-tile@2 pbf@4 && node tools/fetch-stations.mjs stations.tsv
import fs from 'node:fs'; import {VectorTile} from '@mapbox/vector-tile'; import Pbf from 'pbf';
const get = async u => { const r = await fetch(u, {signal: AbortSignal.timeout(60000)}); if (!r.ok) throw new Error(`${r.status} ${u}`); return r; }, Z = 12, KINDS = /^(station|halt|subway|light_rail|monorail|tram_stop|funicular)$/;
const url = (await (await get('https://tiles.openfreemap.org/planet')).json()).tiles[0], {lines} = await (await get('https://api.transit.ls8h.com/api/v1/route-map')).json();
const xy = (lon, lat) => { const n = 2 ** Z, s = Math.sin(lat * Math.PI / 180); return `${Math.floor((lon + 180) / 360 * n)},${Math.floor((0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * n)}`; };
const tiles = new Set(), rows = new Set();
for (const l of lines) { const p = l.polyline || []; p.forEach((a, i) => { const b = p[i + 1] || a, n = Math.max(1, Math.ceil(Math.hypot(a.lon - b.lon, a.lat - b.lat) / 0.02));
  for (let k = 0; k <= n; k++) tiles.add(xy(a.lon + (b.lon - a.lon) * k / n, a.lat + (b.lat - a.lat) * k / n)); }); }
const queue = [...tiles]; let failed = 0;
await Promise.all(Array.from({length: 8}, async () => { for (let t; (t = queue.pop());) {
  const [x, y] = t.split(',').map(Number); let b = null;
  for (let n = 0; n < 3 && !b; n++) b = await get(url.replace('{z}', Z).replace('{x}', x).replace('{y}', y)).then(r => r.arrayBuffer()).catch(() => null);
  if (!b) { failed++; continue; }
  const poi = b.byteLength && new VectorTile(new Pbf(new Uint8Array(b))).layers.poi; if (!poi) continue;
  for (let i = 0; i < poi.length; i++) { const f = poi.feature(i), p = f.properties; if (p.class !== 'railway' || !KINDS.test(p.subclass) || !p.name) continue;
    const c = f.toGeoJSON(x, y, Z).geometry.coordinates; rows.add([p.name, p['name:en'] || '', p.subclass, c[1].toFixed(4), c[0].toFixed(4)].map(v => String(v).replace(/[\t\n]/g, ' ')).join('\t')); }
} }));
if (failed) throw new Error(`${failed} of ${tiles.size} tiles could not be read; run it again`);
fs.writeFileSync(process.argv[2], ['name\tname:en\trailway\t@lat\t@lon', ...rows].join('\n') + '\n'); console.log(tiles.size, 'tiles,', rows.size, 'stations');
