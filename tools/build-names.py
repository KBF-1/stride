#!/usr/bin/env python3
"""Builds names-en.json (English names of Japanese stations and lines) from OpenStreetMap, © OpenStreetMap contributors, ODbL.

Input: tab-separated Overpass answers, given as arguments:
  stations  [out:csv(name,"name:en",railway,::lat,::lon;true;"\\t")]; nwr["railway"~"^(station|halt)$"]["name"](south,west,north,east); out center;
  lines     [out:csv(name,"name:en",route;true;"\\t")]; relation["type"="route"]["route"~"^(train|subway|light_rail|monorail|tram)$"]["name:en"](…); out;
A name with two different English readings keeps a position for each, so the app can tell them apart.
"""
import collections, csv, json, re, sys, unicodedata

def plain(s):      # no macrons, like most signs and the ODPT titles
    s = ''.join(c for c in unicodedata.normalize('NFD', s) if not unicodedata.combining(c))
    return re.sub(r'\s+', ' ', re.sub(r"\s*\b[Ss]tation\b\s*$", '', unicodedata.normalize('NFC', s))).strip()
key = lambda s: re.sub(r'[^a-z0-9]', '', s.lower())
ja = re.compile(r'[\u3040-\u30ff\u3400-\u9fff]')

stations, lines = collections.defaultdict(list), collections.defaultdict(collections.Counter)
for path in sys.argv[1:]:
    for r in csv.DictReader(open(path, encoding='utf-8'), delimiter='\t'):
        name, en = (r.get('name') or '').strip(), plain((r.get('name:en') or '').split(';')[0])
        if not name or not en or not ja.search(name) or ja.search(en): continue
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
json.dump({'source': '© OpenStreetMap contributors, ODbL 1.0 (name:en)', 'stations': dict(sorted(out.items())),
           'lines': {k: c.most_common(1)[0][0] for k, c in sorted(lines.items()) if len({key(x) for x in c}) == 1}},
          open('names-en.json', 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
print(len(out), 'stations,', sum(isinstance(v, list) for v in out.values()), 'with two readings,', len(lines), 'lines')
