#!/usr/bin/env python3
"""Builds names-en.json (English names of Japanese stations and lines).

  python3 tools/build-names.py stations.tsv tools/stations-extra.tsv lines.json
stations.tsv        from tools/fetch-stations.mjs (OpenStreetMap, © OpenStreetMap contributors, ODbL)
stations-extra.tsv  working stations without an English name in OpenStreetMap, each with the page it was checked on
lines.json          https://github.com/piuccio/open-data-jp-railway-lines (MIT)
Overpass answers work too:
  stations  [out:csv(name,"name:en",railway,::lat,::lon;true;"\\t")]; nwr["railway"~"^(station|halt)$"]["name"](south,west,north,east); out center;
  lines     [out:csv(name,"name:en",route;true;"\\t")]; relation["type"="route"]["route"~"^(train|subway|light_rail|monorail|tram)$"]["name:en"](…); out;
A name with two different English readings keeps a position for each, so the app can tell them apart.
"""
import collections, csv, json, re, sys, unicodedata

def plain(s):      # no macrons, like most signs and the ODPT titles
    s = ''.join(c for c in unicodedata.normalize('NFD', s.replace('\u200b', '').replace('\uff65', '·').replace('（', ' (').replace('）', ')')) if not unicodedata.combining(c))
    return re.sub(r'\s+', ' ', re.sub(r"\s*\b[Ss]tation\b\s*$", '', unicodedata.normalize('NFC', s))).strip()
key = lambda s: re.sub(r'[^a-z0-9]', '', s.lower())
ja = re.compile(r'[\u3040-\u30ff\u3400-\u9fff]')
# "名鉄犬山線" = "Meitetsu Inuyama Line": timetables leave the operator out, so the name is also kept without it
OPS = [('名鉄', 'Meitetsu'), ('西鉄', 'Nishitetsu'), ('阪急', 'Hankyu'), ('阪神', 'Hanshin'), ('京阪', 'Keihan'), ('南海', 'Nankai'), ('近鉄', 'Kintetsu'), ('東武', 'Tobu'), ('西武', 'Seibu'), ('京成', 'Keisei'),
       ('京王', 'Keio'), ('小田急', 'Odakyu'), ('東急', 'Tokyu'), ('京急', 'Keikyu'), ('相鉄', 'Sagami Railway'), ('東京メトロ', 'Tokyo Metro'), ('都営地下鉄', 'Toei'), ('大阪市高速電気軌道', 'Osaka Metro'), ('神戸電鉄', 'Shintetsu'),
       ('.*?(?:市営地下鉄|鉄道|鐵道|電鉄|交通|電鐵)', '.*?(?:Railway|Railroad|Kotsu|Dentetsu)')]

stations, lines = collections.defaultdict(list), collections.defaultdict(collections.Counter)
for path in sys.argv[1:]:
    if path.endswith('.json'):
        for r in json.load(open(path, encoding='utf-8')):
            a, b = r['name_kanji'], re.sub(r'\s*\(.*?\)$', '', plain(r['name_romaji']).replace('\u2013', '-'))
            if not b or a.startswith('東急こどもの国'): continue      # that one carries another operator's name
            lines[a][b] += 1
            for x, y in OPS:
                m = re.match(x, a)
                if m and len(a) - m.end() > 2 and a[m.end():] != '本線': lines[a[m.end():]][re.sub(f'^{y} ', '', b)] += 1; break
        continue
    for r in csv.DictReader(open(path, encoding='utf-8'), delimiter='\t'):
        name, en = (r.get('name') or '').strip(), plain((r.get('name:en') or '').split(';')[0])
        if not name or not en or not ja.search(name) or ja.search(en) or 'TBD' in en: continue
        if 'railway' in r: stations[re.sub(r'(?<=.)駅$', '', name)].append((en, float(r['@lat']), float(r['@lon'])))
        else:
            # "JR東海道本線: 米原 => 神戸" is one direction of a line: keep the line only if both languages can be cut the same way
            a, b = re.split(r'\s*[:：(（]', name)[0].strip(), re.split(r'\s*[:：(（]', en)[0].strip()
            if a and b and not re.search(r'=>|→|⇒|->|~|〜', a + b): lines[a][b] += 1

out = {}
for name, seen in stations.items():
    spell = collections.defaultdict(collections.Counter)
    for en, _, _ in seen: spell[key(en)][en] += 1
    best = {k: max(c, key=lambda e: (c[e], sum(x.isupper() for x in e))) for k, c in spell.items()}
    if len(best) == 1: out[name] = next(iter(best.values())); continue
    spots = {}
    for en, lat, lon in seen: spots.setdefault((key(en), round(lat, 1), round(lon, 1)), [best[key(en)], round(lat, 2), round(lon, 2)])
    out[name] = sorted(spots.values())
json.dump({'source': 'Stations: © OpenStreetMap contributors, ODbL 1.0 (name:en). Lines: open-data-jp-railway-lines, MIT.', 'stations': dict(sorted(out.items())),
           'lines': {k: c.most_common(1)[0][0] for k, c in sorted(lines.items()) if len({key(x) for x in c}) == 1}},
          open('names-en.json', 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
print(len(out), 'stations,', sum(isinstance(v, list) for v in out.values()), 'with two readings,', len(lines), 'lines')
